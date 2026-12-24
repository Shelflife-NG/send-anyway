import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import * as StellarSdk from "@stellar/stellar-sdk";
import {
  loadStore, saveStore, fireWebhook, horizonFor,
  ensureEscrowReady, submitWithSponsor, verifyTxOnChain,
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
  const send = (await loadStore()).sends.find((s) => s.id === id);
  if (!send) return NextResponse.json({ error: "Send not found" }, { status: 404 });
  const full = await canSeeFull(req, send);
  return NextResponse.json({ send: full ? publicSend(send) : maskedSend(send) });
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (rateLimited(clientKey(req, "send-action"), 60)) {
    return NextResponse.json({ error: "Too many tries. Wait a minute." }, { status: 429 });
  }
  const { id } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  const store = await loadStore();
  const send: any = store.sends.find((s) => s.id === id);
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
    const kinds = body.action === "claimed"
      ? ["claim_claimable_balance", "payment"]
      : ["claim_claimable_balance"];
    if (!(await verifyTxOnChain(send, hash, kinds))) {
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
      value: `${body.action}:${send.id}`,
    });
    if (!proofOk) {
      return NextResponse.json({ error: "Sign this change with the sender wallet first." }, { status: 403 });
    }
    const rows = send.audit ? JSON.parse(send.audit) : [];
    const base = baseUrl(new URL(req.url).origin);

    if (body.action === "cancel") {
      if (!send.escrowSecretEnc) {
        return NextResponse.json({ error: "This send went straight to a wallet address, so it cannot be cancelled early. It returns to you after expiry if unclaimed." }, { status: 400 });
      }
      try {
        const passphrase = send.network === "mainnet" ? StellarSdk.Networks.PUBLIC : StellarSdk.Networks.TESTNET;
        const horizon = horizonFor(send.network);
        const escrow = StellarSdk.Keypair.fromSecret(decryptSecret(send.escrowSecretEnc));
        const asset = String(send.asset).startsWith("XLM") ? StellarSdk.Asset.native() : new StellarSdk.Asset("USDC", send.issuer);
        await ensureEscrowReady(send, escrow);
        let account: any = await horizon.loadAccount(escrow.publicKey());
        const held = account.balances.find((b: any) =>
          asset.isNative() ? b.asset_type === "native" : b.asset_code === "USDC" && b.asset_issuer === send.issuer);
        if (Number(held?.balance || 0) < Number(send.amount)) {
          const claimTx = new StellarSdk.TransactionBuilder(account, { fee: StellarSdk.BASE_FEE, networkPassphrase: passphrase })
            .addOperation(StellarSdk.Operation.claimClaimableBalance({ balanceId: send.balanceId }))
            .setTimeout(120).build();
          claimTx.sign(escrow);
          await submitWithSponsor(send, claimTx);
          account = await horizon.loadAccount(escrow.publicKey());
        }
        const payTx = new StellarSdk.TransactionBuilder(account, { fee: StellarSdk.BASE_FEE, networkPassphrase: passphrase })
          .addOperation(StellarSdk.Operation.payment({ destination: send.sender, asset, amount: String(send.amount) }))
          .setTimeout(120).build();
        payTx.sign(escrow);
        send.claimTx = await submitWithSponsor(send, payTx);
      } catch (e: any) {
        const detail = e?.response?.data?.extras?.result_codes;
        return NextResponse.json({ error: detail ? `Cancel failed: ${JSON.stringify(detail)}` : e?.message || "Cancel failed" }, { status: 400 });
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
    send.audit = JSON.stringify(rows.slice(-50));
    const packed = Buffer.from(JSON.stringify(publicSend(send))).toString("base64url");
    const claimLink = `/claim/${send.id}#${token}.${packed}`;
    const creds = await emailCredsFor(send);
    await cancelReminder(send, creds);
    Object.assign(send, await sendClaimEmails(send, `${base}${claimLink}`, creds, crypto.randomBytes(6).toString("hex")));
    await recordActivity({
      wallet: send.sender, kind: "send",
      title: body.action === "edit-email" ? "Receiver email fixed" : "Claim link resent",
      detail: send.emailStatus === "sent"
        ? send.emailFallback ? "Fresh claim email sent through SendPulse fallback, old link dead" : "Fresh claim email sent, old link dead"
        : send.emailError || "Fresh claim link created, email did not go through. Copy it yourself.",
      amount: String(send.amount), asset: String(send.asset),
      status: "waiting", network: send.network, sendId: send.id,
    });
    await saveStore(store);
    return NextResponse.json({ send: publicSend(send), claimLink });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
