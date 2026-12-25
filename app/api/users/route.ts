import { NextResponse } from "next/server";
import { isEmailAddress, normalizeEmail } from "@/lib/wallet-link";
export const dynamic="force-dynamic";
// Profile changes are now accepted only with a verified email code through
// /api/wallet-link. Keep this route for clear errors to older cached clients.
export async function POST(req:Request) {
  const body=await req.json().catch(()=>({}));
  if(!isEmailAddress(normalizeEmail(body.email)))return NextResponse.json({error:"Enter a valid email address."},{status:400});
  return NextResponse.json({error:"Confirm your email in Anyway Wallet before saving preferences."},{status:403});
}
