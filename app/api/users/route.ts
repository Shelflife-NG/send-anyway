import { NextResponse } from "next/server";
import { upsertUser } from "@/lib/users";
import { isEmailAddress, isWalletAddress, normalizeEmail } from "@/lib/wallet-link";
import { maskContact } from "@/lib/vault";
import { recordActivity } from "@/lib/activity";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Saves the onboarding survey and promo consent for a wallet owner.
// Email is never returned in full and promo consent is only ever what the
// checkbox said; nothing here can subscribe someone who did not tick it.
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const email = normalizeEmail(body.email);
  const publicKey = isWalletAddress(body.publicKey) ? String(body.publicKey) : "";
  if (!isEmailAddress(email)) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  const consentPromo = typeof body.consentPromo === "boolean" ? body.consentPromo : undefined;
  const user = await upsertUser({
    email,
    publicKey,
    consentPromo,
    consentSource: String(body.consentSource || "onboarding-survey").slice(0, 60),
    survey: body.survey || {},
  });
  if (!user) return NextResponse.json({ error: "Could not save. Try again." }, { status: 500 });
  if (publicKey) {
    await recordActivity({
      wallet: publicKey, kind: "wallet",
      title: "Onboarding answers saved",
      detail: consentPromo ? "Product update emails on" : "Product update emails off",
    }).catch(() => {});
  }
  return NextResponse.json({
    ok: true,
    email: maskContact(user.email),
    consentPromo: user.consentPromo,
    surveySaved: Object.keys(user.survey).length > 0,
  });
}
