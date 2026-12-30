import { managedEmail, managedTicket, managedMarker } from "@/lib/managed-email";
import { acquireSendLock } from "@/lib/send-lock";
import { NextRequest, NextResponse } from "next/server";
import { testAssetIssuer, readSendPage, findSend, saveStore, fireWebhook, verifyCreateTx } from "@/lib/stellar";
import { emailConfigured, sendClaimEmails, emailCredsFor } from "@/lib/email";
import { encryptSecret, hashValue, publicSend, maskedSend, safeEqual } from "@/lib/vault";
import { authenticateKey, presentedKey } from "@/lib/api-keys";
import { requestOwner } from "@/lib/owner-auth";
import { rateLimited, clientKey } from "@/lib/rate-limit";
import { recordActivity } from "@/lib/activity";
import { pageLimit,decodeCursor } from "@/lib/paging.mjs";
import * as StellarSdk from "@stellar/stellar-sdk";
import { validDirectAddress, baseAddress } from "@/lib/stellar-recipient.mjs";
import { validTransferAmount } from "@/lib/transfer-rules.mjs";
import { baseUrl } from "@/lib/site-url";

// Reads are scoped. API key or owner session: your full sends and webhook
// log. No proof: only the named sender's sends, receiver details masked,
// or nothing but the test issuer the wallet screens need.
export async function GET(req: NextRequest) {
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

export async function POST(req: NextRequest) {
  if (await rateLimited(clientKey(req, "sends"), 60)) {
    return NextResponse.json({ error: "Too many sends recorded. Wait a minute." }, { status: 429 });
  }
  const body = await req.json().catch(() => ({}));
  const input = body.record;
  const record:any = input && Object.fromEntries(["id","amount","asset","issuer","destination","contact","note","route","status","createdAt","expiresAt","createTx","balanceId","network","sender"].map(k=>[k,input[k]]));
  if (!record?.id || !record?.createTx || !record?.sender) {
    return NextResponse.json(
      { error: "Sign the send in your wallet first, then record it. Anyway does not send from a server wallet." },
      { status: 400 },
    );
  }
  if (!/^[A-Za-z0-9_-]{6,40}$/.test(String(record.id))
    || !/^G[A-Z2-7]{55}$/.test(String(record.sender))
    || !(record.route==="direct"?validDirectAddress(record.destination):StellarSdk.StrKey.isValidEd25519PublicKey(String(record.destination||"")))
    || !validTransferAmount(record.amount)
    || !["USDC","XLM"].includes(record.asset)
    || !/^[a-f0-9]{64}$/i.test(String(record.createTx))
    || (record.network!=null&&!["mainnet","testnet"].includes(record.network))
    || !Number.isFinite(Date.parse(record.expiresAt))
    || !Number.isFinite(Date.parse(record.createdAt))
    || (record.route==="direct"?record.status!=="landed":record.status!=="waiting")
    || !["direct", "claimable"].includes(record.route)
    || !["waiting", "landed"].includes(record.status)
    || String(record.contact || "").length > 160
    || String(record.note || "").length > 300) {
    return NextResponse.json({ error: "That send record is not valid. Check the amount, receiver and route." }, { status: 400 });
  }
  record.amount=String(record.amount).trim();
  record.createTx=String(record.createTx).toLowerCase();
  record.network = record.network === "mainnet" ? "mainnet" : "testnet";
  record.contact = String(record.contact || "").trim();
  record.note = String(record.note || "");

  // Developer API calls carry a key; wallet sends do not. A wrong key fails.
  const key = presentedKey(req);
  let apiOwner: string | null = null;
  if (key) {
    apiOwner = await authenticateKey(key);
    if (!apiOwner) return NextResponse.json({ error: "That API key is not valid." }, { status: 401 });
  }

  const claimToken=String(body.claimToken||"");
  const isEmail=record.contact.includes("@");
  if(isEmail && (record.route!=="claimable"||!/^\S+@[^\s@]+\.[^\s@]+$/.test(record.contact)||!/^[A-Za-z0-9_-]{43,128}$/.test(claimToken)))return NextResponse.json({error:"A waiting email transfer requires a valid claim token."},{status:400});
  if(!isEmail && record.contact && record.contact!==record.destination)return NextResponse.json({error:"Recipient does not match the transaction."},{status:400});
  const managed=isEmail&&managedTicket(body.managedEscrowTicket);
  if(isEmail&&!managed){
    if(record.network==="mainnet")return NextResponse.json({error:"An independent Live escrow reservation is required."},{status:403});
    try{if(StellarSdk.Keypair.fromSecret(String(body.escrowSecret||"")).publicKey()!==record.destination)throw Error();}catch{return NextResponse.json({error:"Claim wallet does not match the transaction."},{status:400});}
  }
  const claimPathFor=(send:any)=>`/claim/${send.id}#${claimToken}.${Buffer.from(JSON.stringify(publicSend(send))).toString("base64url")}`;
  const unlockTx=await acquireSendLock("tx:"+record.network+":"+record.createTx);
  if(!unlockTx)return NextResponse.json({error:"This transaction is being recorded. Check its status before retrying."},{status:409});
  let unlockId: Awaited<ReturnType<typeof acquireSendLock>>=null;
  try {
  unlockId=await acquireSendLock("send:"+record.id);
  if(!unlockId)return NextResponse.json({error:"This transfer is being updated. Try again shortly."},{status:409});
  const existing:any=await findSend(record.id,record.network,record.createTx);
  if(existing){
    if(existing.id!==record.id||existing.createTx!==record.createTx||existing.sender!==record.sender||existing.network!==record.network)return NextResponse.json({error:"This transfer has already been recorded."},{status:409});
    const proofOwner=apiOwner||requestOwner(req);
    const tokenOk=Boolean(claimToken&&existing.claimTokenHash&&safeEqual(hashValue(claimToken),existing.claimTokenHash));
    if(existing.status==="waiting"&&existing.emailStatus!=="sent"&&tokenOk){
      const creds=await emailCredsFor(existing);
      Object.assign(existing,await sendClaimEmails(existing,`${baseUrl()}${claimPathFor(existing)}`,creds,`retry${Date.now()}`));
      await saveStore({sends:[existing],webhooks:[]});
    }
    const full=tokenOk||Boolean(proofOwner&&[existing.owner,existing.sender].includes(proofOwner));
    if(process.env.DATABASE_URL&&(existing.status==="waiting"||existing.status==="landed"))await fireWebhook(existing.status==="landed"?"send.landed":"send.waiting",existing);
    return NextResponse.json({send:full?publicSend(existing):maskedSend(existing),emailConfigured:emailConfigured()});
  }

  // The transaction must really be on Stellar, from this sender, for this
  // amount and destination, before Anyway emails or webhooks anyone.
  if (!(await verifyCreateTx(record))) {
    return NextResponse.json(
      { error: "We could not find that send on Stellar yet. Wait a few seconds after signing, then record it again." },
      { status: 400 },
    );
  }

  record.owner = apiOwner || record.sender;
  record.viaApi = Boolean(apiOwner);
  if (isEmail) {
    if(managed){
      const confirmed=await managedEmail("register",{id:record.id,record,ticket:body.managedEscrowTicket,claimToken},record.network);
      if(confirmed.balanceId!==record.balanceId)return NextResponse.json({error:"Independent deposit verification mismatch."},{status:409});
      record.escrowSecretEnc=managedMarker(record.destination);
    }else record.escrowSecretEnc = encryptSecret(String(body.escrowSecret));
    record.claimTokenHash = hashValue(String(body.claimToken));
    record.audit = JSON.stringify([{ at: new Date().toISOString(), action: "created", by: record.sender }]);
  }
  // Persist the signed transfer and encrypted escrow before notifying the recipient.
  await saveStore({sends:[record],webhooks:[]});
  if (record.status === "waiting" && isEmail) {
    const creds = await emailCredsFor(record);
    Object.assign(record, await sendClaimEmails(record, `${baseUrl()}${claimPathFor(record)}`, creds));
    await saveStore({sends:[record],webhooks:[]});
  }
  await recordActivity({
    wallet: record.sender, kind: "send",
    title: record.status === "landed" ? "Sent" : "Sent, waiting to be claimed",
    detail: record.status === "waiting" && String(record.contact).includes("@")
      ? record.emailStatus === "sent"
        ? "Claim email sent"
        : "We could not email the receiver. Copy the claim link and send it yourself."
      : record.viaApi ? "Sent through Anyway Send API" : "Sent from Anyway Wallet",
    amount: String(record.amount), asset: String(record.asset),
    status: record.status, network: record.network,
    txHash: record.createTx, sendId: record.id,
  });
  if (record.status === "landed" && validDirectAddress(record.destination) && baseAddress(record.destination)!==record.sender) {
    await recordActivity({
      wallet: baseAddress(record.destination), kind: "receive", title: "Received",
      detail: "Money landed in this wallet",
      amount: String(record.amount), asset: String(record.asset),
      status: "landed", network: record.network,
      txHash: record.createTx, sendId: record.id,
    });
  }
  await fireWebhook(record.status === "landed" ? "send.landed" : "send.waiting", record);
  const creds = await emailCredsFor(record);
  return NextResponse.json({ send: publicSend(record), emailConfigured: emailConfigured(creds) });
  } finally { if(unlockId)await unlockId().catch(()=>{}); await unlockTx().catch(()=>{}); }
}


