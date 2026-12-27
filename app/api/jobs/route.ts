import { reconcileClaims } from "@/lib/reconcile-claims";
import { reconcileIntents } from "@/lib/reconcile-intents";
import { POST as recordTransfer } from "../sends/route";
import { NextRequest, NextResponse } from "next/server";
import { safeEqual } from "@/lib/vault";
import { processWebhookJobs } from "@/lib/stellar";
import { database } from "@/lib/database";
export const dynamic="force-dynamic";
export async function GET(req:NextRequest){
  const secret=process.env.CRON_SECRET;
  if(!secret||!safeEqual(req.headers.get("authorization")||"","Bearer "+secret))return NextResponse.json({error:"Unauthorized"},{status:401});
  const reconciled=await reconcileIntents(recordTransfer);
  const claimsReconciled=await reconcileClaims();
  const count=await processWebhookJobs();
  const sql=database();
  if(sql){
    await sql`delete from proof_uses where expires_at<now()`;
    await sql`delete from request_limits where reset_at<now()-interval '1 day'`;
    await sql`delete from send_locks where expires_at<now()-interval '1 day'`;
    await sql`delete from wallet_signin_codes where expires_at<now()-interval '1 day'`;
  }
  return NextResponse.json({processed:count,reconciled,claimsReconciled});
}
