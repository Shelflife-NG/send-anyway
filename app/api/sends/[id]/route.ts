import { consumeProof } from "@/lib/proof-use";
import { acquireSendLock } from "@/lib/send-lock";
import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import * as StellarSdk from "@stellar/stellar-sdk";
import {
  loadStore, findSend, saveStore, fireWebhook,
  releaseEscrow, plainStellarError, verifyTxOnChain,
} from "@/lib/stellar";
import { cancelReminder, sendClaimEmails, emailCredsFor } from "@/lib/email";
import { decryptSecret, hashValue, verifySenderProof, publicSend, maskedSend } from "@/lib/vault";
import { authenticateKey, presentedKey } from "@/lib/api-keys";
import { requestOwner } from "@/lib/owner-auth";
import { rateLimited, clientKey } from "@/lib/rate-limit";
import { recordActivity } from "@/lib/activity";
import { baseUrl } from "@/lib/site-url";

async function canSeeFull(req: NextRequest, send: any) {
  const key = presentedKey(req);
  if (key) {
    const owner = await authenticateKey(key);
    return Boolean(owner && ((send.owner || send.sender) === owner || send.sender === owner));
  }
  const owner = requestOwner(req);
  if (owner && ((send.owner || send.sender) === owner || send.sender === owner)) return true;
  const token = req.headers.get("x-claim-token") || "";
  return Boolean(token && send.claimTokenHash && hashValue(token) === send.claimTokenHash);
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const send = await findSend(id);
  if (!send) return NextResponse.json({ error: "Send not found" }, { status: 404 });
  const full = await canSeeFull(req, send);
  const visible=full?publicSend(send):maskedSend(send);
  // An address-only claim has no secret token; its destination is public on Stellar.
  if(send.route==="claimable"&&!send.claimTokenHash&&send.contact===send.destination){visible.destination=send.destination;visible.contact=send.contact;}
  return NextResponse.json({send:visible});
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (await rateLimited(clientKey(req, "send-action"), 60)) {
    return NextResponse.json({ error: "Too many tries. Wait a minute." }, { status: 429 });
  }
  const { id } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  const unlock=await acquireSendLock("send:"+id);
  if(!unlock)return NextResponse.json({error:"This transfer is being updated. Wait and check its status."},{status:409});
  try {
  const send:any=await findSend(id);
  const store={sends:send?[send]:[],webhooks:[]};
  if (!send) return NextResponse.json({ error: "Send not found" }, { status: 404 });

  if (body.action === "claimed" || body.action === "returned") {
    if (send.status !== "waiting") return NextResponse.json({ error: `Already ${send.status}` }, { status: 400 });
    if (body.action === "returned") {
      if (!send.balanceId) return NextResponse.json({ error: "Nothing waiting to return" }, { status: 400 });
      if (Date.now() < new Date(send.expiresAt).getTime()) {
        return NextResponse.json({ error: `Money is still waiting for the receiver until ${new Date(send.expiresAt).toLocaleString()}. Return opens after expiry.` }, { status: 400 });
      }
    }
    const hash = String(body.claimTx || "");
    if (!hash) return NextResponse.json({ error: "Sign it in your wallet first." }, { status: 400 });
    if (!(await verifyTxOnChain(send, hash, body.action, String(body.destination||send.destination)))) {
      return NextResponse.json({ error: "We could not find that transaction on Stellar yet. Wait a few seconds, then try again." }, { status: 400 });
    }
    send.status = body.action === "claimed" ? "claimed" : "returned";
    send.claimTx = hash;
    await recordActivity({
      wallet: body.action === "claimed" && /^G[A-Z2-7]{55}$/.test(String(body.destination || ""))
        ? String(body.destination) : send.sender,
      kind: body.action === "claimed" ? "claim" : "return",
      title: body.action === "claimed" ? "Claimed" : "Money returned",
      detail: body.action === "claimed" ? "Money claimed into this wallet" : "Unclaimed money returned to sender",
      amount: String(send.amount), asset: String(send.asset),
      status: send.status, network: send.network, txHash: hash, sendId: send.id,
    });
    if (body.action === "claimed" && /^G[A-Z2-7]{55}$/.test(String(body.destination || ""))) {
      send.destination = String(body.destination);
    }
    await cancelReminder(send, await emailCredsFor(send));
    await saveStore(store);
    await fireWebhook(body.action === "claimed" ? "send.claimed" : "send.returned", send);
    return NextResponse.json({ send: publicSend(send) });
  }

  if (["edit-email", "resend", "cancel"].includes(body.action)) {
    if (send.status !== "waiting") return NextResponse.json({ error: `Already ${send.status}` }, { status: 400 });
    const proofOk = verifySenderProof(send, String(body.proofXdr || ""), {
      name: "sa-action",
      value: body.action==="edit-email"?hashValue(`edit-email:${send.id}:${String(body.email||"").trim()}`):`${body.action}:${send.id}`,
    });
    if (!proofOk) {
      return NextResponse.json({ error: "Sign this change with the sender wallet first." }, { status: 403 });
    }
    if(!await consumeProof("sender-action",String(body.proofXdr||"")))return NextResponse.json({error:"Approval already used. Approve again."},{status:409});
    const rows = send.audit ? JSON.parse(send.audit) : [];
    const base = baseUrl(new URL(req.url).origin);

    if (body.action === "cancel") {
      if (!send.escrowSecretEnc) {
        return NextResponse.json({ error: "This send went straight to a wallet address, so it cannot be cancelled early. It returns to you after expiry if unclaimed." }, { status: 400 });
      }
      try {
        const escrow = StellarSdk.Keypair.fromSecret(decryptSecret(send.escrowSecretEnc));
        send.claimTx = await releaseEscrow(send, escrow, send.sender);
      } catch (e: any) {
        console.error(`[Anyway cancel] failed send=${send.id}: ${JSON.stringify(e?.response?.data?.extras?.result_codes || e?.message || e)}`);
        return NextResponse.json({ error: plainStellarError(e, "Cancel failed. The money is still waiting safely. Try again in a moment.") }, { status: 400 });
      }
      send.status = "cancelled";
      await recordActivity({
        wallet: send.sender, kind: "cancel", title: "Send cancelled",
        detail: "Money back in sender wallet, old claim link dead",
        amount: String(send.amount), asset: String(send.asset),
        status: "cancelled", network: send.network, txHash: send.claimTx, sendId: send.id,
      });
      send.claimTokenHash = undefined;
      rows.push({ at: new Date().toISOString(), action: "cancelled-by-sender", by: send.sender });
      send.audit = JSON.stringify(rows.slice(-50));
      await cancelReminder(send, await emailCredsFor(send));
      await saveStore(store);
      await fireWebhook("send.returned", send);
      return NextResponse.json({ send: publicSend(send) });
    }

    if (body.action === "edit-email") {
      const next = String(body.email || "").trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next)) {
        return NextResponse.json({ error: "Enter a valid receiver email." }, { status: 400 });
      }
      rows.push({ at: new Date().toISOString(), action: "receiver-email-edited", by: send.sender });
      send.contact = next;
      send.otpHash = undefined;
      send.otpVerifiedAt = undefined;
    } else {
      rows.push({ at: new Date().toISOString(), action: "claim-link-resent", by: send.sender });
    }
    const token = crypto.randomBytes(32).toString("base64url");
    send.claimTokenHash = hashValue(token);
    send.otpHash=undefined;send.otpVerifiedAt=undefined;send.otpExpiresAt=undefined;
    send.audit = JSON.stringify(rows.slice(-50));
    const packed = Buffer.from(JSON.stringify(publicSend(send))).toString("base64url");
    const claimLink = `/claim/${send.id}#${token}.${packed}`;
    const creds = await emailCredsFor(send);
    await saveStore(store); // invalidate the old link before delivering a new one
    await cancelReminder(send, creds);
    Object.assign(send, await sendClaimEmails(send, `${base}${claimLink}`, creds, crypto.randomBytes(6).toString("hex")));
    await recordActivity({
      wallet: send.sender, kind: "send",
      title: body.action === "edit-email" ? "Receiver email fixed" : "Claim link resent",
      detail: send.emailStatus === "sent"
        ? "Fresh claim email sent, old link dead"
        : "Fresh claim link created. We could not email the receiver. Copy it and send it yourself.",
      amount: String(send.amount), asset: String(send.asset),
      status: "waiting", network: send.network, sendId: send.id,
    });
    await saveStore(store);
    return NextResponse.json({ send: publicSend(send), claimLink });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } finally { await unlock().catch(()=>{}); }
}
