import { reconcileClaims } from "@/lib/reconcile-claims";
import { reconcileIntents } from "@/lib/reconcile-intents";
import { NextRequest, NextResponse } from "next/server";
import { safeEqual } from "@/lib/vault";
import { processWebhookJobs } from "@/lib/stellar";
import { database } from "@/lib/database";
export const dynamic="force-dynamic";
export const maxDuration=60;
export async function GET(req:NextRequest){
  const secret=process.env.CRON_SECRET;
  if(!secret||!safeEqual(req.headers.get("authorization")||"","Bearer "+secret))return NextResponse.json({error:"Unauthorized"},{status:401});
  const scope=req.nextUrl.searchParams.get("network")||undefined;
  if(scope&&scope!=="testnet"&&scope!=="mainnet")return NextResponse.json({error:"Invalid network"},{status:400});
  if(process.env.JOBS_NETWORK&&scope!==process.env.JOBS_NETWORK)return NextResponse.json({error:"Invalid scheduler scope"},{status:403});
  // Retry webhooks independently of the chain/authority tasks. One failed
  // dependency must not starve the other queues.
  const tasks=await Promise.allSettled([processWebhookJobs(10,undefined,scope),reconcileIntents(scope),reconcileClaims(2,scope)]);
  const [webhooks,intents,claims]=tasks;
  const failures=tasks.filter(t=>t.status==="rejected").length;
  const result={network:scope||"all",webhooks:webhooks.status==="fulfilled"?webhooks.value:null,
    reconciled:intents.status==="fulfilled"?intents.value:null,
    claimsReconciled:claims.status==="fulfilled"?claims.value:null,failures};
  console.info("anyway.jobs",JSON.stringify(result));
  // Scoped Testnet verification must not mutate shared/global cleanup data.
  if(!scope){const sql=database();if(sql)await Promise.all([
    sql`delete from proof_uses where expires_at<now()`,
    sql`delete from request_limits where reset_at<now()-interval '1 day'`,
    sql`delete from send_locks where expires_at<now()-interval '1 day'`,
    sql`delete from wallet_signin_codes where expires_at<now()-interval '1 day'`
  ]);}
  return NextResponse.json(result,{status:failures||result.webhooks?.errors?503:200});
}
