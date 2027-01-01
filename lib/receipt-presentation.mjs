// Presentation only. Never infer settlement from a transaction hash or a deadline.
export function receiptPresentation(status, kind) {
  switch (status) {
    case "claimed": return { label:"Claimed", tone:"success", transaction:"Claim transaction", explorer:"View claim transaction" };
    case "landed": return { label:"Delivered", tone:"success", transaction:"Payment transaction", explorer:"View payment transaction" };
    case "returned": return { label:"Returned", tone:"neutral", transaction:"Return transaction", explorer:"View return transaction" };
    case "expired": return { label:"Expired · Not paid", tone:"warning", transaction:"Funding transaction", explorer:"View funding transaction" };
    case "waiting": return { label:"Waiting · Not paid", tone:"warning", transaction:"Funding transaction", explorer:"View funding transaction" };
    case "cancelled": return { label:"Cancelled · Not paid", tone:"neutral", transaction:"Recorded transaction", explorer:"View recorded transaction" };
    case "done": if (kind === "transaction") return { label:"Transaction confirmed", tone:"neutral", transaction:"Transaction", explorer:"View transaction" }; if (kind === "swap") return { label:"Confirmed", tone:"success", transaction:"Transaction", explorer:"View transaction" }; break;
    case "failed": return { label:"Failed", tone:"warning", transaction:"Failed transaction", explorer:"View failed transaction" };
  }
  return { label:"Not verified", tone:"warning", transaction:"Recorded transaction", explorer:"View recorded transaction" };
}
export function formatReceiptAmount(value) {
  // Stellar amounts have up to seven decimal places. No floating point conversion.
  const match=String(value).match(/^(\d+)(?:\.(\d{1,7}))?$/);
  if(!match)return String(value);
  const int=BigInt(match[1]).toLocaleString("en-US");
  const fractional=(match[2]||"").replace(/0+$/,"");
  return fractional?int+"."+fractional:int;
}
export function shouldPollReceipt(status) {
  // Expired is not terminal until the original transfer has been returned.
  return ["waiting","unverified","expired"].includes(status);
}

export function receiptDocumentTitle(status,kind) { return kind==="transaction"?"Transaction record": ["claimed","landed"].includes(status)||(kind==="swap"&&status==="done")?"Transaction receipt":"Payment status"; }

// All accounting rows are denominated in XLM; the payment amount is separate.
// Zero is meaningful (for example, no reserve was used on an existing wallet).
export function receiptAccountingRows(receipt) {
  const entries = [
    ["Send network fee", receipt.sendNetworkFee],
    ["Setup allowance", receipt.activationDeposit],
    ["Wallet reserve used", receipt.status === "claimed" ? receipt.activationUsed : undefined],
    [receipt.status === "returned" ? "Return network fee" : "Claim network fee", ["claimed","returned"].includes(receipt.status) ? receipt.settlementNetworkFee : undefined],
    ["Refund to sender", ["claimed","returned"].includes(receipt.status) ? receipt.activationRefund : undefined],
  ];
  return entries.filter(([,value]) => typeof value === "string" && /^\d+(\.\d{1,7})?$/.test(value))
    .map(([label,value]) => [label, formatReceiptAmount(value) + " XLM"]);
}
