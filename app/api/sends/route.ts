import { guardRequest } from "@/lib/rate-limit";
import { NextRequest, NextResponse } from "next/server";
import { testAssetIssuer, readSendPage } from "@/lib/stellar";
import { emailConfigured } from "@/lib/email";
import { publicSend, maskedSend } from "@/lib/vault";
import { authenticateKey, presentedKey } from "@/lib/api-keys";
import { requestOwner } from "@/lib/owner-auth";
import { pageLimit,decodeCursor } from "@/lib/paging.mjs";
import { recordTransfer } from "@/lib/record-transfer";

// Reads are scoped. API key or owner session: your full sends and webhook
// log. No proof: only the named sender's sends, receiver details masked,
// or nothing but the test issuer the wallet screens need.
export async function GET(req: NextRequest) {
  const blocked=await guardRequest(req,"sends-read",120);if(blocked)return blocked;
  const query=req.nextUrl.searchParams;
  const network=query.get("network");
  if(network && !["testnet","mainnet"].includes(network)) return NextResponse.json({error:"Invalid network"},{status:400});
  const key=presentedKey(req);
  const owner=key?await authenticateKey(key):requestOwner(req);
  if(key&&!owner)return NextResponse.json({error:"That API key is not valid."},{status:401});
  let issuer:string;
  try {issuer=testAssetIssuer();}catch{return NextResponse.json({error:"Test issuer is not configured."},{status:503});}
  if(query.get("issuerOnly")==="1") return NextResponse.json({issuer,emailConfigured:emailConfigured()});
  const sender=query.get("sender")||"";
  const requested=query.get("cursor");
  const cursor=decodeCursor(requested);
  if(requested&&!cursor)return NextResponse.json({error:"Invalid page cursor"},{status:400});
  // Preserve historical SDK callers (no limit parameter) while UI clients
  // opt into smaller pages, scoped in the database itself.
  const limit=query.has("limit")?pageLimit(query.get("limit")):500;
  const filter=query.get("status");
  if(filter&&!["waiting","landed","claimed","returned","cancelled"].includes(filter))return NextResponse.json({error:"Invalid status"},{status:400});
  const statuses=filter==="landed"?["landed","claimed"]:filter?[filter]:[];
  const page=await readSendPage({owner,sender:/^G[A-Z2-7]{55}$/.test(sender)?sender:"",network,limit,cursor,statuses});
  return NextResponse.json({sends:page.sends.map(owner?publicSend:maskedSend),webhooks:owner?page.webhooks:page.webhooks.map(({signature,...rest}:any)=>({...rest,signature:""})),issuer,emailConfigured:emailConfigured(),nextCursor:page.nextCursor});
}

export async function POST(req:NextRequest){return recordTransfer(req);}
