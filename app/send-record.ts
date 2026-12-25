// Recording a send is what emails the receiver. The Stellar transaction
// can land a moment before Horizon serves it back, so one failed record
// attempt must not silently drop the email while the screen says "sent".
export async function recordSendWithRetry(payload: unknown) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const res = await fetch("/api/sends", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.send) return data;
      if (![400,409,429].includes(res.status) && res.status < 500) return null;
    } catch {}
    if (attempt < 4) await new Promise((resolve) => setTimeout(resolve, 1200 * (attempt + 1)));
  }
  return null;
}

export function plainSendError(error: any, asset: string) {
  const codes = JSON.stringify(error?.response?.data?.extras?.result_codes || "");
  const message = String(error?.message || "");
  if (/op_underfunded|insufficient/i.test(codes + message)) return `Not enough ${asset} in this wallet for that amount. Nothing was sent.`;
  if (/op_no_trust/i.test(codes)) return "This wallet cannot hold dollars yet. Tap Make ready to receive dollars first. Nothing was sent.";
  if (/tx_too_late/i.test(codes)) return "The approval took too long and expired. Nothing was sent. Review the transfer again and approve promptly.";
  if (/tx_bad_seq/i.test(codes)) return "This wallet just made another transaction. Nothing was sent. Review the transfer again.";
  if (/op_low_reserve/i.test(codes)) return "Not enough XLM in this wallet to hold the waiting money. Add a little XLM, then try again. Nothing was sent.";
  if (/reject|declin|cancel/i.test(message)) return "Approval was cancelled. Nothing was sent.";
  return message || "Send failed. Nothing was sent.";
}
