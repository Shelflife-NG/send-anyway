import crypto from "crypto";
import { safeEqual } from "./vault";

// Short-lived owner session: minted after a wallet signature proof, then the
// dashboard can read its own sends, keys and config without signing per page.
function secret() {
  return process.env.CLAIM_VAULT_KEY || process.env.WEBHOOK_SECRET || "send-anyway-local-vault-key-change-me";
}

export function mintOwnerToken(owner: string) {
  const exp = Date.now() + 12 * 60 * 60 * 1000;
  const payload = Buffer.from(JSON.stringify({ owner, exp })).toString("base64url");
  const sig = crypto.createHmac("sha256", secret()).update(payload).digest("base64url");
  return { token: `${payload}.${sig}`, expiresAt: new Date(exp).toISOString() };
}

export function ownerFromToken(token: string | null | undefined): string | null {
  if (!token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = crypto.createHmac("sha256", secret()).update(payload).digest("base64url");
  if (!safeEqual(sig, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!/^G[A-Z2-7]{55}$/.test(data.owner) || Date.now() > data.exp) return null;
    return data.owner;
  } catch { return null; }
}

export function requestOwner(req: { headers: { get(name: string): string | null } }) {
  return ownerFromToken(req.headers.get("x-anyway-owner-token"));
}
