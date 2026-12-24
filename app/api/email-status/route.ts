import { NextResponse } from "next/server";

function domainOf(from: string) {
  return from.includes("@") ? from.split("@").pop()?.replace(/[>\s]/g, "") || null : null;
}

export async function GET() {
  const hasResendKey = Boolean(process.env.RESEND_API_KEY);
  const from = process.env.EMAIL_FROM || "";
  const hasEmailFrom = Boolean(from);
  const resendReady = hasResendKey && hasEmailFrom;
  const hasBrevoKey = Boolean(process.env.BREVO_API_KEY);
  const brevoFrom = process.env.BREVO_EMAIL_FROM || "";
  const hasBrevoFrom = Boolean(brevoFrom);
  const brevoReady = hasBrevoKey && hasBrevoFrom;
  return NextResponse.json({
    configured: resendReady || brevoReady,
    hasResendKey,
    hasEmailFrom,
    fromDomain: domainOf(from),
    brevo: {
      configured: brevoReady,
      hasBrevoKey,
      hasBrevoEmailFrom: hasBrevoFrom,
      fromDomain: domainOf(brevoFrom),
    },
    needed: [
      ...(!resendReady
        ? [
            !hasResendKey && "RESEND_API_KEY in Vercel Production env",
            !hasEmailFrom && "EMAIL_FROM in Vercel Production env, on a Resend-verified domain",
          ]
        : []),
      ...(!brevoReady
        ? [
            !hasBrevoKey && "BREVO_API_KEY in Vercel Production env for the email fallback",
            !hasBrevoFrom && "BREVO_EMAIL_FROM in Vercel Production env, on a Brevo-authenticated domain",
          ]
        : []),
      ...(resendReady && brevoReady ? [] : ["Redeploy after adding env values"]),
    ].filter(Boolean),
  });
}
