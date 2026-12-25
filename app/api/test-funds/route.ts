import { rateLimited, clientKey } from "@/lib/rate-limit";
import { NextRequest, NextResponse } from "next/server";
import { checkDestination, fundTestWallet } from "@/lib/stellar";
import { recordActivity } from "@/lib/activity";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const destination = String(body.destination || "").trim();
  if (!/^G[A-Z2-7]{55}$/.test(destination)) {
    return NextResponse.json({ error: "Connect a Stellar wallet first." }, { status: 400 });
  }
  if(await rateLimited(clientKey(req,"test-funds"),10)||await rateLimited("test-funds-wallet:"+destination,3,600000))return NextResponse.json({error:"Test funds limit reached. Try again later."},{status:429});
  const check = await checkDestination(destination, "USDC");
  if (!check.accountExists) {
    return NextResponse.json({ error: "Fund this testnet account with Friendbot first, then add the USDC trustline." }, { status: 400 });
  }
  if (!check.hasTrustline) {
    return NextResponse.json({ error: "Add the USDC trustline in your wallet first." }, { status: 400 });
  }
  if (Number(check.usdcBalance) >= 100) {
    return NextResponse.json({ ok: true, balance: check.usdcBalance, message: "This wallet already has test USDC." });
  }
  const result: any = await fundTestWallet(destination);
  await recordActivity({ wallet: destination, kind: "test-funds", title: "Practice dollars added", detail: "100 test USDC added", amount: "100", asset: "USDC", network: "testnet", txHash: result.hash });
  return NextResponse.json({ ok: true, tx: result.hash, message: "100 test USDC sent to your wallet." });
}
