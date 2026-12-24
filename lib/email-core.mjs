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
