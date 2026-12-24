import { NextRequest, NextResponse } from "next/server";
import { listKeys, createKey, revokeKey } from "@/lib/api-keys";
import { requestOwner } from "@/lib/owner-auth";
import { rateLimited, clientKey } from "@/lib/rate-limit";

// Keys belong to a wallet. Listing, creating and revoking need the owner
// session token minted from a wallet signature, not just the public address.
export async function GET(req: NextRequest) {
  const owner = requestOwner(req);
  if (!owner) return NextResponse.json({ error: "Approve in your wallet to view your keys." }, { status: 401 });
  return NextResponse.json({ keys: await listKeys(owner) });
}

export async function POST(req: NextRequest) {
  if (rateLimited(clientKey(req, "keys"), 30)) {
    return NextResponse.json({ error: "Too many tries. Wait a minute." }, { status: 429 });
  }
  const owner = requestOwner(req);
  if (!owner) return NextResponse.json({ error: "Approve in your wallet to manage your keys." }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  if (body.action === "revoke") {
    const ok = await revokeKey(owner, String(body.id || ""));
    if (!ok) return NextResponse.json({ error: "That key was not found, or is already revoked." }, { status: 404 });
    return NextResponse.json({ ok: true });
  }
  const active = (await listKeys(owner)).filter((k: any) => !k.revokedAt);
  if (active.length >= 10) {
    return NextResponse.json({ error: "You have 10 active keys. Revoke one before creating another." }, { status: 400 });
  }
  return NextResponse.json(await createKey(owner, String(body.name || "Default key")));
}
