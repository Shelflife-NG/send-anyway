// A pending transfer is not payment. Keep policy shared by API and UI.
export function senderActionError(send, action, now = Date.now()) {
  if (send.status !== "waiting") return "This transfer is no longer waiting.";
  const expiry = Date.parse(send.expiresAt);
  if (!Number.isFinite(expiry)) return "Transfer expiry could not be verified. Contact support.";
  if (action === "edit-email") return "The recipient cannot be changed after sending.";
  if (action === "cancel") return "A waiting payment cannot be cancelled. Unclaimed funds can be returned after expiry.";
  if (action === "resend") {
    if (!String(send.contact).includes("@")) return "Only email transfers have claim links.";
    if (now >= expiry) return "The claim window has expired.";
    if (send.otpVerifiedAt && Date.parse(send.otpExpiresAt) > now) return "The recipient is verifying this payment. Try again after ten minutes.";
  }
  return "";
}
export function requiresEmailGrant(send) { return String(send.contact).includes("@"); }
// Client-generated escrow secrets cannot provide enforceable sender-independent
// custody. Do not enable live email sends with an environment variable.
export function liveEmailBlocked(network, contact) {
  return network === "mainnet" && String(contact).includes("@");
}
