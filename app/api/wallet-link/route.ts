import { consumeProof } from "@/lib/proof-use";
import { isStrongBackup } from "@/lib/encrypted-backup";
import { NextRequest, NextResponse } from "next/server";
import { findSend } from "@/lib/stellar";
import { hashValue, maskContact, safeEqual } from "@/lib/vault";
import { rateLimited, clientKey } from "@/lib/rate-limit";
import { codeSendRetryAfter, SIGNIN_CODE_LIMIT } from "@/lib/email-code-policy.mjs";
import { sendSigninCodeEmail } from "@/lib/email";
import {
  normalizeEmail, isEmailAddress, isWalletAddress,
  linkWalletEmail, walletLinkForEmail, walletLinkForKey,
  createSigninCode, verifySigninCode,
  saveEncryptedBackup, encryptedBackupForEmail, encryptedBackupStatus,
} from "@/lib/wallet-link";
import { upsertUser } from "@/lib/users";
import { Keypair } from "@stellar/stellar-sdk";
import { recordActivity } from "@/lib/activity";

// Email sign-in for Anyway Wallet. Confirming an email links it to a wallet
// address so the person is recognised and backup can wait until settings.
// Only encrypted backup ciphertext is stored. Restore uses email
// verification plus the locally saved recovery credential.
export async function POST(req: NextRequest) {
  if (await rateLimited(clientKey(req, "wallet-link"), 30)) {
    return NextResponse.json({ error: "Too many tries. Wait a minute." }, { status: 429 });
  }
  const body = await req.json().catch(() => ({}));
  const action = String(body.action || "");

  if (action === "status") {
    const link = await walletLinkForKey(String(body.publicKey || ""));
    return NextResponse.json({ linked: Boolean(link), email: link ? maskContact(link.email) : "" });
  }

  // Claim flow: email already confirmed with the claim code, wallet just
  // created on the receiver device. Link them, claim straight away, and
  // leave backup for More > Private key later.
  if (action === "link-claim") {
    const publicKey = String(body.publicKey || "");
    if (!isWalletAddress(publicKey)) {
      return NextResponse.json({ error: "Choose a valid wallet first." }, { status: 400 });
    }
    const send:any=await findSend(String(body.id||""));
    const token = String(body.token || "");
    if (!send || !send.claimTokenHash || hashValue(token) !== send.claimTokenHash) {
      return NextResponse.json({ error: "This claim link is no longer valid." }, { status: 400 });
    }
    const email = normalizeEmail(send.contact);
    if (!isEmailAddress(email)) {
      return NextResponse.json({ error: "This payment was not sent to an email." }, { status: 400 });
    }
    if (!send.otpVerifiedAt || !send.otpHash || !Number.isFinite(Date.parse(send.otpExpiresAt)) || Date.now()>=Date.parse(send.otpExpiresAt) || !safeEqual(hashValue("claim-grant:"+String(body.grant||"")),send.otpHash)) {
      return NextResponse.json({ error: "Confirm your email with the code first, then we link your wallet." }, { status: 403 });
    }
    const previous=await walletLinkForEmail(email);
    if(previous&&previous.publicKey!==publicKey)return NextResponse.json({error:"An existing wallet is linked to this email. Sign in to that wallet to avoid replacing your backup."},{status:409});
    const link = await linkWalletEmail(email, publicKey);
    if (!link) return NextResponse.json({ error: "Could not link this email yet." }, { status: 400 });
    const consentPromo = typeof body.consentPromo === "boolean" ? body.consentPromo : undefined;
    await upsertUser({ email, publicKey, emailVerified: true, consentPromo, consentSource: "claim-create" }).catch(() => null);
    const backupSaved = false; // Back up from Settings using wallet-signed recovery-code encryption.
    await recordActivity({
      wallet: publicKey, kind: "wallet", title: "Email linked",
      detail: "Email sign-in linked to this wallet", network: send.network,
    });
    return NextResponse.json({ ok: true, email, publicKey, backupSaved });
  }

  if (action === "code-send") {
    const email = normalizeEmail(body.email);
    if (!isEmailAddress(email)) {
      return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
    }
    const retryAfter = await codeSendRetryAfter(rateLimited, `signin-email:${email}`, SIGNIN_CODE_LIMIT);
    if (retryAfter) {
      return NextResponse.json({ error: retryAfter === 60 ? "Wait a minute before requesting another code." : "Too many codes. Wait ten minutes." }, { status: 429, headers: { "Retry-After": String(retryAfter) } });
    }
    const pendingPublicKey = isWalletAddress(body.publicKey) ? String(body.publicKey) : "";
    const existing = await walletLinkForEmail(email);
    // Sign-in lookup with no wallet to link: answer the same either way so
    // nobody can probe which emails have wallets. Only send when it helps:
    // a linked wallet exists, or this device is linking its own wallet.
    if (!existing && !pendingPublicKey) {
      return NextResponse.json({ ok: true, note: "If this email has an Anyway wallet, a code is on its way." });
    }
    try {
      const code = await createSigninCode(email, existing ? "" : pendingPublicKey);
      await sendSigninCodeEmail(email, code);
    } catch (e: any) {
      return NextResponse.json({ error: e?.message || "Code email failed." }, { status: 502 });
    }
    return NextResponse.json({ ok: true, note: `Code sent to ${email}. It expires in 10 minutes.` });
  }

  if (action === "code-verify") {
    const email = normalizeEmail(body.email);
    if (!isEmailAddress(email)) {
      return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
    }
    if (await rateLimited(`signin-verify-email:${email}`, 10)) {
      return NextResponse.json({ error: "Too many code tries. Ask for a new code." }, { status: 429 });
    }
    const result = await verifySigninCode(email, String(body.code || ""));
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    if (result.link) {
      await recordActivity({
        wallet: result.link.publicKey, kind: "wallet", title: "Email sign-in",
        detail: "Email confirmed for this wallet", network: "testnet",
      });
    }
    const profile=body.profile;
    const approvedProfile=profile && normalizeEmail(profile.email)===email && profile.publicKey===result.link?.publicKey;
    const profileSaved=await upsertUser({ email, publicKey: result.link?.publicKey || "", emailVerified: true,
      ...(approvedProfile ? {consentPromo:typeof profile.consentPromo==="boolean"?profile.consentPromo:undefined,consentSource:"verified-onboarding",survey:profile.survey||{}} : {}) }).catch(() => null);
    const backup = await encryptedBackupForEmail(email).catch(() => null);
    return NextResponse.json({
      ok: true,
      email,
      linked: Boolean(result.link),
      profileSaved:Boolean(profileSaved&&approvedProfile),
      publicKey: result.link?.publicKey || "",
      backup: backup && backup.publicKey===result.link?.publicKey ? { ciphertext: backup.ciphertext, salt: backup.salt, iv: backup.iv, iterations: backup.iterations, publicKey: backup.publicKey } : null,
    });
  }

  if (action === "backup-status") {
    const publicKey = String(body.publicKey || "");
    if (!isWalletAddress(publicKey)) return NextResponse.json({ hasBackup: false, email: "" });
    const status=await encryptedBackupStatus(publicKey);
    return NextResponse.json({...status,email:maskContact(status.email)});
  }

  // Settings save: the wallet itself signs the request after the passkey/PIN
  // gate, and the email must already be linked to that wallet.
  if (action === "backup-save") {
    const email = normalizeEmail(body.email);
    const publicKey = String(body.publicKey || "");
    const issuedAt = Number(body.issuedAt) || 0;
    if (!isEmailAddress(email) || !isWalletAddress(publicKey) || !body.backup?.ciphertext) {
      return NextResponse.json({ error: "Backup data is missing." }, { status: 400 });
    }
    if (Math.abs(Date.now() - issuedAt) > 5 * 60 * 1000) {
      return NextResponse.json({ error: "That approval expired. Try again." }, { status: 400 });
    }
    const link = await walletLinkForEmail(email);
    if (!link || link.publicKey !== publicKey) {
      return NextResponse.json({ error: "Link this email to this wallet first." }, { status: 403 });
    }
    if(!isStrongBackup(body.backup))return NextResponse.json({error:"Upgrade to a recovery-code backup. Refresh the app and try again."},{status:400});
    const message = JSON.stringify(["anyway-backup-v2",email,publicKey,issuedAt,String(body.backup.ciphertext),String(body.backup.salt||""),String(body.backup.iv||""),Number(body.backup.iterations)||600000]);
    let signed = false;
    try {
      signed = Keypair.fromPublicKey(publicKey).verify(
        Buffer.from(message), Buffer.from(String(body.signature || ""), "base64"),
      );
    } catch {}
    if (!signed) return NextResponse.json({ error: "Wallet approval did not check out." }, { status: 403 });
    if(!await consumeProof("backup:"+publicKey,String(body.signature||"")))return NextResponse.json({error:"Approval already used. Approve again."},{status:409});
    await saveEncryptedBackup({ email, publicKey, ciphertext: String(body.backup.ciphertext), salt: String(body.backup.salt || ""), iv: String(body.backup.iv || ""), iterations: Number(body.backup.iterations) || 600000 });
    await recordActivity({ wallet: publicKey, kind: "wallet", title: "Encrypted backup saved", detail: "Email and recovery code can restore this wallet", network: "testnet" });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
