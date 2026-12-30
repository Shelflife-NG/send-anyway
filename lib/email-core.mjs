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
  if (send.network === "testnet") lines.push("Testnet payment: no real monetary value.");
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

// Shared transaction email layout. Use the verified public logo, even for a
// protected preview URL. Keep the actual claim link on its original host.
const EMAIL_BRAND="#ebd272";
const EMAIL_LOGO="https://anyway.treshtech.dev/anyway-app-icon.png?v=efdf0c15";
export function brandedEmail(title,content){
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"></head>
<body style="margin:0;padding:0;background-color:#f4f4ef;color:#171400;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#f4f4ef" style="width:100%;background-color:#f4f4ef"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:560px;width:100%">
<tr><td bgcolor="${EMAIL_BRAND}" style="padding:5px 0;font-size:0;line-height:0;border-radius:12px 12px 0 0">&nbsp;</td></tr>
<tr><td bgcolor="#ffffff" style="padding:28px 24px 32px;background-color:#ffffff;border-radius:0 0 12px 12px">
<table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td style="padding-right:10px"><img src="${EMAIL_LOGO}" width="40" height="40" alt="" style="display:block;width:40px;height:40px;border-radius:10px;border:0"></td><td style="font-size:23px;font-weight:800;line-height:1;color:#171400">Anyway</td></tr></table>
<h1 style="margin:30px 0 12px;font-size:28px;line-height:1.18;font-weight:750;color:#171400">${escapeHtml(title)}</h1>
${content}
</td></tr>
<tr><td align="center" style="padding:20px 12px;font-size:12px;line-height:1.6;color:#6a6c6a">Sent by Anyway · <a href="https://anyway.treshtech.dev" style="color:#454745;text-decoration:underline">anyway.treshtech.dev</a></td></tr>
</table></td></tr></table></body></html>`;
}

export function claimEmailHtml(send,claimUrl,reminder=false){
  const asset=String(send.asset||"").replace(/ \(.*\)$/,"");
  const note=send.note?`<p style="margin:16px 0;font-size:15px;line-height:1.6;color:#454745">Note: ${escapeHtml(send.note)}</p>`:"";
  const testNotice=send.network==="testnet"?'<p style="margin:0 0 16px;font-size:13px;color:#454745">Testnet payment · no real monetary value</p>':"";
  return brandedEmail(reminder?"Money is still waiting":"Money is waiting for you",`
    ${testNotice}
    <p style="margin:20px 0 8px;font-size:32px;font-weight:800;line-height:1.2;color:#171400">${escapeHtml(send.amount)} ${escapeHtml(asset)}</p>
    <p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:#454745">A payment is waiting for you to claim.</p>
    ${note}
    <p style="margin:16px 0;font-size:14px;line-height:1.6;color:#454745">Claim before ${escapeHtml(new Date(send.expiresAt).toUTCString())}. After that, the sender can reclaim it.</p>
    <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:24px 0"><tr><td bgcolor="${EMAIL_BRAND}" style="border-radius:8px"><a href="${escapeHtml(claimUrl)}" style="display:inline-block;padding:15px 26px;font-size:16px;line-height:1.25;font-weight:700;color:#171400;text-decoration:none;border-radius:8px">Claim money</a></td></tr></table>
    <p style="margin:0;font-size:13px;line-height:1.65;color:#454745">Keep this link private. Verify your email before claiming. If you already claimed it, ignore this email.</p>`);
}

// Both independent authority and app use this body. Each part contains the
// exact six digits once; the authority does not expose them in the subject.
export function codeEmail(code,kind,_base){
  const label=kind==="sign-in"?"sign-in":"claim";
  const safeCode=escapeHtml(code);
  const note=kind==="sign-in"?"This code only confirms your email. It cannot move money. ":"";
  const warning="If you did not ask for this, ignore this email and do not share the code with anyone.";
  return {
    subject:`${code} is your Anyway ${label} verification code`,
    text:[`Your Anyway ${label} verification code is ${code}.`,"",`It expires in 10 minutes. ${note}${warning}`].join("\n"),
    html:brandedEmail(`Your ${label} code`,`
      <p style="margin:0;font-size:16px;line-height:1.6;color:#454745">Enter this verification code on Anyway:</p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:24px 0"><tr><td align="center" bgcolor="${EMAIL_BRAND}" style="padding:20px 12px;border-radius:12px;color:#171400;font-family:Consolas,Menlo,monospace;font-size:34px;font-weight:800;letter-spacing:0;user-select:all;-webkit-user-select:all;direction:ltr;unicode-bidi:isolate">${safeCode}</td></tr></table>
      <p style="margin:0 0 12px;font-size:15px;line-height:1.6;color:#454745">Your code expires in 10 minutes. ${note}</p>
      <p style="margin:0;font-size:13px;line-height:1.65;color:#454745">${warning}</p>`),
  };
}
