import { managedEmail, managedTicket, managedEmailConfigured, managedMainnetEnabled } from "./managed-email";
// Pre-broadcast journal. Only encrypted metadata is retained; never store a
// signed transaction envelope or wallet seed in local storage.
import { resolveEmailEscrow } from "./email-escrow";
import { database } from "./database";
import { encryptSecret, decryptSecret, hashValue, safeEqual } from "./vault";
import { walletSigned } from "./sponsor-policy";
import * as Stellar from "@stellar/stellar-sdk";
import { testAssetIssuer,horizonFor,findSend } from "./stellar";
import { validDirectAddress } from "./stellar-recipient.mjs";
import { matchesPaymentMemo } from "./payment-memo.mjs";
import { validTransferAmount } from "./transfer-rules.mjs";
import { sameStellarAmount } from "./stellar-amount.mjs";

export type Entry={id:string; network:string; sender:string; inner_hash:string; tx_hash:string; capability_hash:string; payload_enc:string; expires_at:string; completed:boolean};
const local = new Map<string,Entry>();
export class PendingJournalError extends Error { constructor(){super("A transfer with this approval is already pending. Check its status before sending again.");} }
const hash=(tx:Stellar.Transaction)=>Buffer.from(tx.hash()).toString("hex");
export async function prepareJournal(body:any,apiOwner:string|null=null){
  const {record:input,claimToken,escrowTicket}=body.payload||{};
  let escrowSecret: string | undefined;
  let managedEscrowTicket: string | undefined;
  if(body.payload?.escrowSecret)throw Error("New email transfers require a server escrow reservation.");
  const r=input&&Object.fromEntries(["id","amount","asset","issuer","destination","contact","note","memoType","memo","route","status","createdAt","expiresAt","network","sender","activationDeposit","claimFeeAllowance"].map(k=>[k,input[k]]));
  const capability=String(body.capability||"");
  if(!r||!/^[a-zA-Z0-9_-]{6,40}$/.test(r.id)||!/^[A-Za-z0-9_-]{43}$/.test(capability)||!["testnet","mainnet"].includes(r.network)||!["USDC","XLM"].includes(r.asset)||!validTransferAmount(r.amount)||!Number.isFinite(Date.parse(r.createdAt))||!Number.isFinite(Date.parse(r.expiresAt))||!(r.route==="direct"?validDirectAddress(r.destination):Stellar.StrKey.isValidEd25519PublicKey(r.destination))||!Stellar.StrKey.isValidEd25519PublicKey(r.sender)||String(r.note||"").length>300||String(r.contact||"").length>160)throw Error("Invalid transfer intent.");
  const tx=Stellar.TransactionBuilder.fromXDR(String(body.signedXdr||""),r.network==="mainnet"?Stellar.Networks.PUBLIC:Stellar.Networks.TESTNET) as Stellar.Transaction;
  if(tx.source!==r.sender||!walletSigned(tx,r.sender)||!tx.timeBounds?.maxTime||Number(tx.timeBounds.maxTime)*1000<Date.now()||Number(tx.timeBounds.maxTime)*1000>Date.now()+960000)throw Error("Invalid signed transfer.");
  const issuer=r.asset==="XLM"?"native":r.network==="mainnet"?"GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN":testAssetIssuer();
  if(r.issuer!==issuer)throw Error("Invalid asset issuer.");
  const operations:any[]=tx.operations;
  const covered=operations.length===3&&operations[0].type==="beginSponsoringFutureReserves"&&operations[2].type==="endSponsoringFutureReserves"&&operations[0].sponsoredId===r.sender&&operations[2].source===r.sender;
  const activationDeposit=Boolean(r.activationDeposit);
  const twoBalances=activationDeposit&&r.asset==="USDC"&&r.route==="claimable"&&String(r.contact).includes("@")&&managedTicket(escrowTicket)&&operations.length===2;
  if(activationDeposit&&!twoBalances||(!activationDeposit&&r.claimFeeAllowance))throw Error("Invalid activation deposit.");
  const op=covered?operations[1]:operations.length===1||twoBalances?operations[0]:null;
  const activation=op?.type==="createAccount" && r.route==="direct" && r.asset==="XLM";
  if(!op||op.source&&op.source!==r.sender||!sameStellarAmount(activation?op.startingBalance:op.amount,r.amount)||(!activation&&(op.asset?.getCode()!==r.asset||(!op.asset.isNative()&&op.asset.getIssuer()!==issuer))))throw Error("Signed transfer does not match details.");
  if(r.route==="direct"){
    if(r.destination.startsWith("M")&&(activation||tx.memo.type!=="none")||!matchesPaymentMemo(tx.memo,r.memoType,r.memo)||escrowTicket||claimToken||covered||(!activation&&op.type!=="payment")||op.destination!==r.destination||r.status!=="landed"||r.contact!==r.destination)throw Error("Invalid direct transfer.");
  }else if(r.route==="claimable"){
    const expiry=Date.parse(r.expiresAt);if(!Number.isFinite(expiry)||expiry<=Date.now()||expiry>Date.now()+31*86400000||r.status!=="waiting"||op.type!=="createClaimableBalance"||op.claimants?.length!==2)throw Error("Invalid claimable transfer.");
    const before=Stellar.Claimant.predicateBeforeAbsoluteTime(String(Math.floor(expiry/1000)));
    const not=Stellar.Claimant.predicateNot(before);
    if(!op.claimants.some((c:any)=>c.destination===r.destination&&c.predicate.toXDR("base64")===before.toXDR("base64"))||!op.claimants.some((c:any)=>c.destination===r.sender&&c.predicate.toXDR("base64")===not.toXDR("base64")))throw Error("Claimants do not match signed transfer.");
    if(String(r.contact).includes("@")){
      if(!/^\S+@[^\s@]+\.[^\s@]+$/.test(r.contact)||!/^[A-Za-z0-9_-]{43,128}$/.test(claimToken||""))throw Error("Invalid claim wallet.");
      if(managedTicket(escrowTicket)){
        if(covered||r.network==="mainnet"&&!managedMainnetEnabled())throw Error("Managed claim must use a self-funded deposit on an enabled network.");
        const binding=await managedEmail("bind",{id:r.id,record:r,ticket:escrowTicket,xdr:body.signedXdr},r.network);
        if(binding.hash!==hash(tx))throw Error("Independent deposit approval mismatch.");
        managedEscrowTicket=escrowTicket;
      }else{
        if(r.network==="mainnet"||managedEmailConfigured())throw Error("An independent escrow reservation is required.");
        escrowSecret=resolveEmailEscrow(r,escrowTicket);
      }
    }else if(r.contact!==r.destination||claimToken||escrowTicket)throw Error("Invalid address transfer.");
  }else throw Error("Invalid route.");
  const innerHash=hash(tx);
  r.createTx=innerHash;r.balanceId=undefined;
  const encrypted=encryptSecret(JSON.stringify({record:r,claimToken,escrowSecret,managedEscrowTicket,apiOwner}));
  const entry:Entry={id:r.id,network:r.network,sender:r.sender,inner_hash:innerHash,tx_hash:innerHash,capability_hash:hashValue(capability),payload_enc:encrypted,expires_at:new Date(Number(tx.timeBounds.maxTime)*1000).toISOString(),completed:false};
  const sql=database();
  // Recover the narrow crash window between a successful recording and the
  // journal-completion write before the next approval for the same sender.
  const previous:Entry|undefined=sql?(await sql`select * from transfer_intents where network=${entry.network} and sender=${entry.sender} and not completed limit 1`)[0] as any:Array.from(local.values()).find(e=>e.network===entry.network&&e.sender===entry.sender&&!e.completed);
  if(previous){
    const recorded=await findSend(previous.id,previous.network,previous.tx_hash);
    if(recorded&&journalMatches(previous,recorded)&&journalAttributionMatches(previous,recorded))await markJournal(previous,true);
  }
  if(sql){
    const rows=await sql`insert into transfer_intents(id,network,sender,inner_hash,tx_hash,capability_hash,payload_enc,expires_at) values(${entry.id},${entry.network},${entry.sender},${entry.inner_hash},${entry.tx_hash},${entry.capability_hash},${entry.payload_enc},${entry.expires_at}) on conflict do nothing returning id`;
    if(!rows.length)throw new PendingJournalError();
  }else{
    if(local.has(entry.id)||Array.from(local.values()).some(e=>e.network===entry.network&&(e.inner_hash===innerHash||e.sender===entry.sender&&!e.completed)))throw new PendingJournalError();
    local.set(entry.id,entry);
  }
  return {id:entry.id,hash:innerHash};
}
// Fee-bump envelope hash differs from the signed inner hash. Register the
// exact outer hash before broadcasting, using the already validated inner hash.
// A sponsor may bind only a capability-authorized, still-pending intent.
// Do not let retries overwrite an outer hash whose submission is uncertain.
export async function bindSponsoredHash(id:string,capability:string,network:string,innerHash:string,outerHash:string){
  const sql=database(),capabilityHash=hashValue(capability);
  if(sql){
    const rows=await sql`update transfer_intents set tx_hash=${outerHash}
      where id=${id} and capability_hash=${capabilityHash} and network=${network}
        and inner_hash=${innerHash} and tx_hash=inner_hash and not completed and expires_at>now()
      returning id`;
    return rows.length===1;
  }
  const e=local.get(id);
  if(!e||!safeEqual(e.capability_hash,capabilityHash)||e.network!==network||e.inner_hash!==innerHash||e.tx_hash!==innerHash||e.completed||Date.parse(e.expires_at)<=Date.now())return false;
  e.tx_hash=outerHash;return true;
}
export async function journalEntry(id:string,capability:string){
  const sql=database(),entry:Entry|undefined=sql?(await sql`select * from transfer_intents where id=${id} limit 1`)[0] as any:local.get(id);
  if(!entry||!safeEqual(entry.capability_hash,hashValue(capability)))return null;
  return entry;
}
export async function journalForRecord(id:string,network:string,txHash:string){
  const sql=database();
  const rows:Entry[]=sql?await sql`select * from transfer_intents where id=${id} or (network=${network} and (tx_hash=${txHash} or inner_hash=${txHash})) limit 2` as any:Array.from(local.values()).filter(e=>e.id===id||(e.network===network&&(e.tx_hash===txHash||e.inner_hash===txHash)));
  if(rows.length>1)throw new PendingJournalError();
  return rows[0]||null;
}
export function journalMatches(entry:Entry,record:any){
  return entry.id===record.id&&entry.network===record.network&&entry.sender===record.sender&&entry.tx_hash===record.createTx;
}
export function journalAttributionMatches(entry:Entry,send:any){
  const payload=journalPayload(entry);
  if(!Object.prototype.hasOwnProperty.call(payload,"apiOwner"))return true;
  return send.owner===(payload.apiOwner||entry.sender)&&Boolean(send.viaApi)===Boolean(payload.apiOwner);
}
export async function pendingJournals(network?:string){
  const sql=database();
  return (sql?await sql`select * from transfer_intents where not completed and next_attempt_at<=now() and (${network||null}::text is null or network=${network||null}) order by next_attempt_at limit 5`:Array.from(local.values()).filter(e=>!e.completed&&(!network||e.network===network)).slice(0,5)) as Entry[];
}
export async function markJournal(entry:Entry,completed:boolean){
  const sql=database();
  if(sql)await sql`update transfer_intents set completed=completed or ${completed},next_attempt_at=now()+interval '1 minute' where id=${entry.id}`;
  else if(local.has(entry.id))local.get(entry.id)!.completed=local.get(entry.id)!.completed||completed;
}
export function journalPayload(entry:Entry){
  const payload=JSON.parse(decryptSecret(entry.payload_enc));payload.record.createTx=entry.tx_hash;
  return payload;
}

// Only release an unresolved approval if Horizon has indexed ledgers well
// beyond its time bounds and confirms the transaction absent or failed.
export async function confirmedNotSubmitted(entry:Entry){
  if(Date.now()<Date.parse(entry.expires_at)+120000)return false;
  try{
    const horizon=horizonFor(entry.network);
    const latest=await horizon.ledgers().order("desc").limit(1).call();
    const closed=Date.parse(latest.records[0]?.closed_at||"");
    if(!Number.isFinite(closed)||closed<Date.parse(entry.expires_at)+120000)return false;
    try{const tx=await horizon.transactions().transaction(entry.tx_hash).call();return tx.successful===false;}
    catch(e:any){return e?.response?.status===404;}
  }catch{return false;}
}



