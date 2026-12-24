import { NextResponse } from "next/server";

function domainOf(from: string) {
  return from.includes("@") ? from.split("@").pop()?.replace(/[>\s]/g, "") || null : null;
}

export async function GET() {
  const hasResendKey = Boolean(process.env.RESEND_API_KEY);
  const from = process.env.EMAIL_FROM || "";
  const hasEmailFrom = Boolean(from);
  const resendReady = hasResendKey && hasEmailFrom;
  const hasSendPulseKey = Boolean(
    process.env.SENDPULSE_API_KEY ||
    (process.env.SENDPULSE_CLIENT_ID && process.env.SENDPULSE_CLIENT_SECRET),
  );
  const sendpulseFrom = process.env.SENDPULSE_EMAIL_FROM || "";
  const hasSendPulseFrom = Boolean(sendpulseFrom);
  const sendpulseReady = hasSendPulseKey && hasSendPulseFrom;
  return NextResponse.json({
    configured: resendReady || sendpulseReady,
    hasResendKey,
    hasEmailFrom,
    fromDomain: domainOf(from),
    sendpulse: {
      configured: sendpulseReady,
      hasSendPulseKey,
      hasSendPulseEmailFrom: hasSendPulseFrom,
      fromDomain: domainOf(sendpulseFrom),
    },
    needed: [
      ...(!resendReady
        ? [
            !hasResendKey && "RESEND_API_KEY in Vercel Production env",
            !hasEmailFrom && "EMAIL_FROM in Vercel Production env, on a Resend-verified domain",
          ]
        : []),
      ...(!sendpulseReady
        ? [
            !hasSendPulseKey && "SENDPULSE_API_KEY (or SENDPULSE_CLIENT_ID and SENDPULSE_CLIENT_SECRET) in Vercel Production env for the email fallback",
            !hasSendPulseFrom && "SENDPULSE_EMAIL_FROM in Vercel Production env, on a SendPulse-authenticated domain",
          ]
        : []),
      ...(resendReady && sendpulseReady ? [] : ["Redeploy after adding env values"]),
    ].filter(Boolean),
  });
}
