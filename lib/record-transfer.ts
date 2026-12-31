import { managedEmail, managedTicket, managedMarker } from "@/lib/managed-email";
import { acquireSendLock } from "@/lib/send-lock";
import { NextRequest, NextResponse } from "next/server";
import { findSend, saveStore, fireWebhook, verifyCreateTx } from "@/lib/stellar";
import { emailConfigured, sendClaimEmails, emailCredsFor } from "@/lib/email";
import { encryptSecret, hashValue, publicSend, maskedSend, safeEqual } from "@/lib/vault";
import { authenticateKey, presentedKey } from "@/lib/api-keys";
import { requestOwner } from "@/lib/owner-auth";
import { rateLimited, clientKey } from "@/lib/rate-limit";
import { recordActivity } from "@/lib/activity";
import * as StellarSdk from "@stellar/stellar-sdk";
import { validDirectAddress, baseAddress } from "@/lib/stellar-recipient.mjs";
import { validTransferAmount } from "@/lib/transfer-rules.mjs";
import { baseUrl } from "@/lib/site-url";

import { journalForRecord, journalMatches, journalAttributionMatches, journalPayload, markJournal, type Entry } from "@/lib/transfer-journal";
export async function recordTransfer(req: NextRequest, recovery?: Entry) {
  if (!recovery && await rateLimited(clientKey(req, "sends"), 60)) {
    return NextResponse.json({ error: "Too many sends recorded. Wait a minute." }, { status: 429 });
  }
  let body = recovery ? journalPayload(recovery) : await req.json().catch(() => ({}));
  const input = body.record;
  let record:any = input && Object.fromEntries(["id","amount","asset","issuer","destination","contact","note","route","status","createdAt","expiresAt","createTx","balanceId","network","sender","activationDeposit","claimFeeAllowance"].map(k=>[k,input[k]]));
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

  const unlockTx=await acquireSendLock("tx:"+record.network+":"+record.createTx);
  if(!unlockTx)return NextResponse.json({error:"This transaction is being recorded. Check its status before retrying."},{status:409});
  let unlockId: Awaited<ReturnType<typeof acquireSendLock>>=null;
  try {
  unlockId=await acquireSendLock("send:"+record.id);
  if(!unlockId)return NextResponse.json({error:"This transfer is being updated. Try again shortly."},{status:409});
  const journal=await journalForRecord(record.id,record.network,record.createTx);
  if(recovery&&(!journal||journal.id!==recovery.id||journal.capability_hash!==recovery.capability_hash))return NextResponse.json({error:"Recovery entry changed."},{status:409});
  if(journal){
    if(!journalMatches(journal,record))return NextResponse.json({error:"Transaction does not match the prepared transfer."},{status:409});
    const payload=journalPayload(journal);
    // Never trust owner or viaApi in the request body. The authenticated
    // owner at prepare-time is persisted inside the encrypted journal.
    // Old journals lack this field: preserve existing attribution, do not guess.
    if(Object.prototype.hasOwnProperty.call(payload,"apiOwner")){
      if(!recovery&&payload.apiOwner!==apiOwner)return NextResponse.json({error:"This approval belongs to another integration."},{status:403});
      apiOwner=payload.apiOwner;
    }
    if(!recovery&&payload.claimToken&&(!body.claimToken||!safeEqual(String(body.claimToken),String(payload.claimToken))))return NextResponse.json({error:"Invalid claim token."},{status:403});
    body=payload;
    record={...payload.record,createTx:journal.tx_hash};
  } else if(recovery) return NextResponse.json({error:"Recovery entry unavailable."},{status:409});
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
  const existing:any=await findSend(record.id,record.network,record.createTx);
  if(existing){
    if(journal&&(!journalMatches(journal,existing)||!journalAttributionMatches(journal,existing)))return NextResponse.json({error:"Transfer ownership or identity does not match."},{status:409});
    if(existing.id!==record.id||existing.createTx!==record.createTx||existing.sender!==record.sender||existing.network!==record.network)return NextResponse.json({error:"This transfer has already been recorded."},{status:409});
    if(journal)await markJournal(journal,true);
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

  if(isEmail&&!journal)return NextResponse.json({error:"Prepare and bind the signed email transfer before submitting it."},{status:400});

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
      if(confirmed.balanceId!==record.balanceId||(record.activationDeposit&&confirmed.activationBalanceId!==record.activationBalanceId))return NextResponse.json({error:"Independent deposit verification mismatch."},{status:409});
      record.escrowSecretEnc=managedMarker(record.destination);
    }else record.escrowSecretEnc = encryptSecret(String(body.escrowSecret));
    record.claimTokenHash = hashValue(String(body.claimToken));
    record.audit = JSON.stringify([{ at: new Date().toISOString(), action: "created", by: record.sender }]);
  }
  // Persist the signed transfer and encrypted escrow before notifying the recipient.
  await saveStore({sends:[record],webhooks:[]});
  if(journal)await markJournal(journal,true);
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



