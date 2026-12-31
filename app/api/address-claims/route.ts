import { NextRequest,NextResponse } from "next/server";
import * as Stellar from "@stellar/stellar-sdk";
import { horizonFor,testAssetIssuer,findSend } from "@/lib/stellar";
import { verifySenderProof,hashValue } from "@/lib/vault";
import { clientKey,rateLimited, guardRequest } from "@/lib/rate-limit";
import { POST as recordTransfer } from "../sends/route";
const circle="GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
function incoming(balance:any,wallet:string,network:string){
  const c=balance.claimants||[];
  const recipient=c.find((x:any)=>x.destination===wallet&&x.predicate?.abs_before);
  const sender=c.find((x:any)=>x.destination!==wallet&&x.predicate?.not?.abs_before===recipient?.predicate?.abs_before);
  const expiresAt=recipient?.predicate?.abs_before;
  if(c.length!==2||!recipient||!sender||!expiresAt||Date.parse(expiresAt)<=Date.now())return null;
  const issuer=balance.asset==="native"?"native":network==="mainnet"?circle:testAssetIssuer();
  if(balance.asset!=="native"&&balance.asset!=="USDC:"+issuer)return null;
  return {balanceId:balance.id,amount:balance.amount,asset:balance.asset==="native"?"XLM":"USDC",issuer,destination:wallet,sender:sender.destination,expiresAt,network};
}
export async function GET(req:NextRequest){
  const blocked=await guardRequest(req,"address-claims-read",60);if(blocked)return blocked;
  const wallet=req.nextUrl.searchParams.get("wallet")||"",network=req.nextUrl.searchParams.get("network")||"testnet";
  if(!Stellar.StrKey.isValidEd25519PublicKey(wallet)||!["testnet","mainnet"].includes(network))return NextResponse.json({error:"Invalid wallet."},{status:400});
  try{
    const page=await horizonFor(network).claimableBalances().claimant(wallet).limit(20).order("desc").call();
    return NextResponse.json({claims:page.records.map(b=>incoming(b,wallet,network)).filter(Boolean),hasMore:page.records.length===20});
  }catch{return NextResponse.json({error:"Could not check incoming transfers."},{status:503});}
}
export async function POST(req:NextRequest){
  const body=await req.json().catch(()=>({}));
  const network=String(body.network||""),wallet=String(body.wallet||""),balanceId=String(body.balanceId||"");
  if(!Stellar.StrKey.isValidEd25519PublicKey(wallet)||!["testnet","mainnet"].includes(network)||!/^00000000[a-f0-9]{64}$/.test(balanceId))return NextResponse.json({error:"Invalid claim."},{status:400});
  try{
    if(await rateLimited(clientKey(req,"address-claim"),20))return NextResponse.json({error:"Too many requests."},{status:429});
    // A signature by the actual recipient is required even when their
    // account has not yet been activated. This proof is never broadcast.
    if(!verifySenderProof({sender:wallet,network},String(body.proofXdr||""),{name:"sa-recover",value:hashValue(balanceId)}))return NextResponse.json({error:"Approve using the recipient wallet."},{status:403});
    const horizon=horizonFor(network);
    const balance=await horizon.claimableBalances().claimableBalance(balanceId).call();
    const details=incoming(balance,wallet,network);
    if(!details)return NextResponse.json({error:"No unexpired Anyway transfer is waiting for this wallet."},{status:404});
    const transactions=await horizon.transactions().forClaimableBalance(balanceId).order("asc").limit(10).call();
    const tx=transactions.records.find((t:any)=>t.successful&&t.source_account===details.sender);
    if(!tx)return NextResponse.json({error:"Could not verify creation on Stellar."},{status:409});
    const id="recovered-"+tx.hash.slice(0,24);
    const existing=await findSend(id,network,tx.hash);
    if(existing){
      if(existing.destination!==wallet||existing.contact!==wallet||existing.claimTokenHash)return NextResponse.json({error:"Use the original private claim link."},{status:409});
      return NextResponse.json({id:existing.id});
    }
    const record={...details,id,contact:wallet,note:"",route:"claimable",status:"waiting",createdAt:tx.created_at,createTx:tx.hash};
    const res=await recordTransfer(new NextRequest(req.url,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({record})}));
    if(!res.ok)return NextResponse.json({error:"Transfer is on Stellar, but recording is unavailable. Try again after maintenance."},{status:503});
    return NextResponse.json({id});
  }catch{return NextResponse.json({error:"Could not verify the waiting transfer. No funds were moved."},{status:503});}
}
