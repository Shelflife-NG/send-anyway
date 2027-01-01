// Preserve each wallet payment in multi-operation Stellar transactions.
// Account setup and claim markers are secondary to actual money movement.
export function walletHistoryOperations(operations, wallet) {
  const unique = [...new Map(operations.map(op => [op.id, op])).values()];
  const financial = op => (op.type === "payment" && (op.from === wallet || op.to === wallet)) ||
    (["path_payment_strict_send", "path_payment_strict_receive"].includes(op.type) && (op.from === wallet || op.to === wallet)) ||
    (op.type === "create_account" && (op.account === wallet || op.funder === wallet)) ||
    (op.type === "create_claimable_balance" && (op.source_account === wallet || op.claimants?.some(c => c.destination === wallet)));
  const hashes = new Set(unique.filter(financial).map(op => op.transaction_hash).filter(Boolean));
  return unique.filter(op => op.type !== "claim_claimable_balance" || !hashes.has(op.transaction_hash));
}

export function mergeHistory(previous, incoming) {
  return [...new Map([...previous, ...incoming].map(row => [row.id, row])).values()];
}
