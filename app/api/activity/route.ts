import { NextRequest, NextResponse } from "next/server";
import { listActivity, recordActivity, ACTIVITY_KINDS } from "@/lib/activity";
import { horizonFor } from "@/lib/stellar";
import { rateLimited, clientKey } from "@/lib/rate-limit";

// Activity for one wallet: swap, send, claim, receive, make-ready, cash
// out, developer and wallet actions. Titles and details are sanitised on
// the server, emails are masked, and a transaction hash must really
// involve this wallet on Stellar before it is recorded.
export async function GET(req: NextRequest) {
  const wallet = req.nextUrl.searchParams.get("wallet") || "";
  if (!/^G[A-Z2-7]{55}$/.test(wallet)) {
    return NextResponse.json({ activity: [] });
  }
  const network = req.nextUrl.searchParams.get("network");
  const activity = await listActivity(wallet);
  return NextResponse.json({ activity: network ? activity.filter(row => row.network === network) : activity });
}

async function txInvolvesWallet(wallet: string, hash: string, network: string) {
  try {
    const horizon = horizonFor(network);
    const tx: any = await horizon.transactions().transaction(hash).call();
    if (tx.source_account === wallet) return true;
    const ops: any = await horizon.operations().forTransaction(hash).limit(50).call();
    return (ops.records || []).some((op: any) =>
      [op.source_account, op.from, op.to, op.account, op.funder, op.claimant, op.trustor, op.destination]
        .includes(wallet));
  } catch {
    return false;
  }
}

export async function POST(req: NextRequest) {
  if (rateLimited(clientKey(req, "activity"), 120)) {
    return NextResponse.json({ error: "Too many activity records. Wait a minute." }, { status: 429 });
  }
  const body = await req.json().catch(() => ({}));
  const wallet = String(body.wallet || "");
  const kind = String(body.kind || "");
  if (!/^G[A-Z2-7]{55}$/.test(wallet) || !(ACTIVITY_KINDS as readonly string[]).includes(kind)) {
    return NextResponse.json({ error: "That activity record is not valid." }, { status: 400 });
  }
  const network = body.network === "mainnet" ? "mainnet" : "testnet";
  const txHash = String(body.txHash || "");
  if (txHash && !(await txInvolvesWallet(wallet, txHash, network))) {
    return NextResponse.json(
      { error: "We could not find that transaction for this wallet on Stellar yet." },
      { status: 400 },
    );
  }
  const row = await recordActivity({
    wallet,
    kind,
    title: String(body.title || ""),
    detail: String(body.detail || ""),
    amount: String(body.amount || ""),
    asset: String(body.asset || ""),
    status: String(body.status || "done"),
    network,
    txHash,
    sendId: String(body.sendId || ""),
  });
  return NextResponse.json({ ok: true, activity: row });
}
