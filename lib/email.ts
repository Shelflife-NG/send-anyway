import type { Send } from "./stellar";
// @ts-ignore
import { isEmail, escapeHtml, reminderTime, claimEmailText } from "./email-core.mjs";

export type EmailCreds = { resendKey: string; emailFrom: string };

export function productEmailCreds(): EmailCreds | null {
  return process.env.RESEND_API_KEY && process.env.EMAIL_FROM
    ? { resendKey: process.env.RESEND_API_KEY, emailFrom: process.env.EMAIL_FROM }
    : null;
}

export function emailConfigured(creds?: EmailCreds | null) {
  return Boolean(creds ? creds.resendKey && creds.emailFrom : productEmailCreds());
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

async function resend(creds: EmailCreds, path: string, body: any, idempotencyKey: string) {
  const res = await fetch(`https://api.resend.com${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${creds.resendKey}`,
      "Content-Type": "application/json",
      "Idempotency-Key": idempotencyKey,
      "User-Agent": "anyway/0.1",
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10000),
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || !data.id) {
    const err: any = new Error(res.status === 429
      ? "Email limit reached for today. The claim link still works; copy it and send it to the receiver yourself, or wait for the daily reset."
      : `Resend rejected the send (${res.status}): ${data.message || data.name || "check RESEND_API_KEY, EMAIL_FROM domain verification in Resend, and that the domain DNS records are verified"}`);
    err.emailLimit = res.status === 429 || /quota/i.test(String(data.name || ""));
    throw err;
  }
  return data.id as string;
}

export async function sendClaimEmails(send: Send, claimUrl: string, creds: EmailCreds | null = productEmailCreds()) {
  if (send.status !== "waiting" || !isEmail(send.contact)) {
    return { emailStatus: "not-needed" as const };
  }
  if (!creds || !emailConfigured(creds)) {
    return { emailStatus: "not-configured" as const };
  }
  const asset = String(send.asset || "").replace(/ \(.*\)$/, "");
  const base = {
    from: creds.emailFrom,
    to: [send.contact],
    tags: [{ name: "send_id", value: send.id }, { name: "kind", value: "claim" }],
  };
  try {
    const emailId = await resend(creds, "/emails", {
      ...base,
      subject: `${send.amount} ${asset} is waiting for you on Anyway`,
      html: claimHtml(send, claimUrl, false),
      text: claimEmailText(send, claimUrl, false),
    }, `claim-${send.id}`);
    let reminderId: string | undefined;
    let reminderAt: string | undefined;
    const when = reminderTime(send.expiresAt);
    if (when) {
      try {
        reminderId = await resend(creds, "/emails", {
          ...base,
          subject: `Reminder: ${send.amount} ${asset} is still waiting on Anyway`,
          html: claimHtml(send, claimUrl, true),
          text: claimEmailText(send, claimUrl, true),
          scheduled_at: when,
          tags: [{ name: "send_id", value: send.id }, { name: "kind", value: "reminder" }],
        }, `reminder-${send.id}`);
        reminderAt = when;
      } catch {
        reminderId = undefined;
      }
    }
    return {
      emailStatus: "sent" as const,
      emailId,
      emailSentAt: new Date().toISOString(),
      reminderId,
      reminderAt,
    };
  } catch (e: any) {
    console.error("[Anyway email]", e?.message || e);
    return { emailStatus: e?.emailLimit ? "limit" as const : "failed" as const, emailError: String(e?.message || "Email failed") };
  }
}

export async function cancelReminder(send: Send, creds: EmailCreds | null = productEmailCreds()) {
  if (!send.reminderId || !creds?.resendKey) return false;
  try {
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
  const base = (process.env.NEXT_PUBLIC_BASE_URL || "https://sendanyway.treshtech.dev").replace(/\/$/, "");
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

export async function sendOtpEmail(send: Send, code: string, creds: EmailCreds) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${creds.resendKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: creds.emailFrom,
      to: [send.contact],
      subject: `${code} is your Anyway claim code`,
      html: codeHtml(code, "claim"),
      text: `Your claim code is ${code}. It expires in 10 minutes. If you did not ask for this, ignore this email and do not share the code.`,
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    const data: any = await res.json().catch(() => ({}));
    throw new Error(res.status === 429 ? "Email limit reached for today. Wait for the daily reset, then ask for a new code." : `Resend rejected the code email (${res.status}): ${data.message || "check the API key and that the EMAIL_FROM domain is verified in Resend"}`);
  }
}

export async function sendSigninCodeEmail(email: string, code: string) {
  const creds = productEmailCreds();
  if (!creds) throw new Error("Email sign-in is not switched on yet. The Resend domain still needs verifying, so codes cannot send.");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${creds.resendKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: creds.emailFrom,
      to: [email],
      subject: `${code} is your Anyway sign-in code`,
      html: codeHtml(code, "sign-in"),
      text: `Your Anyway sign-in code is ${code}. It expires in 10 minutes. This code only confirms your email. It cannot move money. If you did not ask for this, ignore this email and do not share the code.`,
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    const data: any = await res.json().catch(() => ({}));
    throw new Error(res.status === 429 ? "Email limit reached for today. Wait for the daily reset, then ask for a new code." : `Resend rejected the sign-in code email (${res.status}): ${data.message || "check the API key and that the EMAIL_FROM domain is verified in Resend"}`);
  }
}
