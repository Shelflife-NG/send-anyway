import { NextResponse } from "next/server";

function domainOf(from: string) {
  return from.includes("@") ? from.split("@").pop()?.replace(/[>\s]/g, "") || null : null;
}

export async function GET() {
  const hasResendKey = Boolean(process.env.RESEND_API_KEY);
  const from = process.env.EMAIL_FROM || "";
  const hasEmailFrom = Boolean(from);
  const resendReady = hasResendKey && hasEmailFrom;
  const hasMailjetKey = Boolean(process.env.MAILJET_API_KEY && process.env.MAILJET_SECRET_KEY);
  const mailjetFrom = process.env.MAILJET_EMAIL_FROM || "";
  const hasMailjetFrom = Boolean(mailjetFrom);
  const mailjetReady = hasMailjetKey && hasMailjetFrom;
  return NextResponse.json({
    configured: resendReady || mailjetReady,
    hasResendKey,
    hasEmailFrom,
    fromDomain: domainOf(from),
    mailjet: {
      configured: mailjetReady,
      hasMailjetKeys: hasMailjetKey,
      hasMailjetEmailFrom: hasMailjetFrom,
      fromDomain: domainOf(mailjetFrom),
    },
    needed: [
      ...(!resendReady
        ? [
            !hasResendKey && "RESEND_API_KEY in Vercel Production env",
            !hasEmailFrom && "EMAIL_FROM in Vercel Production env, on a Resend-verified domain",
          ]
        : []),
      ...(!mailjetReady
        ? [
            !hasMailjetKey && "MAILJET_API_KEY and MAILJET_SECRET_KEY in Vercel Production env for the email fallback",
            !hasMailjetFrom && "MAILJET_EMAIL_FROM in Vercel Production env, on a Mailjet-authenticated domain",
          ]
        : []),
      ...(resendReady && mailjetReady ? [] : ["Redeploy after adding env values"]),
    ].filter(Boolean),
  });
}
