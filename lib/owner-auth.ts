import crypto from "crypto";
import { safeEqual } from "./vault";
import { vaultSecret } from "./server-secret";

// Short-lived owner session: minted after a wallet signature proof, then the
// dashboard can read its own sends, keys and config without signing per page.
export function mintOwnerToken(owner: string) {
  const exp = Date.now() + 60 * 60 * 1000;
  const payload = Buffer.from(JSON.stringify({ owner, exp })).toString("base64url");
  const sig = crypto.createHmac("sha256", vaultSecret()).update(payload).digest("base64url");
  return { token: `${payload}.${sig}`, expiresAt: new Date(exp).toISOString() };
}

export function ownerFromToken(token: string | null | undefined): string | null {
  if (!token) return null;
  try {
    const [payload, sig, extra] = token.split(".");
    if (!payload || !sig || extra !== undefined) return null;
    const expected = crypto.createHmac("sha256", vaultSecret()).update(payload).digest("base64url");
    if (!safeEqual(sig, expected)) return null;
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!/^G[A-Z2-7]{55}$/.test(data.owner) || !Number.isFinite(data.exp) || Date.now() > data.exp) return null;
    return data.owner;
  } catch { return null; }
}

export const OWNER_COOKIE = "anyway-owner-session";
export function requestOwner(req: { headers: { get(name: string): string | null } }) {
  const header=req.headers.get("x-anyway-owner-token");
  if(!header?.startsWith("cookie-session:")) return ownerFromToken(header);
  // Require a same-origin custom header and the matching public wallet address.
  const cookie=req.headers.get("cookie")?.split(";").map(s=>s.trim()).find(s=>s.startsWith(OWNER_COOKIE+"="))?.slice(OWNER_COOKIE.length+1);
  const owner=ownerFromToken(cookie);
  return owner && header==="cookie-session:"+owner ? owner : null;
}
