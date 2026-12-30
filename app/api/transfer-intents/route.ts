import { managedEmail, managedEmailConfigured, managedMainnetEnabled, managedTicket } from "@/lib/managed-email";
import { reserveEmailEscrow } from "@/lib/email-escrow";
import { emailConfigured } from "@/lib/email";
import { NextRequest, NextResponse } from "next/server";
import { prepareJournal, journalEntry, journalPayload, markJournal, confirmedNotSubmitted, journalMatches, journalAttributionMatches, PendingJournalError } from "@/lib/transfer-journal";
import { database } from "@/lib/database";
import { rateLimited,clientKey } from "@/lib/rate-limit";
import { recordTransfer } from "@/lib/record-transfer";
import { authenticateKey, presentedKey } from "@/lib/api-keys";
import { findSend } from "@/lib/stellar";
import { publicSend } from "@/lib/vault";
export const dynamic="force-dynamic";
function linkFor(send:any,token:string){return send.route==="claimable"?"/claim/"+send.id+"#"+(token||"")+"."+Buffer.from(JSON.stringify(publicSend(send))).toString("base64url"):"";}
export async function POST(req:NextRequest){
  const body=await req.json().catch(()=>({}));
  try{
    if(await rateLimited(clientKey(req,"transfer-intents"),60))return NextResponse.json({error:"Too many requests. Try again shortly."},{status:429});
    const key=presentedKey(req);
    const apiOwner=key?await authenticateKey(key):null;
    if(key&&!apiOwner)return NextResponse.json({error:"That API key is not valid."},{status:401});
    if(body.action==="escrow-prepare"){
      if(!["testnet","mainnet"].includes(body.network))return NextResponse.json({error:"Invalid network."},{status:400});
      if(body.network==="mainnet"&&(!managedMainnetEnabled()||!emailConfigured()))return NextResponse.json({error:"Live email transfers are temporarily unavailable. No money was sent."},{status:403});
      try{return NextResponse.json(managedEmailConfigured(body.network)?await managedEmail("reserve",body,body.network):reserveEmailEscrow(body));}
      catch{return NextResponse.json({error:"Could not reserve a claim wallet. No payment was sent."},{status:400});}
    }
    if(body.action==="prepare"){
      const record=body.payload?.record;
      if(record?.network==="mainnet"&&record?.route==="claimable"&&(!managedMainnetEnabled()||!String(record?.contact||"").includes("@")||!managedTicket(body.payload?.escrowTicket)||!emailConfigured()))return NextResponse.json({error:"Live claimable transfers are disabled for new sends. Send directly to a wallet address."},{status:403});
      // Prove schema is writable before allowing any blockchain submission.
      const sql=database();
      if(sql){const rows=await sql`select exists(select 1 from pg_trigger where tgrelid=to_regclass('public.sends') and tgname='sends_webhook_outbox' and tgenabled<>'D') and to_regclass('public.send_locks') is not null and to_regclass('public.transfer_intents') is not null as ready`;if(!rows[0]?.ready)return NextResponse.json({error:"Transfer recording is under maintenance. No payment was sent."},{status:503});}
      return NextResponse.json(await prepareJournal(body,apiOwner));
    }
    const entry=await journalEntry(String(body.id||""),String(body.capability||""));
    if(!entry)return NextResponse.json({error:"Transfer recovery entry not found."},{status:404});
    const payload=journalPayload(entry);
    if(apiOwner&&Object.prototype.hasOwnProperty.call(payload,"apiOwner")&&apiOwner!==payload.apiOwner)return NextResponse.json({error:"This approval belongs to another integration."},{status:403});
    const existing=await findSend(entry.id,entry.network,entry.tx_hash);
    if(existing&&journalMatches(entry,existing)&&journalAttributionMatches(entry,existing)){await markJournal(entry,true);return NextResponse.json({send:publicSend(existing),claimLink:linkFor(existing,payload.claimToken)});}
    if(await confirmedNotSubmitted(entry)){await markJournal(entry,true);return NextResponse.json({notSubmitted:true});}
    const result=await recordTransfer(new NextRequest(req.url,{method:"POST"}),entry);
    if(result.ok){const data=await result.json();await markJournal(entry,true);return NextResponse.json({...data,claimLink:linkFor(data.send,payload.claimToken)});}
    return NextResponse.json({pending:true,hash:entry.tx_hash,error:"Payment status is being reconciled. Do not send again."},{status:202});
  }catch(error){if(error instanceof PendingJournalError)return NextResponse.json({error:error.message},{status:409});return NextResponse.json({error:"Transfer recording is temporarily unavailable. No new payment will be sent by recovery."},{status:503});}
}


