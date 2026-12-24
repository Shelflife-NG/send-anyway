import { NextRequest, NextResponse } from "next/server";
import { verifySenderProof } from "@/lib/vault";
import { mintOwnerToken } from "@/lib/owner-auth";
import { rateLimited, clientKey } from "@/lib/rate-limit";

export async function POST(req: NextRequest) {
  if (rateLimited(clientKey(req, "owner-session"), 30)) {
    return NextResponse.json({ error: "Too many tries. Wait a minute." }, { status: 429 });
  }
  const body = await req.json().catch(() => ({}));
  const owner = String(body.owner || "");
  if (!/^G[A-Z2-7]{55}$/.test(owner)) {
    return NextResponse.json({ error: "Connect your wallet first." }, { status: 400 });
  }
  const network = body.network === "mainnet" ? "mainnet" : "testnet";
  const ok = verifySenderProof({ sender: owner, network }, String(body.proofXdr || ""), {
    name: "anyway-owner-session",
    maxAgeMs: 5 * 60000,
  });
  if (!ok) return NextResponse.json({ error: "Approve in your wallet to view your developer data." }, { status: 401 });
  return NextResponse.json(mintOwnerToken(owner));
}
