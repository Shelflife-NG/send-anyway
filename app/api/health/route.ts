import { NextResponse } from "next/server";
import { database } from "@/lib/database";
export const dynamic="force-dynamic";
export async function GET(){
  try {
    const sql=database();
    if(!sql)return NextResponse.json({status:"local-only",database:"temporary"},{status:503});
    const rows=await sql`select bool_and(to_regclass('public.'||name) is not null) and (select count(*)=6 from information_schema.columns where table_schema='public' and table_name='sends' and column_name in ('activation_deposit','claim_fee_allowance','activation_balance_id','activation_refund','activation_used','claim_settlement_fee')) and exists(select 1 from pg_trigger where tgrelid=to_regclass('public.sends') and tgname='sends_webhook_outbox' and tgenabled <> 'D') as ready
      from unnest(array['sends','webhooks','receivers','wallet_activity','api_keys','dev_config','users',
      'wallet_email_links','wallet_backups','wallet_signin_codes','request_limits','send_locks','webhook_jobs',
      'proof_uses','transfer_intents','transfer_intents_pending_idx','transfer_intents_one_pending_idx','sends_network_tx_unique_idx','sends_owner_page_idx','sends_sender_page_idx','wallet_activity_page_idx']) AS expected(name)`;
    return NextResponse.json({status:rows[0].ready?"ok":"migration-required",database:"connected"},{status:rows[0].ready?200:503});
  } catch {return NextResponse.json({status:"unavailable",database:"unavailable"},{status:503});}
}
