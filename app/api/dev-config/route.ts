import { consumeProof } from "@/lib/proof-use";
import { NextRequest, NextResponse } from "next/server";
import { getDevConfig, saveDevConfig, publicDevConfig } from "@/lib/dev-config";
import { verifySenderProof } from "@/lib/vault";
import { requestOwner } from "@/lib/owner-auth";
import { rateLimited, clientKey, guardRequest } from "@/lib/rate-limit";
import { validWebhookTarget } from "@/lib/webhook-target";
import { recordActivity } from "@/lib/activity";

// Reading or saving a developer's config needs their owner session token or
// a fresh wallet signature. Knowing the public address is not enough.
export async function GET(req: NextRequest) {
  const blocked=await guardRequest(req,"dev-config-read",60);if(blocked)return blocked;
  const owner = requestOwner(req);
  if (!owner) return NextResponse.json({ error: "Approve in your wallet to view your settings." }, { status: 401 });
  return NextResponse.json({ config: publicDevConfig(await getDevConfig(owner)) });
}

export async function POST(req: NextRequest) {
  if (await rateLimited(clientKey(req, "dev-config"), 30)) {
    return NextResponse.json({ error: "Too many tries. Wait a minute." }, { status: 429 });
  }
  const body = await req.json().catch(() => ({}));
  const owner = String(body.owner || "");
  if (!/^G[A-Z2-7]{55}$/.test(owner)) {
    return NextResponse.json({ error: "Connect your wallet first." }, { status: 400 });
  }
  const sessionOwner = requestOwner(req);
  const network = body.network === "mainnet" ? "mainnet" : "testnet";
  const proofOk = verifySenderProof({ sender: owner, network }, String(body.proofXdr || ""), {
    name: "anyway-dev-config",
    maxAgeMs: 5 * 60000,
  });
  if (sessionOwner !== owner && !proofOk) {
    return NextResponse.json({ error: "Approve in your wallet to save these settings." }, { status: 401 });
  }
  const emailFrom = String(body.emailFrom || "").trim();
  if (emailFrom && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailFrom.replace(/^.*<|>.*$/g, ""))) {
    return NextResponse.json({ error: "Email from must be an email address on your verified Resend domain." }, { status: 400 });
  }
  const webhookUrl = String(body.webhookUrl || "").trim();
  if (webhookUrl && !validWebhookTarget(webhookUrl)) {
    return NextResponse.json({ error: "Use a public HTTPS webhook URL without credentials or a custom port." }, { status: 400 });
  }
  if(sessionOwner!==owner&&!await consumeProof("dev-config",String(body.proofXdr||"")))return NextResponse.json({error:"Approval already used. Approve again."},{status:409});
  const saved = await saveDevConfig(owner, {
    emailFrom,
    webhookUrl,
    resendKey: String(body.resendKey || ""),
    walletConnectProjectId: String(body.walletConnectProjectId || ""),
    webhookSecret: String(body.webhookSecret || ""),
  });
  await recordActivity({ wallet: owner, kind: "developer", title: "Developer settings saved", detail: "Anyway Send app config updated", network });
  return NextResponse.json({ ok: true, config: publicDevConfig(saved) });
}
