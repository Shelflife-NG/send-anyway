import { managedEmail, managedEscrowAddress } from "./managed-email";
import { database } from "./database";
import { acquireSendLock } from "./send-lock";
import { findSend, horizonFor, verifyTxOnChain, saveStore, fireWebhook } from "./stellar";
import { emailCredsFor, cancelReminder } from "./email";
import { recordActivity } from "./activity";

// Recover only hashes journaled before a server payout. No signer or
// transaction submission is used here, even after a timeout or expiry.
export async function reconcileClaims(limit=10,network?:string) {
  const sql=database();
  if(!sql)return 0;
  const candidates=await sql`select id from sends where status='waiting' and (claim_tx is not null or escrow_secret_enc like 'managed-v1:%') and escrow_secret_enc is not null and (${network||null}::text is null or network=${network||null}) order by updated_at asc limit ${limit}`;
  let count=0;
  for(const row of candidates){
    const unlock=await acquireSendLock("send:"+row.id);
    if(!unlock)continue;
    try {
      const send=await findSend(row.id);
      if(!send||send.status!=="waiting"||!send.escrowSecretEnc)continue;
      if(managedEscrowAddress(send.escrowSecretEnc)&&!send.claimTx){
        const remote=await managedEmail("status",{id:send.id},send.network);
        if(!remote.settled||!remote.hash||!await verifyTxOnChain(send,remote.hash,"claimed",remote.destination))continue;
        send.claimTx=remote.hash;
      }
      if(!send.claimTx)continue;
      const hash=send.claimTx;
      const horizon=horizonFor(send.network);
      const ops:any=await horizon.operations().forTransaction(hash).limit(50).call();
      // One exact atomic payout, both source and balance checked by
      // verifyTxOnChain. Never infer recipient from the account's balance.
      const payments=(ops.records||[]).filter((o:any)=>o.type==="payment"&&o.from===send.destination);
      if(payments.length!==1)continue;
      const destination=String(payments[0].to||"");
      if(!await verifyTxOnChain(send,hash,"claimed",destination))continue;
      send.status="claimed";send.destination=destination;send.claimTokenHash=undefined;
      send.otpHash=undefined;send.otpExpiresAt=undefined;
      await saveStore({sends:[send],webhooks:[]});
      await recordActivity({wallet:destination,kind:"claim",title:"Claimed",detail:"Payment confirmed on Stellar",amount:send.amount,asset:send.asset,status:"claimed",network:send.network,txHash:hash,sendId:send.id}).catch(()=>{});
      await cancelReminder(send,await emailCredsFor(send)).catch(()=>{});
      await fireWebhook("send.claimed",send).catch(()=>{});
      count++;
    } catch {} finally {
      // Rotate unresolved rows so one missing/failed hash cannot starve all later claims.
      await sql`update sends set updated_at=now() where id=${row.id} and status='waiting'`.catch(()=>{});
      await unlock().catch(()=>{});
    }
  }
  return count;
}


