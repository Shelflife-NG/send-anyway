import { NextRequest, NextResponse } from "next/server";
import { testIssuer, loadStore, saveStore, fireWebhook, verifyCreateTx } from "@/lib/stellar";
import { emailConfigured, sendClaimEmails, emailCredsFor } from "@/lib/email";
import { encryptSecret, hashValue, publicSend, maskedSend } from "@/lib/vault";
import { authenticateKey, presentedKey } from "@/lib/api-keys";
import { requestOwner } from "@/lib/owner-auth";
import { rateLimited, clientKey } from "@/lib/rate-limit";
import { recordActivity } from "@/lib/activity";
import { baseUrl } from "@/lib/site-url";

// Reads are scoped. API key or owner session: your full sends and webhook
// log. No proof: only the named sender's sends, receiver details masked,
// or nothing but the test issuer the wallet screens need.
export async function GET(req: NextRequest) {
  const store = await loadStore();
  const network = req.nextUrl.searchParams.get("network");
  const rowsInMode = store.sends.filter((s: any) => !network || s.network === network);
  const { asset } = await testIssuer();
  const key = presentedKey(req);
  let owner: string | null = null;
  if (key) {
    owner = await authenticateKey(key);
    if (!owner) return NextResponse.json({ error: "That API key is not valid." }, { status: 401 });
  } else {
    owner = requestOwner(req);
  }
  if (owner) {
    const mine = rowsInMode.filter((s: any) => (s.owner || s.sender) === owner || s.sender === owner);
    const ids = new Set(mine.map((s) => s.id));
    return NextResponse.json({
      sends: mine.map(publicSend),
      webhooks: store.webhooks.filter((h) => ids.has(h.sendId)).slice(0, 50),
      issuer: asset.getIssuer(),
      emailConfigured: emailConfigured(),
    });
  }
  const sender = req.nextUrl.searchParams.get("sender") || "";
  const rows = /^G[A-Z2-7]{55}$/.test(sender)
    ? rowsInMode.filter((s: any) => s.sender === sender)
    : [];
  const ids = new Set(rows.map((s) => s.id));
  return NextResponse.json({
    sends: rows.map(maskedSend),
    webhooks: store.webhooks
      .filter((h) => ids.has(h.sendId))
      .slice(0, 12)
      .map(({ signature, ...rest }) => ({ ...rest, signature: "" })),
    issuer: asset.getIssuer(),
    emailConfigured: emailConfigured(),
  });
}

export async function POST(req: NextRequest) {
  if (rateLimited(clientKey(req, "sends"), 60)) {
    return NextResponse.json({ error: "Too many sends recorded. Wait a minute." }, { status: 429 });
  }
  const body = await req.json().catch(() => ({}));
  const record = body.record;
  if (!record?.id || !record?.createTx || !record?.sender) {
    return NextResponse.json(
      { error: "Sign the send in your wallet first, then record it. Anyway does not send from a server wallet." },
      { status: 400 },
    );
  }
  if (!/^[A-Za-z0-9_-]{6,40}$/.test(String(record.id))
    || !/^G[A-Z2-7]{55}$/.test(String(record.sender))
    || !/^G[A-Z2-7]{55}$/.test(String(record.destination || ""))
    || !Number.isFinite(Number(record.amount)) || Number(record.amount) <= 0
    || !["direct", "claimable"].includes(record.route)
    || !["waiting", "landed"].includes(record.status)
    || String(record.contact || "").length > 160
    || String(record.note || "").length > 300) {
    return NextResponse.json({ error: "That send record is not valid. Check the amount, receiver and route." }, { status: 400 });
  }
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

  const store = await loadStore();
  const existing: any = store.sends.find((send) => send.id === record.id);
  if (existing) {
    // A retry of recording must not silently keep a failed email. If the
    // claim email never went, try again now with a fresh attempt key.
    const claimPath = String(body.claimLink || "");
    if (existing.status === "waiting" && existing.emailStatus !== "sent"
      && existing.sender === record.sender && existing.createTx === record.createTx
      && claimPath.startsWith(`/claim/${existing.id}#`)) {
      const base = baseUrl(new URL(req.url).origin);
      const creds = await emailCredsFor(existing);
      Object.assign(existing, await sendClaimEmails(existing, `${base}${claimPath}`, creds, `retry${Date.now()}`));
      await saveStore(store);
    }
    return NextResponse.json({ send: publicSend(existing), emailConfigured: emailConfigured() });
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
  if (body.escrowSecret && body.claimToken) {
    record.escrowSecretEnc = encryptSecret(String(body.escrowSecret));
    record.claimTokenHash = hashValue(String(body.claimToken));
    record.audit = JSON.stringify([{ at: new Date().toISOString(), action: "created", by: record.sender }]);
  }
  store.sends.unshift(record);

  const claimPath = String(body.claimLink || "");
  if (record.status === "waiting" && claimPath.startsWith(`/claim/${record.id}#`)) {
    const base = baseUrl(new URL(req.url).origin);
    const creds = await emailCredsFor(record);
    Object.assign(record, await sendClaimEmails(record, `${base}${claimPath}`, creds));
  }

  await saveStore(store);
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
  if (record.status === "landed" && /^G[A-Z2-7]{55}$/.test(String(record.destination))) {
    await recordActivity({
      wallet: record.destination, kind: "receive", title: "Received",
      detail: "Money landed in this wallet",
      amount: String(record.amount), asset: String(record.asset),
      status: "landed", network: record.network,
      txHash: record.createTx, sendId: record.id,
    });
  }
  await fireWebhook(record.status === "landed" ? "send.landed" : "send.waiting", record);
  const creds = await emailCredsFor(record);
  return NextResponse.json({ send: publicSend(record), emailConfigured: emailConfigured(creds) });
}
