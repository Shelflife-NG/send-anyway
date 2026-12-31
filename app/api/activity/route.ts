import { NextRequest, NextResponse } from "next/server";
import { listActivityPage, recordActivity, ACTIVITY_KINDS } from "@/lib/activity";
import { pageLimit,decodeCursor } from "@/lib/paging.mjs";
import { requestOwner } from "@/lib/owner-auth";
import { horizonFor } from "@/lib/stellar";
import { rateLimited, clientKey, guardRequest } from "@/lib/rate-limit";

// Activity for one wallet: swap, send, claim, receive, make-ready, cash
// out, developer and wallet actions. Titles and details are sanitised on
// the server, emails are masked, and a transaction hash must really
// involve this wallet on Stellar before it is recorded.
export async function GET(req: NextRequest) {
  const blocked=await guardRequest(req,"activity-read",120);if(blocked)return blocked;
  const wallet = req.nextUrl.searchParams.get("wallet") || "";
  if (!/^G[A-Z2-7]{55}$/.test(wallet)) {
    return NextResponse.json({ activity: [] });
  }
  const network = req.nextUrl.searchParams.get("network");
  if(network&&!["testnet","mainnet"].includes(network))return NextResponse.json({error:"Invalid network"},{status:400});
  const requested=req.nextUrl.searchParams.get("cursor");const cursor=decodeCursor(requested);
  if(requested&&!cursor)return NextResponse.json({error:"Invalid page cursor"},{status:400});
  const page=await listActivityPage(wallet,network,pageLimit(req.nextUrl.searchParams.get("limit"),20),cursor,requestOwner(req)===wallet);
  return NextResponse.json({activity:page.items,nextCursor:page.nextCursor});
}

export async function POST(req: NextRequest) {
  if (await rateLimited(clientKey(req, "activity"), 120)) {
    return NextResponse.json({ error: "Too many activity records. Wait a minute." }, { status: 429 });
  }
  const body = await req.json().catch(() => ({}));
  const wallet = String(body.wallet || "");
  const kind = String(body.kind || "");
  if (!/^G[A-Z2-7]{55}$/.test(wallet) || !(ACTIVITY_KINDS as readonly string[]).includes(kind)) {
    return NextResponse.json({ error: "That activity record is not valid." }, { status: 400 });
  }
  const network = body.network === "mainnet" ? "mainnet" : "testnet";
  const txHash = String(body.txHash || "");
  if(!/^[a-f0-9]{64}$/i.test(txHash)||!["swap","ready"].includes(kind))return NextResponse.json({error:"Only verified wallet operations can be recorded here."},{status:400});
  try{
    const horizon=horizonFor(network);
    const tx:any=await horizon.transactions().transaction(txHash).call();
    if(!tx.successful)return NextResponse.json({error:"Transaction unsuccessful."},{status:400});
    const ops:any=await horizon.operations().forTransaction(txHash).limit(50).call();
    const op=(ops.records||[]).find((o:any)=>o.source_account===wallet&&(kind==="ready"?o.type==="change_trust":["path_payment_strict_send","path_payment_strict_receive"].includes(o.type)&&o.from===wallet&&o.to===wallet));
    if(!op)return NextResponse.json({error:"No matching wallet operation."},{status:400});
    const asset=op.asset_type==="native"?"XLM":op.asset_code||"";
    const row=await recordActivity({wallet,kind,title:kind==="swap"?"Swapped":"Asset enabled",detail:kind==="swap"?"Verified on Stellar":"Trustline added",amount:kind==="swap"?String(op.amount||""):"",asset,status:"done",network,txHash});
    return NextResponse.json({ok:true,activity:row});
  }catch{return NextResponse.json({error:"Could not verify this transaction on Stellar."},{status:400});}
}
