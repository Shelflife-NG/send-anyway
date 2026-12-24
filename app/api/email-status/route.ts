import { NextResponse } from "next/server";

export async function GET() {
  const hasKey = Boolean(process.env.RESEND_API_KEY);
  const from = process.env.EMAIL_FROM || "";
  const hasFrom = Boolean(from);
  const fromDomain = from.includes("@") ? from.split("@").pop()?.replace(/[>\s]/g, "") : "";
  return NextResponse.json({
    configured: hasKey && hasFrom,
    hasResendKey: hasKey,
    hasEmailFrom: hasFrom,
    fromDomain: fromDomain || null,
    needed: hasKey && hasFrom ? [] : [
      !hasKey && "RESEND_API_KEY in Vercel Production env",
      !hasFrom && "EMAIL_FROM in Vercel Production env, on a Resend-verified domain",
      "Redeploy after adding env values",
    ].filter(Boolean),
  });
}
