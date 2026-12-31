import { managedEmail, managedEscrowAddress } from "@/lib/managed-email";
import { requiresEmailGrant } from "@/lib/fraud-policy.mjs";
import { acquireSendLock } from "@/lib/send-lock";
import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { vaultSecret } from "@/lib/server-secret";
import * as StellarSdk from "@stellar/stellar-sdk";
import {
  findSend as readSend, saveStore, fireWebhook, horizonFor,
  releaseEscrow, plainStellarError, verifyTxOnChain,
} from "@/lib/stellar";
import { decryptSecret, hashValue, safeEqual } from "@/lib/vault";
import { emailCredsFor, sendOtpEmail, cancelReminder } from "@/lib/email";
import { rateLimited, clientKey } from "@/lib/rate-limit";
import { codeSendRetryAfter, CLAIM_CODE_LIMIT } from "@/lib/email-code-policy.mjs";
import { recordActivity } from "@/lib/activity";

async function findSend(id: string, token: string) {
  const send:any=await readSend(id);
  const store={sends:send?[send]:[],webhooks:[]};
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
  if (await rateLimited(clientKey(req, "claim"), 60)) {
    return NextResponse.json({ error: "Too many tries. Wait a minute." }, { status: 429 });
  }
  const body = await req.json().catch(() => ({}));
  const unlock=await acquireSendLock("send:"+String(body.id || ""));
  if(!unlock)return NextResponse.json({error:"This transfer is being updated. Wait and check its status."},{status:409});
  try {
  const { store, send, error } = await findSend(String(body.id || ""), String(body.token || ""));
  if (!send) return NextResponse.json({ error }, { status: 400 });
  if (send.status !== "waiting") return NextResponse.json({ error: `Already ${send.status}.` }, { status: 400 });
  if(!Number.isFinite(Date.parse(send.expiresAt))||Date.now()>=Date.parse(send.expiresAt)&&!(body.action==="execute"&&send.claimTx))return NextResponse.json({error:"The claim window expired."},{status:400});
  if (body.action === "otp-send") {
    const retryAfter = await codeSendRetryAfter(rateLimited, "claim-otp-send:" + send.id, CLAIM_CODE_LIMIT);
    if (retryAfter) return NextResponse.json({ error: retryAfter === 60 ? "Wait a minute before requesting another code." : "Too many codes. Wait ten minutes." }, { status: 429, headers: { "Retry-After": String(retryAfter) } });
  }
  if (body.action === "otp-verify" && await rateLimited(`claim-otp:${send.id}`, 10)) {
    return NextResponse.json({ error: "Too many code tries. Wait a minute." }, { status: 429, headers: { "Retry-After": "60" } });
  }
  const creds = await emailCredsFor(send);
  // Independently controlled service owns OTP, immutable reservation and
  // signing; app OTP state is only a compatibility mirror for wallet linking.
  if(managedEscrowAddress(send.escrowSecretEnc)){
    try{
      if(!["otp-send","otp-verify","activation-prepare","execute"].includes(body.action))return NextResponse.json({error:"Unknown action."},{status:400});
      const response=await managedEmail(body.action,{id:send.id,token:body.token,code:body.code,grant:body.grant,destination:body.destination,xdr:body.xdr},send.network);
      if(body.action==="otp-verify"){
        if(typeof response.grant!=="string")throw Error("Verification failed.");
        send.otpVerifiedAt=new Date().toISOString();send.otpHash=hashValue("claim-grant:"+response.grant);send.otpExpiresAt=new Date(Date.now()+10*60000).toISOString();
        await saveStore(store);
      }
      if(body.action==="execute"||(body.action==="activation-prepare"&&response.hash)){
        if(!response.hash||response.destination!==body.destination||!await verifyTxOnChain(send,response.hash,"claimed",body.destination))throw Error("Payout not confirmed.");
        send.claimTx=response.hash;send.status="claimed";send.destination=body.destination;send.claimTokenHash=undefined;send.otpHash=undefined;send.otpExpiresAt=undefined;
        audit(send,"claimed",body.destination);
        await saveStore(store);
        await recordActivity({wallet:body.destination,kind:"claim",title:"Claimed",detail:"Payment confirmed on Stellar",amount:String(send.amount),asset:String(send.asset),status:"claimed",network:send.network,txHash:response.hash,sendId:send.id}).catch(()=>{});
        await cancelReminder(send,creds).catch(()=>{});await fireWebhook("send.claimed",send).catch(()=>{});
      }
      return NextResponse.json(response);
    }catch{
      if (body.action === "otp-send") return NextResponse.json({error:"Could not send a code yet. Wait a minute and try again."},{status:409,headers:{"Retry-After":"60"}});
      return NextResponse.json({error:"Independent claim could not be confirmed. Check your original payment before retrying."},{status:409});
    }
  }


  if (body.action === "otp-send") {
    if (!creds) {
      return NextResponse.json({
        error: send.viaApi
          ? "Email is not switched on for this app yet. The sender app needs to finish email setup in Anyway Send settings. A claim requires email verification."
          : "Email is not switched on yet, so codes cannot send. A claim requires email verification.",
        emailConfigured: false,
      }, { status: 501 });
    }
    const code = String(crypto.randomInt(100000, 1000000));
    send.otpHash = hashValue(`otp:${send.id}:${code}:${vaultSecret()}`);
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
    return NextResponse.json({ ok: true, emailConfigured: true });
  }

  if (body.action === "otp-verify") {
    if (send.otpVerifiedAt || !send.otpHash || !send.otpExpiresAt || Date.now() > new Date(send.otpExpiresAt).getTime()) {
      return NextResponse.json({ error: "Code expired. Ask for a new code." }, { status: 400 });
    }
    if (hashValue(`otp:${send.id}:${String(body.code || "").replace(/\D/g, "")}:${vaultSecret()}`) !== send.otpHash) {
      return NextResponse.json({ error: "That code is not right. Check the email and try again." }, { status: 400 });
    }
    send.otpVerifiedAt = new Date().toISOString();
    const grant=crypto.randomBytes(32).toString("base64url");
    send.otpHash=hashValue("claim-grant:"+grant);
    send.otpExpiresAt=new Date(Date.now()+10*60000).toISOString();
    audit(send, "email-confirmed", "receiver");
    await saveStore(store);
    return NextResponse.json({ ok: true, grant });
  }

  if (body.action === "execute") {
    const destination = String(body.destination || "");
    if (!StellarSdk.StrKey.isValidEd25519PublicKey(destination)) {
      return NextResponse.json({ error: "Choose a valid wallet first." }, { status: 400 });
    }
    if (requiresEmailGrant(send) && (!send.otpVerifiedAt||!send.otpHash||!Number.isFinite(Date.parse(send.otpExpiresAt))||Date.now()>=Date.parse(send.otpExpiresAt)||!safeEqual(hashValue("claim-grant:"+String(body.grant||"")),send.otpHash))) {
      return NextResponse.json({ error: "Confirm your email with the code first, then claim." }, { status: 403 });
    }
    if (destination === send.destination) return NextResponse.json({error:"Choose your own receiving wallet."},{status:400});
    if (!send.escrowSecretEnc) {
      return NextResponse.json({ error: "This money was sent straight to a wallet address. Claim it from that wallet instead." }, { status: 400 });
    }
    try {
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

      // Recover a previously submitted claim if the response or final database
      // write was lost. The hash is persisted before each atomic payout.
      const recovered = send.claimTx && await verifyTxOnChain(send,send.claimTx,"claimed",destination);
      const hash = recovered ? send.claimTx : await releaseEscrow(send, escrow, destination, async pendingHash=>{
        send.claimTx=pendingHash;
        await saveStore(store);
      });

      send.status = "claimed";
      send.claimTx = hash;
      send.destination = destination;
      send.claimTokenHash = undefined;
      send.otpHash=undefined;send.otpExpiresAt=undefined;
      audit(send, "claimed", destination);
      await recordActivity({
        wallet: destination, kind: "claim", title: "Claimed",
        detail: "Money claimed into this wallet",
        amount: String(send.amount), asset: String(send.asset),
        status: "claimed", network: send.network, txHash: hash, sendId: send.id,
      });
      await saveStore(store);
      await cancelReminder(send, creds).catch(()=>{});
      await fireWebhook("send.claimed", send);
      return NextResponse.json({ ok: true, hash, destination });
    } catch (e: any) {
      console.error(`[Anyway claim] execute failed send=${send.id}: ${JSON.stringify(e?.response?.data?.extras?.result_codes || e?.message || e)}`);
      return NextResponse.json({
        error: plainStellarError(e, "Claim could not be confirmed. Check your wallet and payment status before trying again."),
      }, { status: 400 });
    }
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } finally { await unlock().catch(()=>{}); }
}

