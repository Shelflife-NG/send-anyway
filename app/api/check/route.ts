import { NextRequest, NextResponse } from "next/server";
import { checkDestination } from "@/lib/stellar";
import { authenticateKey, presentedKey } from "@/lib/api-keys";
import { rateLimited, clientKey } from "@/lib/rate-limit";
// @ts-ignore plain mjs logic
import { routeDecision } from "@/lib/logic.mjs";

export async function POST(req: NextRequest) {
  if (await rateLimited(clientKey(req, "check"), 120)) {
    return NextResponse.json({ error: "Too many checks. Wait a minute." }, { status: 429 });
  }
  // Wallet screens check without a key. SDK calls present one, and a wrong
  // or revoked key is rejected instead of silently passing.
  const key = presentedKey(req);
  if (key && !(await authenticateKey(key))) {
    return NextResponse.json({ error: "That API key is not valid. Create a new one in Anyway Send, API keys." }, { status: 401 });
  }
  const { destination, asset, network, directOnly } = await req.json().catch(() => ({}));
  if (!destination || typeof destination !== "string" || !/^G[A-Z2-7]{55}$/.test(destination.trim())) {
    return NextResponse.json({ error: "destination must be a Stellar address starting with G" }, { status: 400 });
  }
  if(asset!=null&&!["USDC","XLM"].includes(asset)||network!=null&&!["testnet","mainnet"].includes(network))return NextResponse.json({error:"Invalid asset or network."},{status:400});
  try {
    const check = await checkDestination(
      destination.trim(),
      asset === "XLM" ? "XLM" : "USDC",
      network === "mainnet" ? "mainnet" : "testnet",
    );
    return NextResponse.json({ ...check, ...routeDecision(check, directOnly === true || network === "mainnet") });
  } catch {
    return NextResponse.json({ error: "Could not check that address. Is it a valid Stellar public key?" }, { status: 400 });
  }
}
