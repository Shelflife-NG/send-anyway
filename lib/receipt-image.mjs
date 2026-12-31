import { formatReceiptAmount, receiptPresentation, receiptDocumentTitle } from "./receipt-presentation.mjs";

function date(value) {
  if (!value) return "";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().replace("T", " ").slice(0, 16) + " UTC";
}

// Whitelist only public receipt fields; never export tokens, notes, email credentials or a claim URL.
export function receiptImageModel(receipt, url, checkedAt = new Date().toISOString()) {
  const presentation = receiptPresentation(receipt.status, receipt.kind);
  const mask = value => {
    const s = String(value || "");
    if (s.includes("@")) return s.replace(/^([^@])[^@]*@/, "$1***@");
    return s;
  };
  const rows = [
    ["From", mask(receipt.from)], ["To", mask(receipt.to)],
    ["Receiving wallet", receipt.receivingWallet || ""], ["Asset issuer", receipt.assetIssuer || ""],
    ["Date", date(receipt.createdAt)], ["Claim before", date(receipt.expiresAt)],
    ["Network", receipt.network === "mainnet" ? "Stellar · Mainnet" : "Stellar · Testnet (no real value)"],
    [presentation.transaction, /^[a-f0-9]{64}$/i.test(receipt.txHash || "") ? receipt.txHash : ""],
    ["Status checked", date(receipt.checkedAt || checkedAt)]
  ].filter(([,value])=>value);
  const warning = receipt.kind === "transaction" ? "This record does not verify a specific payment." : receipt.status === "waiting" ? "Funds are reserved, not received. Do not accept this as proof of payment."
    : receipt.status === "unverified" ? "Payment status is not verified. Do not accept this as proof of payment."
    : receipt.status === "expired" || receipt.status === "cancelled" || receipt.status === "returned" ? "This transfer has not paid the recipient."
    : receipt.status === "failed" ? "This transaction did not complete."
    : "Verify the current status and receiving account before relying on this receipt.";
  const documentTitle=receiptDocumentTitle(receipt.status,receipt.kind);
  return { documentTitle, filename:documentTitle==="Transaction receipt"?"anyway-receipt.png":documentTitle==="Payment status"?"anyway-payment-status.png":"anyway-transaction-record.png", amount: receipt.amount ? formatReceiptAmount(receipt.amount) + " " + String(receipt.asset || "") : "",
    status: presentation.label, tone: presentation.tone, rows, warning, url };
}
