import { createHash } from "node:crypto";
import type { Send } from "./stellar";
import { baseUrl } from "./site-url";
// @ts-ignore
import { isEmail, escapeHtml, reminderTime, claimEmailText, parseSender, brevoCanSchedule, claimEmailKeys, plainEmailError } from "./email-core.mjs";

// Resend is the main sender. Brevo is the fallback for Anyway product email
// only, used when Resend hits its daily/monthly limit or is down. Developer
// creds never carry Brevo, so a developer's own Resend stays theirs alone.
export type EmailCreds = {
  resendKey?: string;
  emailFrom?: string;
  brevoKey?: string;
  brevoFrom?: string;
};

export function productEmailCreds(): EmailCreds | null {
  const creds: EmailCreds = {
    resendKey: process.env.RESEND_API_KEY || undefined,
    emailFrom: process.env.EMAIL_FROM || undefined,
    brevoKey: process.env.BREVO_API_KEY || undefined,
    brevoFrom: process.env.BREVO_EMAIL_FROM || undefined,
  };
  return emailConfigured(creds) ? creds : null;
}

export function emailConfigured(creds?: EmailCreds | null) {
  const c = creds === undefined ? productEmailCreds() : creds;
  return Boolean(c && ((c.resendKey && c.emailFrom) || (c.brevoKey && c.brevoFrom)));
}

export function brevoConfigured(creds?: EmailCreds | null) {
  const c = creds === undefined ? productEmailCreds() : creds;
  return Boolean(c?.brevoKey && c?.brevoFrom);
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

// Brevo idempotency keys must be UUIDs and only dedupe for 30 minutes.
// Derive one from our stable key so a retry of the same send reuses it.
function brevoIdempotencyKey(key: string) {
  const hex = createHash("sha256").update(key).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

async function sendViaBrevo(creds: EmailCreds, mail: Mail) {
  if (mail.scheduledAt && !brevoCanSchedule(mail.scheduledAt)) {
    throw mailError("Brevo cannot schedule an email more than 72 hours ahead.", { tooFar: true });
  }
  let res: Response;
  try {
    res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": creds.brevoKey as string,
        "Content-Type": "application/json",
        "User-Agent": "anyway/0.1",
      },
      body: JSON.stringify({
        sender: parseSender(creds.brevoFrom),
        to: [{ email: mail.to }],
        subject: mail.subject,
        htmlContent: mail.html,
        textContent: mail.text,
        ...(mail.scheduledAt ? { scheduledAt: mail.scheduledAt } : {}),
        ...(mail.tags?.length ? { tags: mail.tags } : {}),
        headers: { IdempotencyKey: brevoIdempotencyKey(mail.idempotencyKey) },
      }),
      signal: AbortSignal.timeout(10000),
    });
  } catch (e: any) {
    throw mailError(`Brevo could not be reached: ${e?.message || e}`, { providerDown: true });
  }
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || !data.messageId) {
    const limit = res.status === 429 || /quota|limit/i.test(String(data.code || data.message || ""));
    throw mailError(limit
      ? `${LIMIT_MESSAGE} Brevo said (${res.status} ${data.code || ""}): ${data.message || "limit"}`
      : `Brevo rejected the send (${res.status}): ${data.message || data.code || "check BREVO_API_KEY, BREVO_EMAIL_FROM domain authentication in Brevo, and that the account is approved for sending"}`,
    { emailLimit: limit, providerDown: res.status >= 500 });
  }
  // Prefix so reminder cancel and support know which provider sent it.
  return `brevo:${data.messageId}`;
}

// Resend first. Brevo only when Resend says limit reached or is down, so a
// config mistake in Resend still shows instead of being silently masked.
// A network failure is ambiguous (the email may have gone), so a fallback
// send after one can rarely duplicate; the claim link is the same either way.
type SentMail = { id: string; provider: "resend" | "brevo"; fallback: boolean };

async function sendMail(creds: EmailCreds, mail: Mail, preferBrevo = false): Promise<SentMail> {
  const hasResend = Boolean(creds.resendKey && creds.emailFrom);
  const hasBrevo = Boolean(creds.brevoKey && creds.brevoFrom);
  if (preferBrevo && hasBrevo) {
    try {
      return { id: await sendViaBrevo(creds, mail), provider: "brevo", fallback: false };
    } catch (e: any) {
      if (!hasResend) throw e;
      try {
        const id = await sendViaResend(creds, mail);
        console.error(`[Anyway email] Brevo failed (${e?.message || e}); sent through Resend fallback.`);
        return { id, provider: "resend", fallback: true };
      } catch (resendError: any) {
        resendError.emailLimit = Boolean(resendError.emailLimit && e?.emailLimit);
        resendError.message = `Brevo: ${e?.message || e} Resend: ${resendError?.message || resendError}`;
        throw resendError;
      }
    }
  }
  if (!hasResend) return { id: await sendViaBrevo(creds, mail), provider: "brevo", fallback: false };
  try {
    return { id: await sendViaResend(creds, mail), provider: "resend", fallback: false };
  } catch (e: any) {
    // Any Resend rejection falls back to Brevo: limit, down, or a Resend
    // config/domain problem Brevo does not share. An error response means
    // Resend did not accept it, so this cannot double-send from Resend.
    if (!hasBrevo) throw e;
    try {
      const id = await sendViaBrevo(creds, mail);
      console.error(`[Anyway email] Resend failed (${e?.message || e}); sent through Brevo fallback.`);
      return { id, provider: "brevo", fallback: true };
    } catch (brevoError: any) {
      if (brevoError?.tooFar) throw e;
      brevoError.emailLimit = Boolean(brevoError.emailLimit && e?.emailLimit);
      brevoError.message = `Resend: ${e?.message || e} Brevo: ${brevoError?.message || brevoError}`;
      throw brevoError;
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
        // If Resend is limited and the reminder is over 72 hours out, Brevo
        // cannot schedule it, so that reminder is skipped. The claim email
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
    if (send.reminderId.startsWith("brevo:")) {
      if (!creds.brevoKey) return false;
      const messageId = send.reminderId.slice("brevo:".length);
      const res = await fetch(`https://api.brevo.com/v3/smtp/email/${encodeURIComponent(messageId)}`, {
        method: "DELETE",
        headers: { "api-key": creds.brevoKey, "User-Agent": "anyway/0.1" },
        signal: AbortSignal.timeout(10000),
      });
      return res.ok;
    }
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
    // Codes are time-sensitive. Brevo first when it is set up, because a
    // Resend limit or suppression must not leave a receiver waiting; Resend
    // is still the fallback if Brevo rejects the code.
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
