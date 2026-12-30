// Only a confirmed, wallet-scoped record can open a send confirmation.
export function sendCompletion(recorded, wallet, network) {
  const send = recorded?.send;
  if (!send || recorded?.notSubmitted || !send.id || send.sender !== wallet || send.network !== network) return null;
  if (!["landed", "waiting", "claimed", "returned", "cancelled", "expired"].includes(send.status)) return null;
  const link = recorded.claimLink;
  const claimLink = send.status === "waiting" && send.route === "claimable" &&
    typeof link === "string" && link.startsWith("/claim/" + send.id + "#") ? link : undefined;
  return { id: send.id, wallet, network, kind: "send", status: send.status,
    amount: String(send.amount), asset: String(send.asset).replace(/ \(.*\)$/, ""),
    claimLink, email: claimLink ? send.contact : undefined, emailStatus: send.emailStatus };
}
export function completionPath(id, network) {
  return "/wallet/complete/" + encodeURIComponent(id) + (network === "mainnet" ? "?n=mainnet" : "");
}
export function completionPresentation(status, kind) {
  switch (status) {
    case "landed": return { title: "Payment sent", tone: "success", detail: "The money has reached the recipient's wallet." };
    case "claimed": return { title: "Payment claimed", tone: "success", detail: "The recipient has received the money." };
    case "waiting": return { title: "Waiting for recipient", tone: "waiting", detail: "Funds are reserved until the recipient claims them. They have not been paid yet." };
    case "returned": return { title: "Payment returned", tone: "neutral", detail: "The funds were returned to the sender." };
    case "cancelled": return { title: "Payment cancelled", tone: "neutral", detail: "The recipient has not been paid." };
    case "expired": return { title: "Claim window expired", tone: "neutral", detail: "The recipient has not been paid." };
    case "done": if (kind === "swap") return { title: "Swap complete", tone: "success", detail: "Your swap was confirmed on Stellar." }; break;
    case "failed": return { title: "Transaction failed", tone: "neutral", detail: "The transaction did not complete." };
  }
  return { title: "Checking transaction", tone: "waiting", detail: "The payment status is not verified. Check Activity before sending again." };
}
