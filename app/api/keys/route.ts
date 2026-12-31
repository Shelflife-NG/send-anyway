import { NextRequest, NextResponse } from "next/server";
import { listKeys, createKey, revokeKey } from "@/lib/api-keys";
import { requestOwner } from "@/lib/owner-auth";
import { rateLimited, clientKey, guardRequest } from "@/lib/rate-limit";
import { recordActivity } from "@/lib/activity";

// Keys belong to a wallet. Listing, creating and revoking need the owner
// session token minted from a wallet signature, not just the public address.
export async function GET(req: NextRequest) {
  const blocked=await guardRequest(req,"keys-read",60);if(blocked)return blocked;
  const owner = requestOwner(req);
  if (!owner) return NextResponse.json({ error: "Approve in your wallet to view your keys." }, { status: 401 });
  return NextResponse.json({ keys: await listKeys(owner) });
}

export async function POST(req: NextRequest) {
  if (await rateLimited(clientKey(req, "keys"), 30)) {
    return NextResponse.json({ error: "Too many tries. Wait a minute." }, { status: 429 });
  }
  const owner = requestOwner(req);
  if (!owner) return NextResponse.json({ error: "Approve in your wallet to manage your keys." }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  if (body.action === "revoke") {
    const ok = await revokeKey(owner, String(body.id || ""));
    if (!ok) return NextResponse.json({ error: "That key was not found, or is already revoked." }, { status: 404 });
    await recordActivity({ wallet: owner, kind: "developer", title: "API key revoked", detail: "Anyway Send developer key revoked" });
    return NextResponse.json({ ok: true });
  }
  const active = (await listKeys(owner)).filter((k: any) => !k.revokedAt);
  if (active.length >= 10) {
    return NextResponse.json({ error: "You have 10 active keys. Revoke one before creating another." }, { status: 400 });
  }
  const created = await createKey(owner, String(body.name || "Default key"));
  await recordActivity({ wallet: owner, kind: "developer", title: "API key created", detail: `Anyway Send key "${String(body.name || "Default key").slice(0, 40)}" created` });
  return NextResponse.json(created);
}
