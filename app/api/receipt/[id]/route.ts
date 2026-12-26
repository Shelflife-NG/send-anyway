import { NextRequest, NextResponse } from "next/server";
import { findSend, horizonFor, verifyReceiptStatus } from "@/lib/stellar";
import { rateLimited,clientKey } from "@/lib/rate-limit";
import { maskContact } from "@/lib/vault";
import { getActivityByTx } from "@/lib/activity";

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
    const swap=(operations?.records||[]).find((o:any)=>["path_payment_strict_send","path_payment_strict_receive"].includes(o.type));
    if (!found) return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
    return NextResponse.json({
      receipt: {
        kind: "swap",
        title: swap?"Swap":"Transaction",
        detail: "",
        amount: swap?String(swap.amount||""):"",
        asset: swap?(swap.asset_type==="native"?"XLM":swap.asset_code||""):"",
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

  const send = await findSend(id);
  if (!send) return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
  const status = await verifyReceiptStatus(send);
  const title = status === "claimed" ? "Recipient claimed payment"
    : status === "landed" ? "Payment delivered"
    : status === "returned" ? "Returned to sender"
    : status === "cancelled" ? "Cancelled (not paid)"
    : status === "expired" ? "Claim window expired (not paid)"
    : status === "waiting" ? "Waiting for recipient (not paid)" : "Payment not verified";
  const detail = status === "waiting" ? "Funds are reserved, not received. Do not release goods or services based on this receipt."
    : status === "expired" ? "The claim period has ended. This is not a completed payment."
    : status === "unverified" ? "The current payment status could not be verified on Stellar. Do not accept this as proof of payment."
    : status === "returned" || status === "cancelled" ? "The recipient has not been paid by this transfer."
    : "Transaction verified on Stellar. Confirm the network, asset and receiving wallet independently.";
  return NextResponse.json({
    receipt: {
      kind: send.status === "claimed" ? "claim" : "send",
      title,
      detail,
      amount: String(send.amount),
      asset: String(send.asset).replace(/ \(.*\)$/, ""),
      status,
      network: send.network === "mainnet" ? "mainnet" : "testnet",
      from: maskContact(send.sender || ""),
      to: maskContact(send.contact || send.destination || ""),
      receivingWallet: status==="claimed" || status==="landed" ? send.destination : "",
      checkedAt: new Date().toISOString(),
      createdAt: send.createdAt,
      expiresAt: send.status === "waiting" ? send.expiresAt : "",
      txHash: status==="claimed"||status==="returned"?send.claimTx||"":send.createTx||"",
      createTx: send.createTx || "",
      claimTx: send.claimTx || "",
      sendId: send.id,
    },
  });
}
