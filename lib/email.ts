import type { Send } from "./stellar";
import { baseUrl } from "./site-url";
// @ts-ignore
import { isEmail, escapeHtml, reminderTime, claimEmailText, claimEmailKeys, sendPulsePayload, plainEmailError } from "./email-core.mjs";

// Resend is the main sender. SendPulse is the fallback for Anyway product
// email only, used when Resend hits its daily/monthly limit or is down.
// Developer creds never carry SendPulse, so a developer's own Resend stays
// theirs alone. (Brevo closed the account for sending on 24 Dec 2026 and
// Mailjet was dropped the same day for SendPulse's bigger free allowance:
// 12,000 emails/month, 50/hour.)
export type EmailCreds = {
  resendKey?: string;
  emailFrom?: string;
  sendpulseApiKey?: string;
  sendpulseClientId?: string;
  sendpulseClientSecret?: string;
  sendpulseFrom?: string;
};

export function productEmailCreds(): EmailCreds | null {
  const creds: EmailCreds = {
    resendKey: process.env.RESEND_API_KEY || undefined,
    emailFrom: process.env.EMAIL_FROM || undefined,
    sendpulseApiKey: process.env.SENDPULSE_API_KEY || undefined,
    sendpulseClientId: process.env.SENDPULSE_CLIENT_ID || undefined,
    sendpulseClientSecret: process.env.SENDPULSE_CLIENT_SECRET || undefined,
    sendpulseFrom: process.env.SENDPULSE_EMAIL_FROM || undefined,
  };
  return emailConfigured(creds) ? creds : null;
}

function hasSendPulseAuth(c?: EmailCreds | null) {
  return Boolean(c && (c.sendpulseApiKey || (c.sendpulseClientId && c.sendpulseClientSecret)));
}

export function emailConfigured(creds?: EmailCreds | null) {
  const c = creds === undefined ? productEmailCreds() : creds;
  return Boolean(c && ((c.resendKey && c.emailFrom) || (hasSendPulseAuth(c) && c.sendpulseFrom)));
}

export function sendpulseConfigured(creds?: EmailCreds | null) {
  const c = creds === undefined ? productEmailCreds() : creds;
  return Boolean(hasSendPulseAuth(c) && c?.sendpulseFrom);
}

function claimHtml(send: Send, claimUrl: string, reminder: boolean) {
  const logoUrl = `${new URL(claimUrl).origin}/anyway-logo.png?v=bceef7cc`;
  const asset = String(send.asset || "").replace(/ \(.*\)$/, "");
  const note = send.note ? `<p style="color:#454745">Note: ${escapeHtml(send.note)}</p>` : "";
  return `<!doctype html><html><body style="margin:0;background:#fdda24;font-family:Arial,sans-serif;color:#171400">
  <div style="max-width:560px;margin:0 auto;padding:36px 20px">
    <div style="background:#fff;border-radius:24px;padding:36px">
      <p style="margin:0 0 22px"><img src="${escapeHtml(logoUrl)}" width="54" height="54" alt="Anyway" style="display:block;border-radius:13px" /></p>
      <p style="margin:0 0 14px;font-size:13px;font-weight:700;letter-spacing:.06em;text-transform:uppercase">${reminder ? "Anyway reminder" : "Anyway"}</p>
      <h1 style="margin:0 0 14px;font-size:34px;line-height:1.05">${reminder ? "Money is still waiting." : "Money is waiting for you."}</h1>
      <p style="font-size:20px;margin:0 0 8px"><b>${escapeHtml(send.amount)} ${escapeHtml(asset)}</b> is waiting behind a private claim link.</p>
      ${note}
      <p style="color:#454745">Claim before ${escapeHtml(new Date(send.expiresAt).toUTCString())}. After that, it returns to the sender.</p>
      <p style="margin:28px 0"><a href="${escapeHtml(claimUrl)}" style="display:inline-block;background:#171400;color:#fff;text-decoration:none;font-weight:700;border-radius:999px;padding:15px 28px">Claim money</a></p>
      <p style="color:#6a6c6a;font-size:14px;line-height:1.6">Keep this link private. Anyone with the full link can claim. If you already claimed it, ignore this email.</p>
    </div>
  </div></body></html>`;
}

type Mail = {
  to: string;
  subject: string;
  html: string;
  text: string;
  scheduledAt?: string;
  tags?: string[];
  idempotencyKey: string;
};

function mailError(message: string, flags: { emailLimit?: boolean; providerDown?: boolean; tooFar?: boolean }) {
  const err: any = new Error(message);
  Object.assign(err, flags);
  return err;
}

const LIMIT_MESSAGE = "Email limit reached for today. The claim link still works; copy it and send it to the receiver yourself, or wait for the daily reset.";

async function sendViaResend(creds: EmailCreds, mail: Mail) {
  let res: Response;
  try {
    res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${creds.resendKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": mail.idempotencyKey,
        "User-Agent": "anyway/0.1",
      },
      body: JSON.stringify({
        from: creds.emailFrom,
        to: [mail.to],
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
        ...(mail.scheduledAt ? { scheduled_at: mail.scheduledAt } : {}),
        ...(mail.tags?.length
          ? { tags: mail.tags.map((tag) => {
              const [name, ...rest] = tag.split("-");
              return { name, value: rest.join("-") || tag };
            }) }
          : {}),
      }),
      signal: AbortSignal.timeout(10000),
    });
  } catch (e: any) {
    throw mailError(`Resend could not be reached: ${e?.message || e}`, { providerDown: true });
  }
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || !data.id) {
    const limit = res.status === 429 || /quota/i.test(String(data.name || ""));
    throw mailError(limit
      ? `${LIMIT_MESSAGE} Resend said (${res.status}): ${data.message || data.name || "quota"}`
      : `Resend rejected the send (${res.status}): ${data.message || data.name || "check RESEND_API_KEY, EMAIL_FROM domain verification in Resend, and that the domain DNS records are verified"}`,
    { emailLimit: limit, providerDown: res.status >= 500 });
  }
  return data.id as string;
}

// SendPulse SMTP API: POST https://api.sendpulse.com/smtp/emails with a
// Bearer token. Either a static API key from Account settings > API > API
// keys, or OAuth client credentials (ID + Secret) exchanged for a 1-hour
// token. HTML must be base64. SendPulse cannot schedule transactional
// email, so a scheduled reminder stays Resend-only and is skipped when
// Resend is limited.
const sendpulseTokens = new Map<string, { token: string; expiresAt: number }>();

async function sendpulseToken(creds: EmailCreds) {
  if (creds.sendpulseApiKey) return creds.sendpulseApiKey;
  const cached = sendpulseTokens.get(creds.sendpulseClientId || "");
  if (cached && cached.expiresAt > Date.now() + 60000) return cached.token;
  let res: Response;
  try {
    res = await fetch("https://api.sendpulse.com/oauth/access_token", {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "anyway/0.1" },
      body: JSON.stringify({
        grant_type: "client_credentials",
        client_id: creds.sendpulseClientId,
        client_secret: creds.sendpulseClientSecret,
      }),
      signal: AbortSignal.timeout(10000),
    });
  } catch (e: any) {
    throw mailError(`SendPulse could not be reached: ${e?.message || e}`, { providerDown: true });
  }
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw mailError(
      `SendPulse rejected the API credentials (${res.status}): ${data.message || data.error || "check SENDPULSE_CLIENT_ID and SENDPULSE_CLIENT_SECRET in Vercel, or use SENDPULSE_API_KEY instead"}`,
      { providerDown: res.status >= 500 },
    );
  }
  sendpulseTokens.set(creds.sendpulseClientId || "", {
    token: data.access_token,
    expiresAt: Date.now() + (Number(data.expires_in) || 3600) * 1000,
  });
  return data.access_token as string;
}

async function sendViaSendPulse(creds: EmailCreds, mail: Mail) {
  if (mail.scheduledAt) {
    throw mailError("SendPulse cannot schedule an email for later.", { tooFar: true });
  }
  const token = await sendpulseToken(creds);
  let res: Response;
  try {
    res = await fetch("https://api.sendpulse.com/smtp/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "User-Agent": "anyway/0.1",
      },
      body: JSON.stringify(sendPulsePayload(mail, creds.sendpulseFrom)),
      signal: AbortSignal.timeout(10000),
    });
  } catch (e: any) {
    throw mailError(`SendPulse could not be reached: ${e?.message || e}`, { providerDown: true });
  }
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || data.result === false) {
    const detail = data.message || data.error || "check SENDPULSE_API_KEY (or SENDPULSE_CLIENT_ID and SENDPULSE_CLIENT_SECRET), SENDPULSE_EMAIL_FROM sender on an authenticated SendPulse domain, and that the SMTP account is activated";
    const limit = res.status === 429 || /quota|limit|hourly|too many/i.test(String(detail));
    throw mailError(limit
      ? `${LIMIT_MESSAGE} SendPulse said (${res.status}): ${detail}`
      : `SendPulse rejected the send (${res.status}): ${detail}`,
    { emailLimit: limit, providerDown: res.status >= 500 });
  }
  // Prefix so support knows which provider sent it.
  return `sendpulse:${data.id || "accepted"}`;
}

// Resend first. SendPulse only when Resend says limit reached or is down, so a
// config mistake in Resend still shows instead of being silently masked.
// A network failure is ambiguous (the email may have gone), so a fallback
// send after one can rarely duplicate; the claim link is the same either way.
type SentMail = { id: string; provider: "resend" | "sendpulse"; fallback: boolean };

async function sendMail(creds: EmailCreds, mail: Mail, preferSendPulse = false): Promise<SentMail> {
  const hasResend = Boolean(creds.resendKey && creds.emailFrom);
  const hasSendPulse = Boolean(hasSendPulseAuth(creds) && creds.sendpulseFrom);
  if (preferSendPulse && hasSendPulse) {
    try {
      return { id: await sendViaSendPulse(creds, mail), provider: "sendpulse", fallback: false };
    } catch (e: any) {
      if (!hasResend) throw e;
      try {
        const id = await sendViaResend(creds, mail);
        console.error(`[Anyway email] SendPulse failed (${e?.message || e}); sent through Resend fallback.`);
        return { id, provider: "resend", fallback: true };
      } catch (resendError: any) {
        resendError.emailLimit = Boolean(resendError.emailLimit && e?.emailLimit);
        resendError.message = `SendPulse: ${e?.message || e} Resend: ${resendError?.message || resendError}`;
        throw resendError;
      }
    }
  }
  if (!hasResend) return { id: await sendViaSendPulse(creds, mail), provider: "sendpulse", fallback: false };
  try {
    return { id: await sendViaResend(creds, mail), provider: "resend", fallback: false };
  } catch (e: any) {
    // Any Resend rejection falls back to SendPulse: limit, down, or a Resend
    // config/domain problem SendPulse does not share. An error response means
    // Resend did not accept it, so this cannot double-send from Resend.
    if (!hasSendPulse) throw e;
    try {
      const id = await sendViaSendPulse(creds, mail);
      console.error(`[Anyway email] Resend failed (${e?.message || e}); sent through SendPulse fallback.`);
      return { id, provider: "sendpulse", fallback: true };
    } catch (sendpulseError: any) {
      if (sendpulseError?.tooFar) throw e;
      sendpulseError.emailLimit = Boolean(sendpulseError.emailLimit && e?.emailLimit);
      sendpulseError.message = `Resend: ${e?.message || e} SendPulse: ${sendpulseError?.message || sendpulseError}`;
      throw sendpulseError;
    }
  }
}

export async function sendClaimEmails(send: Send, claimUrl: string, creds: EmailCreds | null = productEmailCreds(), attempt = "") {
  if (send.status !== "waiting" || !isEmail(send.contact)) {
    return { emailStatus: "not-needed" as const };
  }
  if (!creds || !emailConfigured(creds)) {
    return { emailStatus: "not-configured" as const };
  }
  const asset = String(send.asset || "").replace(/ \(.*\)$/, "");
  const keys = claimEmailKeys(send.id, attempt);
  try {
    const sent = await sendMail(creds, {
      to: send.contact,
      subject: `${send.amount} ${asset} is waiting for you on Anyway`,
      html: claimHtml(send, claimUrl, false),
      text: claimEmailText(send, claimUrl, false),
      tags: [`send_id-${send.id}`, "kind-claim"],
      idempotencyKey: keys.claim,
    });
    let reminderId: string | undefined;
    let reminderAt: string | undefined;
    const when = reminderTime(send.expiresAt);
    if (when) {
      try {
        // SendPulse cannot schedule email at all, so if Resend is limited
        // that reminder is skipped. The claim email
        // above still went; a self-scheduled reminder needs the claim link
        // stored encrypted, which is roadmap work in WHATS-LEFT.md.
        reminderId = (await sendMail(creds, {
          to: send.contact,
          subject: `Reminder: ${send.amount} ${asset} is still waiting on Anyway`,
          html: claimHtml(send, claimUrl, true),
          text: claimEmailText(send, claimUrl, true),
          scheduledAt: when,
          tags: [`send_id-${send.id}`, "kind-reminder"],
          idempotencyKey: keys.reminder,
        })).id;
        reminderAt = when;
      } catch (e: any) {
        console.error("[Anyway email] reminder not scheduled:", e?.message || e);
        reminderId = undefined;
      }
    }
    return {
      emailStatus: "sent" as const,
      emailId: sent.id,
      emailProvider: sent.provider,
      emailFallback: sent.fallback,
      emailError: undefined,
      emailSentAt: new Date().toISOString(),
      reminderId,
      reminderAt,
    };
  } catch (e: any) {
    console.error("[Anyway email]", e?.message || e);
    return { emailStatus: e?.emailLimit ? "limit" as const : "failed" as const, emailProvider: undefined, emailFallback: false, emailError: plainEmailError(e?.message) };
  }
}

export async function cancelReminder(send: Send, creds: EmailCreds | null = productEmailCreds()) {
  if (!send.reminderId || !creds) return false;
  try {
    if (!creds.resendKey) return false;
    const res = await fetch(`https://api.resend.com/emails/${encodeURIComponent(send.reminderId)}/cancel`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${creds.resendKey}`,
        "User-Agent": "anyway/0.1",
      },
      signal: AbortSignal.timeout(10000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

// Developer sends use the developer's own Resend config; wallet sends use
// Anyway's product config. Never mixed.
export async function emailCredsFor(send: any): Promise<EmailCreds | null> {
  if (send?.viaApi && send?.owner) {
    const { devSecrets } = await import("./dev-config");
    const dev = await devSecrets(send.owner).catch(() => null);
    if (dev?.resendKey && dev?.emailFrom) return { resendKey: dev.resendKey, emailFrom: dev.emailFrom };
    return null;
  }
  return productEmailCreds();
}

function codeHtml(code: string, kind: "claim" | "sign-in") {
  const base = baseUrl();
  const spaced = code.split("").join(" ");
  return `<!doctype html><html><body style="margin:0;background:#fdda24;font-family:Arial,sans-serif;color:#171400">
  <div style="max-width:560px;margin:0 auto;padding:36px 20px">
    <div style="background:#fff;border-radius:24px;padding:36px">
      <p style="margin:0 0 22px"><img src="${base}/anyway-logo.png?v=bceef7cc" width="54" height="54" alt="Anyway" style="display:block;border-radius:13px" /></p>
      <p style="margin:0 0 14px;font-size:13px;font-weight:700;letter-spacing:.06em;text-transform:uppercase">Anyway ${kind} code</p>
      <h1 style="margin:0 0 14px;font-size:34px;line-height:1.05">Your code is ${escapeHtml(code)}.</h1>
      <p style="margin:24px 0;background:#fdda24;border-radius:16px;padding:18px;text-align:center;font-size:34px;font-weight:800;letter-spacing:.18em">${escapeHtml(spaced)}</p>
      <p style="color:#454745;line-height:1.6">It expires in 10 minutes. ${kind === "sign-in" ? "This code only confirms your email. It cannot move money. " : ""}If you did not ask for this, ignore this email and do not share the code with anyone.</p>
    </div>
  </div></body></html>`;
}

async function sendCodeEmail(creds: EmailCreds, mail: Mail) {
  try {
    // Codes are time-sensitive. SendPulse first when it is set up, because a
    // Resend limit or suppression must not leave a receiver waiting; Resend
    // is still the fallback if SendPulse rejects the code.
    return await sendMail(creds, mail, true);
  } catch (e: any) {
    console.error(`[Anyway email] code send failed both providers: ${e?.message || e}`);
    if (e?.emailLimit) throw new Error("Email limit reached today on both senders. Wait for the daily reset, then ask for a new code.");
    throw new Error(plainEmailError(e?.message, "Then ask for a new code."));
  }
}

export async function sendOtpEmail(send: Send, code: string, creds: EmailCreds) {
  return sendCodeEmail(creds, {
    to: send.contact,
    subject: `${code} is your Anyway claim code`,
    html: codeHtml(code, "claim"),
    text: `Your claim code is ${code}. It expires in 10 minutes. If you did not ask for this, ignore this email and do not share the code.`,
    tags: [`send_id-${send.id}`, "kind-otp"],
    idempotencyKey: `otp-${send.id}-${code}`,
  });
}

export async function sendSigninCodeEmail(email: string, code: string) {
  const creds = productEmailCreds();
  if (!creds) throw new Error("Email sign-in is not switched on yet. Email sending still needs setting up, so codes cannot send.");
  return sendCodeEmail(creds, {
    to: email,
    subject: `${code} is your Anyway sign-in code`,
    html: codeHtml(code, "sign-in"),
    text: `Your Anyway sign-in code is ${code}. It expires in 10 minutes. This code only confirms your email. It cannot move money. If you did not ask for this, ignore this email and do not share the code.`,
    tags: ["kind-signin"],
    idempotencyKey: `signin-${email}-${code}`,
  });
}
