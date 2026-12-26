import crypto from "crypto";
import { vaultSecret } from "./server-secret";
import * as StellarSdk from "@stellar/stellar-sdk";

function vaultKey() {
  const raw = vaultSecret();
  return crypto.createHash("sha256").update(raw).digest();
}

export function encryptSecret(secret: string) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", vaultKey(), iv);
  const body = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return [iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), body.toString("base64url")].join(".");
}

export function decryptSecret(packed: string) {
  const [iv, tag, body] = packed.split(".").map((part) => Buffer.from(part, "base64url"));
  const decipher = crypto.createDecipheriv("aes-256-gcm", vaultKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(body), decipher.final()]).toString("utf8");
}

export const hashValue = (value: string) => crypto.createHash("sha256").update(value).digest("hex");

export function safeEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

// A proof is a signed, never-submitted Stellar transaction whose single
// manageData operation names the action. Signature is a property on the
// decorated signature object in the current Stellar SDK, not a method.
export function verifySenderProof(
  send: any,
  xdr: string,
  expected?: { name: string; value?: string; maxAgeMs?: number },
) {
  if (!send?.sender || !xdr) return false;
  try {
    const passphrase = send.network === "mainnet" ? StellarSdk.Networks.PUBLIC : StellarSdk.Networks.TESTNET;
    const parsed: any = StellarSdk.TransactionBuilder.fromXDR(xdr, passphrase);
    const tx: any = parsed.innerTransaction || parsed;
    if (tx.source !== send.sender) return false;
    const nowSec = Math.floor(Date.now() / 1000);
    const bounds = tx.timeBounds || tx._timeBounds;
    if (!bounds?.maxTime || Number(bounds.maxTime) < nowSec || Number(bounds.maxTime)>nowSec+600) return false;
    if (bounds?.minTime && Number(bounds.minTime) > nowSec + 300) return false;
    if (expected) {
      const ops = tx.operations || [];
      if (ops.length !== 1 || ops[0].type !== "manageData" || ops[0].name !== expected.name) return false;
      const value = ops[0].value ? Buffer.from(ops[0].value).toString("utf8") : "";
      if (expected.value !== undefined && value !== expected.value) return false;
      if (expected.maxAgeMs) {
        const at = Number(value);
        if (!Number.isFinite(at) || Math.abs(Date.now() - at) > expected.maxAgeMs) return false;
      }
    }
    const keypair = StellarSdk.Keypair.fromPublicKey(send.sender);
    const hash = tx.hash();
    return (tx.signatures || []).some((sig: any) => {
      try {
        const signature = typeof sig.signature === "function" ? sig.signature() : sig.signature;
        return Boolean(signature) && keypair.verify(hash, signature);
      } catch { return false; }
    });
  } catch {
    return false;
  }
}

export function publicSend(send: any) {
  if (!send) return send;
  const { escrowSecretEnc, claimTokenHash, otpHash, emailProvider, emailFallback, emailError, ...rest } = send;
  return {...rest, canCancel: send.status==="waiting" && Boolean(escrowSecretEnc)};
}

export function maskContact(contact: string) {
  const value = String(contact || "");
  if (value.includes("@")) {
    const [name, domain] = value.split("@");
    return `${name.slice(0, 1)}***@${domain || ""}`;
  }
  if (/^G[A-Z2-7]{55}$/.test(value)) return `${value.slice(0, 6)}…${value.slice(-5)}`;
  return value ? "***" : value;
}

// What anyone may see without proving they own the send: status and amount
// for the wallet activity list, no receiver email, note, audit or email ids.
export function maskedSend(send: any) {
  if (!send) return send;
  const rest = publicSend(send);
  return {
    ...rest,
    contact: maskContact(rest.contact),
    destination: maskContact(rest.destination),
    note: "",
    audit: undefined,
    emailId: undefined,
    reminderId: undefined,
    masked: true,
  };
}
