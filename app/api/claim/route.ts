import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import * as StellarSdk from "@stellar/stellar-sdk";
import {
  loadStore, saveStore, fireWebhook, horizonFor,
  ensureEscrowReady, submitWithSponsor,
} from "@/lib/stellar";
import { decryptSecret, hashValue } from "@/lib/vault";
import { emailCredsFor, sendOtpEmail, cancelReminder } from "@/lib/email";
import { rateLimited, clientKey } from "@/lib/rate-limit";
import { recordActivity } from "@/lib/activity";

async function findSend(id: string, token: string) {
  const store = await loadStore();
  const send: any = store.sends.find((s) => s.id === id);
  if (!send) return { store, send: null, error: "Payment not found." };
  if (!send.claimTokenHash || hashValue(token || "") !== send.claimTokenHash) {
    return { store, send: null, error: "This claim link is no longer valid. It may have been replaced. Ask the sender for the newest link." };
  }
  return { store, send, error: "" };
}

function audit(send: any, action: string, by: string) {
  const rows = send.audit ? JSON.parse(send.audit) : [];
  rows.push({ at: new Date().toISOString(), action, by });
  send.audit = JSON.stringify(rows.slice(-50));
}

export async function POST(req: NextRequest) {
  if (rateLimited(clientKey(req, "claim"), 60)) {
    return NextResponse.json({ error: "Too many tries. Wait a minute." }, { status: 429 });
  }
  const body = await req.json().catch(() => ({}));
  const { store, send, error } = await findSend(String(body.id || ""), String(body.token || ""));
  if (!send) return NextResponse.json({ error }, { status: 400 });
  if (send.status !== "waiting") return NextResponse.json({ error: `Already ${send.status}.` }, { status: 400 });
  const creds = await emailCredsFor(send);

  if (body.action === "otp-send") {
    if (!creds) {
      return NextResponse.json({
        error: send.viaApi
          ? "Email is not switched on for this app yet. The sender app needs its Resend key and verified email-from in Anyway Send settings. Until then the private link is the proof."
          : "Email is not switched on yet. The Resend domain still needs verifying, so codes cannot send. Until then the private link is the proof.",
        emailConfigured: false,
      }, { status: 501 });
    }
    const code = String(crypto.randomInt(100000, 1000000));
    send.otpHash = hashValue(`${send.id}:${code}`);
    send.otpExpiresAt = new Date(Date.now() + 10 * 60000).toISOString();
    send.otpVerifiedAt = undefined;
    // Save the code before emailing it, so a delivered code always verifies
    // even if a later write fails. A failed email is overwritten by the
    // next code request.
    await saveStore(store);
    let sent;
    try {
      sent = await sendOtpEmail(send, code, creds);
    } catch (e: any) {
      console.error(`[Anyway email] claim OTP failed send=${send.id}: ${e?.message || e}`);
      return NextResponse.json({ error: e?.message || "Code email failed." }, { status: 502 });
    }
    console.info(`[Anyway email] claim OTP sent send=${send.id} provider=${sent.provider} fallback=${sent.fallback}`);
    audit(send, "otp-sent", "receiver");
    await saveStore(store);
    return NextResponse.json({ ok: true, emailConfigured: true, provider: sent.provider, fallback: sent.fallback });
  }

  if (body.action === "otp-verify") {
    if (rateLimited(clientKey(req, `otp:${send.id}`), 10)) {
      return NextResponse.json({ error: "Too many code tries. Ask for a new code." }, { status: 429 });
    }
    if (!send.otpHash || !send.otpExpiresAt || Date.now() > new Date(send.otpExpiresAt).getTime()) {
      return NextResponse.json({ error: "Code expired. Ask for a new code." }, { status: 400 });
    }
    if (hashValue(`${send.id}:${String(body.code || "").trim()}`) !== send.otpHash) {
      return NextResponse.json({ error: "That code is not right. Check the email and try again." }, { status: 400 });
    }
    send.otpVerifiedAt = new Date().toISOString();
    send.otpHash = undefined;
    audit(send, "email-confirmed", "receiver");
    await saveStore(store);
    return NextResponse.json({ ok: true });
  }

  if (body.action === "execute") {
    const destination = String(body.destination || "");
    if (!/^G[A-Z2-7]{55}$/.test(destination)) {
      return NextResponse.json({ error: "Choose a valid wallet first." }, { status: 400 });
    }
    if (creds && String(send.contact).includes("@") && !send.otpVerifiedAt) {
      return NextResponse.json({ error: "Confirm your email with the code first, then claim." }, { status: 403 });
    }
    if (!send.escrowSecretEnc) {
      return NextResponse.json({ error: "This money was sent straight to a wallet address. Claim it from that wallet instead." }, { status: 400 });
    }
    try {
      const passphrase = send.network === "mainnet" ? StellarSdk.Networks.PUBLIC : StellarSdk.Networks.TESTNET;
      const horizon = horizonFor(send.network);
      const escrow = StellarSdk.Keypair.fromSecret(decryptSecret(send.escrowSecretEnc));
      const asset = String(send.asset).startsWith("XLM") ? StellarSdk.Asset.native() : new StellarSdk.Asset("USDC", send.issuer);

      // Receiver wallet must be able to hold the money. The claim page sets
      // it up first; say so plainly instead of failing on chain.
      if (!asset.isNative()) {
        let destAccount: any = null;
        try { destAccount = await horizon.loadAccount(destination); } catch {}
        const ready = Boolean(destAccount?.balances?.some(
          (b: any) => b.asset_code === "USDC" && b.asset_issuer === send.issuer,
        ));
        if (!ready) {
          return NextResponse.json({
            error: "That wallet cannot receive dollars yet. Tap Make ready to receive dollars first, approve in the wallet, then claim again. The money is still waiting safely.",
          }, { status: 400 });
        }
      }

      // Fresh escrow accounts do not exist yet. Sponsor account plus
      // trustline automatically so the first claim try works.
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
        .addOperation(StellarSdk.Operation.payment({ destination, asset, amount: String(send.amount) }))
        .setTimeout(120).build();
      payTx.sign(escrow);
      const hash = await submitWithSponsor(send, payTx);

      send.status = "claimed";
      send.claimTx = hash;
      send.destination = destination;
      send.claimTokenHash = undefined;
      audit(send, "claimed", destination);
      await recordActivity({
        wallet: destination, kind: "claim", title: "Claimed",
        detail: "Money claimed into this wallet",
        amount: String(send.amount), asset: String(send.asset),
        status: "claimed", network: send.network, txHash: hash, sendId: send.id,
      });
      await cancelReminder(send, creds);
      await saveStore(store);
      await fireWebhook("send.claimed", send);
      return NextResponse.json({ ok: true, hash, destination });
    } catch (e: any) {
      const detail = e?.response?.data?.extras?.result_codes;
      return NextResponse.json({
        error: detail ? `Claim failed: ${JSON.stringify(detail)}. The money is still waiting safely.` : e?.message || "Claim failed. Money still waiting safely.",
      }, { status: 400 });
    }
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
