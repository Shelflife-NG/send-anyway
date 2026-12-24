import { NextRequest, NextResponse } from "next/server";
import { loadStore } from "@/lib/stellar";
import { maskContact } from "@/lib/vault";
import { getActivityByTx } from "@/lib/activity";

// Public receipt. Safe to share: amount, status, date, masked sender and
// receiver, transaction hashes. Never the claim token, full email or note.
// Send and claim receipts use the send id. Swap receipts use tx-<hash>,
// with ?n=mainnet when it was live money.
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;

  if (id.startsWith("tx-")) {
    const hash = id.slice(3).toLowerCase();
    if (!/^[a-f0-9]{64}$/.test(hash)) {
      return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
    }
    const network = req.nextUrl.searchParams.get("n") === "mainnet" ? "mainnet" : "testnet";
    const row = await getActivityByTx(hash);
    if (row && row.network === network) {
      return NextResponse.json({
        receipt: {
          kind: row.kind,
          title: row.title,
          detail: row.detail,
          amount: row.amount,
          asset: row.asset,
          status: row.status,
          network: row.network,
          from: maskContact(row.wallet),
          to: "",
          createdAt: row.createdAt,
          txHash: row.txHash,
          sendId: row.sendId || "",
        },
      });
    }
    // No app record, for example an older swap. The chain is the proof.
    const horizon = network === "mainnet" ? "https://horizon.stellar.org" : "https://horizon-testnet.stellar.org";
    const found = await fetch(`${horizon}/transactions/${hash}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    if (!found) return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
    return NextResponse.json({
      receipt: {
        kind: "swap",
        title: "Transaction",
        detail: "",
        amount: "",
        asset: "",
        status: found.successful ? "done" : "failed",
        network,
        from: maskContact(found.source_account || ""),
        to: "",
        createdAt: found.created_at || "",
        txHash: hash,
        sendId: "",
      },
    });
  }

  const send = (await loadStore()).sends.find((s: any) => s.id === id);
  if (!send) return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
  const title = send.status === "claimed" ? "Claimed"
    : send.status === "landed" ? "Sent"
    : send.status === "returned" ? "Returned to sender"
    : send.status === "cancelled" ? "Cancelled"
    : send.status === "waiting" ? (new Date(send.expiresAt).getTime() <= Date.now() ? "Claim window expired" : "Waiting for recipient") : "Transfer status: " + send.status;
  return NextResponse.json({
    receipt: {
      kind: send.status === "claimed" ? "claim" : "send",
      title,
      detail: "",
      amount: String(send.amount),
      asset: String(send.asset).replace(/ \(.*\)$/, ""),
      status: send.status,
      network: send.network === "mainnet" ? "mainnet" : "testnet",
      from: maskContact(send.sender || ""),
      to: maskContact(send.contact || send.destination || ""),
      createdAt: send.createdAt,
      expiresAt: send.status === "waiting" ? send.expiresAt : "",
      txHash: send.claimTx || send.createTx || "",
      createTx: send.createTx || "",
      claimTx: send.claimTx || "",
      sendId: send.id,
    },
  });
}
