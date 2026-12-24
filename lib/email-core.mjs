export function isEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || "").trim());
}

export function escapeHtml(value) {
  return String(value || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function reminderTime(expiresAt, now = Date.now()) {
  const expiry = new Date(expiresAt).getTime();
  if (!Number.isFinite(expiry)) return null;
  const dayBefore = expiry - 24 * 60 * 60 * 1000;
  if (dayBefore > now + 5 * 60 * 1000) return new Date(dayBefore).toISOString();
  const hourBefore = expiry - 60 * 60 * 1000;
  if (hourBefore > now + 5 * 60 * 1000) return new Date(hourBefore).toISOString();
  return null;
}

export function claimEmailText(send, claimUrl, reminder = false) {
  const asset = String(send.asset || "").replace(/ \(.*\)$/, "");
  const lines = [
    "Anyway",
    "",
    reminder ? "Reminder: money is still waiting for you." : "Money is waiting for you.",
    "",
    `${send.amount} ${asset} is waiting behind a private claim link.`,
  ];
  if (send.note) lines.push(`Note: ${send.note}`);
  lines.push(
    `Claim before: ${new Date(send.expiresAt).toUTCString()}`,
    "",
    `Claim here: ${claimUrl}`,
    "",
    "Keep this link private. Anyone with the full link can claim.",
    "If you already claimed it, ignore this email.",
  );
  return lines.join("\n");
}

// "Anyway <no-reply@sendanyway.treshtech.dev>" -> { name, email } for Brevo,
// which wants sender as an object, not a formatted string.
export function parseSender(from) {
  const raw = String(from || "").trim();
  const match = raw.match(/^(.*?)\s*<([^<>]+)>$/);
  if (match) return { name: match[1].trim() || undefined, email: match[2].trim() };
  return { email: raw };
}

// Brevo only schedules up to 72 hours ahead. A reminder further out than
// that cannot go through Brevo; Resend has no such limit in our use.
export function brevoCanSchedule(when, now = Date.now()) {
  const at = new Date(when).getTime();
  return Number.isFinite(at) && at - now <= 72 * 60 * 60 * 1000;
}

// A resend is a new email with a new claim link, so it needs a new
// idempotency key. Reusing claim-<id> made Resend/Brevo return the first
// email's id without sending anything again.
export function claimEmailKeys(sendId, attempt = "") {
  const suffix = String(attempt || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64);
  const tail = suffix ? `-${suffix}` : "";
  return { claim: `claim-${sendId}${tail}`, reminder: `reminder-${sendId}${tail}` };
}

export function plainEmailError(message, action = "Copy the claim link and send it yourself.") {
  const text = String(message || "");
  if (/unrecognised ip|unrecognized ip|authorised_ips|authorized ip|ip not authorized/i.test(text)) return `Brevo fallback is blocked by its Authorized IPs setting. In Brevo, Settings > Security > Authorized IPs, deactivate blocking for API keys (Vercel IPs change), then try again. ${action}`;
  // Only say "both senders" when both provider errors in the combined
  // message are limit errors. One limit plus a different backup failure
  // must not read as both limits; that hid the real Brevo IP block.
  if (/not.*activated|not.*approved|account.*review|permission denied/i.test(text)) return `Brevo account is not activated for sending yet. In Brevo, finish account activation or email contact@brevo.com to request SMTP activation. ${action}`;
  if (/domain|dkim|dmarc|spf|sender/i.test(text)) return `The email sender domain is not verified. ${action}`;
  if (/invalid.*(email|recipient|to)|recipient.*invalid/i.test(text)) return `That receiver email looks invalid. Fix the email. ${action}`;
  const brevoPart = (text.match(/brevo:([\s\S]*?)(?=resend:|$)/i) || [])[1] || "";
  const resendPart = (text.match(/resend:([\s\S]*?)(?=brevo:|$)/i) || [])[1] || "";
  if (/limit|quota/i.test(brevoPart) && /limit|quota/i.test(resendPart)) return `Email limit reached today on both senders. ${action}`;
  if (/limit|quota/i.test(text)) return `Email limit reached today on one sender, and the backup sender did not go through. Try again. ${action}`;
  return `Email did not go through. ${action}`;
}
