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
    "Keep this link private. The recipient must also verify their email before claiming.",
    "If you already claimed it, ignore this email.",
  );
  return lines.join("\n");
}

// "Anyway <no-reply@anyway.treshtech.dev>" -> { name, email } for SendPulse,
// which wants sender as an object, not a formatted string.
export function parseSender(from) {
  const raw = String(from || "").trim();
  const match = raw.match(/^(.*?)\s*<([^<>]+)>$/);
  if (match) return { name: match[1].trim() || undefined, email: match[2].trim() };
  return { email: raw };
}

// A resend is a new email with a new claim link, so it needs a new
// idempotency key. Reusing claim-<id> made Resend return the first
// email's id without sending anything again.
export function claimEmailKeys(sendId, attempt = "") {
  const suffix = String(attempt || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64);
  const tail = suffix ? `-${suffix}` : "";
  return { claim: `claim-${sendId}${tail}`, reminder: `reminder-${sendId}${tail}` };
}

export function plainEmailError(message, action = "Copy the claim link and send it yourself.") {
  const text = String(message || "");
  if (/invalid.*(email|recipient|to)|recipient.*invalid/i.test(text)) return `That receiver email looks invalid. Fix the email. ${action}`;
  return `We could not send the email. ${action}`;
}

// SendPulse SMTP API wants the HTML base64-encoded and sender/recipients
// as objects. Kept here so the exact payload is unit-tested.
export function sendPulsePayload(mail, from) {
  const sender = parseSender(from);
  return {
    email: {
      html: Buffer.from(String(mail.html || ""), "utf8").toString("base64"),
      text: String(mail.text || ""),
      subject: String(mail.subject || ""),
      from: { name: sender.name || "Anyway", email: sender.email },
      to: [{ email: mail.to }],
    },
  };
}

// One code, written once in the HTML and once in the plain text, digits
// together with no spaces between them. Copying the big code must paste
// exactly six digits, and Gmail/Apple extraction needs one clear code near
// the top, not the same code repeated in the heading and spaced out below.
export function codeEmail(code, kind, base) {
  const label = kind === "sign-in" ? "sign-in" : "claim";
  const safeCode = escapeHtml(code);
  const note = kind === "sign-in"
    ? "This code only confirms your email. It cannot move money. "
    : "";
  return {
    subject: `${code} is your Anyway ${label} verification code`,
    text: [
      `Your Anyway ${label} verification code is ${code}.`,
      "",
      `It expires in 10 minutes. ${note}If you did not ask for this, ignore this email and do not share the code with anyone.`,
    ].join("\n"),
    html: `<!doctype html><html><body style="margin:0;background:#fdda24;font-family:Arial,sans-serif;color:#171400">
  <div style="max-width:560px;margin:0 auto;padding:36px 20px">
    <div style="background:#fff;border-radius:24px;padding:36px">
      <p style="margin:0 0 22px"><img src="${escapeHtml(base)}/anyway-logo.png?v=bceef7cc" width="54" height="54" alt="Anyway" style="display:block;border-radius:13px" /></p>
      <p style="margin:0 0 14px;font-size:13px;font-weight:700;letter-spacing:.06em;text-transform:uppercase">Anyway verification code</p>
      <h1 style="margin:0 0 14px;font-size:34px;line-height:1.05">Your ${label} code</h1>
      <p style="color:#454745;line-height:1.6;margin:0">Enter this verification code on Anyway:</p>
      <p style="margin:24px 0;background:#fdda24;border-radius:16px;padding:18px;text-align:center;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:34px;font-weight:800;letter-spacing:0;user-select:all;-webkit-user-select:all;direction:ltr;unicode-bidi:isolate">${safeCode}</p>
      <p style="color:#454745;line-height:1.6">It expires in 10 minutes. ${note}If you did not ask for this, ignore this email and do not share the code with anyone.</p>
    </div>
  </div></body></html>`,
  };
}
