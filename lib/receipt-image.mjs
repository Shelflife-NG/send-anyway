import { formatReceiptAmount, receiptPresentation, receiptDocumentTitle, receiptAccountingRows } from "./receipt-presentation.mjs";

function date(value) {
  if (!value) return "";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().replace("T", " ").slice(0, 16) + " UTC";
}

// A downloaded receipt never contains a private claim URL, even if a caller
// accidentally passes one. Only public receipt routes and the network survive.
export function publicReceiptUrl(value) {
  try {
    const url = new URL(value);
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password ||
        !/^\/receipt\/[a-zA-Z0-9_-]{1,100}$/.test(url.pathname)) return "";
    const network = url.searchParams.get("n");
    url.search = network === "mainnet" ? "?n=mainnet" : "";
    url.hash = "";
    return url.toString();
  } catch { return ""; }
}

export function receiptImageModel(receipt, url) {
  const presentation = receiptPresentation(receipt.status, receipt.kind);
  const rows = [
    ["Date and time", date(receipt.settledAt || receipt.createdAt)],
    ["Claim deadline", ["waiting","expired"].includes(receipt.status) ? date(receipt.expiresAt) : ""],
    ["Network", receipt.network === "mainnet" ? "Stellar Mainnet" : "Stellar Testnet"],
    ...receiptAccountingRows(receipt),
    [presentation.transaction, /^[a-f0-9]{64}$/i.test(receipt.txHash || "") ? receipt.txHash : ""],
  ].filter(([,value])=>value);
  const status = receipt.status;
  const note = receipt.kind === "transaction" ? "This record confirms a transaction, not a specific payment."
    : status === "waiting" ? "Funds are reserved, not received."
    : status === "unverified" ? "Payment status could not be verified."
    : status === "expired" ? "The sender can reclaim the unclaimed funds."
    : status === "cancelled" ? "The recipient was not paid."
    : status === "returned" ? "Funds returned to the sender."
    : status === "failed" ? "The transaction did not complete."
    : "";
  const documentTitle=receiptDocumentTitle(status,receipt.kind);
  const amount = typeof receipt.amount === "string" && /^\d+(\.\d{1,7})?$/.test(receipt.amount) &&
    typeof receipt.asset === "string" && /^[a-zA-Z0-9]{1,12}$/.test(receipt.asset)
    ? formatReceiptAmount(receipt.amount) + " " + receipt.asset : "";
  return {
    documentTitle,
    filename:documentTitle==="Transaction receipt"?"anyway-receipt.png":documentTitle==="Payment status"?"anyway-payment-status.png":"anyway-transaction-record.png",
    amount, status:presentation.label, tone:presentation.tone, rows, note,
    url:publicReceiptUrl(url)
  };
}
