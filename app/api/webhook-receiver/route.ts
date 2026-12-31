import { guardRequest } from "@/lib/rate-limit";
import { NextRequest, NextResponse } from "next/server";
import { webhookSignature } from "@/lib/stellar";
import { safeEqual } from "@/lib/vault";

// Anyway's own receiver verifies the HMAC over the exact raw body.
export async function POST(req: NextRequest) {
  const blocked=await guardRequest(req,"webhook-receiver",120);if(blocked)return blocked;
  const signature = req.headers.get("x-anyway-signature") || "";
  const raw = await req.text();
  const secret = process.env.WEBHOOK_SECRET || "";
  if (!secret || !signature || !safeEqual(signature, webhookSignature(secret, raw))) {
    return NextResponse.json({ error: "bad signature" }, { status: 401 });
  }
  return NextResponse.json({ received: true });
}
