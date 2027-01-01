import { NextRequest, NextResponse } from "next/server";
import { findSend, horizonFor, verifyReceiptStatus, confirmedNetworkFee, type ReceiptAccounting } from "@/lib/stellar";
import { rateLimited,clientKey } from "@/lib/rate-limit";
import { maskContact } from "@/lib/vault";
import { classifyChainReceipt } from "@/lib/chain-receipt.mjs";

// Public receipt. Safe to share: amount, status, date, masked sender and
// receiver, transaction hashes. Never the claim token, full email or note.
// Send and claim receipts use the send id. Swap receipts use tx-<hash>,
// with ?n=mainnet when it was live money.
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if(await rateLimited(clientKey(req,"receipt"),60))return NextResponse.json({error:"Too many receipt checks. Try again shortly."},{status:429});
  const { id } = await ctx.params;

  if (id.startsWith("tx-")) {
    const hash = id.slice(3).toLowerCase();
    if (!/^[a-f0-9]{64}$/.test(hash)) {
      return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
    }
    const network = req.nextUrl.searchParams.get("n") === "mainnet" ? "mainnet" : "testnet";
    const horizon=horizonFor(network);
    const found:any=await horizon.transactions().transaction(hash).call().catch(()=>null);
    const operations:any=found?await horizon.operations().forTransaction(hash).limit(50).call().catch(()=>null):null;
    if (!found) return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
    const model=classifyChainReceipt(found,operations);
    return NextResponse.json({receipt:{...model,network,from:maskContact(model.from),to:maskContact(model.to),createdAt:found.created_at||"",checkedAt:new Date().toISOString(),sendNetworkFee:confirmedNetworkFee(found),txHash:hash,sendId:""}});

  }

  const send = await findSend(id);
  if (!send) return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
  const accounting: ReceiptAccounting = {};
  const status = await verifyReceiptStatus(send, accounting);
  const title = status === "claimed" ? "Payment claimed"
    : status === "landed" ? "Payment delivered"
    : status === "returned" ? "Returned to sender"
    : status === "cancelled" ? "Cancelled"
    : status === "expired" ? "Claim window expired"
    : status === "waiting" ? "Waiting for recipient" : "Payment not verified";
  const detail = status === "waiting" ? "Funds are reserved until the recipient claims."
    : status === "expired" ? "The sender can reclaim the unclaimed funds."
    : status === "unverified" ? "Current payment status is unavailable. Check again shortly."
    : status === "returned" ? "Funds have been returned to the sender."
    : status === "cancelled" ? "The recipient was not paid."
    : "";
  return NextResponse.json({
    receipt: {
      kind: status === "claimed" ? "claim" : "send",
      title,
      detail,
      amount: String(send.amount),
      asset: String(send.asset).replace(/ \(.*\)$/, ""),
      status,
      network: send.network === "mainnet" ? "mainnet" : "testnet",
      from: maskContact(send.sender || ""),
      to: maskContact(send.contact || send.destination || ""),
      receivingWallet: status==="claimed" || status==="landed" ? send.destination : "",
      ...accounting,
      checkedAt: new Date().toISOString(),
      createdAt: send.createdAt,
      expiresAt: status === "waiting" || status === "expired" ? send.expiresAt : "",
      txHash: status==="claimed"||status==="returned"?send.claimTx||"":send.createTx||"",
      createTx: send.createTx || "",
      claimTx: send.claimTx || "",
      sendId: send.id,
    },
  });
}
