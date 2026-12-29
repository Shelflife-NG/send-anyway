import {authorityNetwork} from "./networks.mjs";
import * as S from "@stellar/stellar-sdk";
import {createHash,timingSafeEqual} from "node:crypto";
import {verifyLiveBalance} from "../../experiments/managed-signer/authorize.mjs";
export const hash=v=>createHash("sha256").update(v).digest("hex");
export const equal=(a,b)=>{if(typeof a!=="string"||typeof b!=="string")return false;const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);};
export const tokenShape=v=>typeof v==="string"&&/^[A-Za-z0-9_-]{43,128}$/.test(v);
export function reservation(input,escrow,issuer,now=Date.now(),expectedNetwork="testnet"){
  authorityNetwork(expectedNetwork);
  const {id,network,sender,contact,asset,amount,expiresAt}=input||{};
  if(typeof id!=="string"||!/^[a-zA-Z0-9_-]{6,40}$/.test(id)||network!==expectedNetwork||!S.StrKey.isValidEd25519PublicKey(sender)||sender===escrow||
    typeof contact!=="string"||contact.length>160||!/^\S+@[^\s@]+\.[^\s@]+$/.test(contact)||
    !["USDC","XLM"].includes(asset)||!/^\d{1,12}(?:\.\d{1,7})?$/.test(String(amount))||Number(amount)<=0||
    !Number.isFinite(Date.parse(expiresAt))||Date.parse(expiresAt)<=now||Date.parse(expiresAt)>now+31*86400000)throw Error("Invalid reservation.");
  if(asset==="USDC"&&!S.StrKey.isValidEd25519PublicKey(issuer))throw Error("Asset issuer unavailable.");
  return {id,network,sender,contact,asset,amount:String(amount),issuer:asset==="XLM"?"native":issuer,destination:escrow,expiresAt:new Date(Math.floor(Date.parse(expiresAt)/1000)*1000).toISOString(),status:"waiting"};
}
export function validateDepositXdr(record,ticketHash,xdr,expectedNetwork="testnet"){
  if(record.network!==expectedNetwork)throw Error("Deposit network mismatch.");
  const tx=S.TransactionBuilder.fromXDR(xdr,authorityNetwork(expectedNetwork).passphrase);
  const asset=record.asset==="XLM"?S.Asset.native():new S.Asset("USDC",record.issuer);
  const now=Date.now()/1000;
  if(!(tx instanceof S.Transaction)||tx.source!==record.sender||tx.operations.length!==1||
    tx.memo.type!=="hash"||Buffer.from(tx.memo.value).toString("hex")!==ticketHash||
    !tx.timeBounds?.maxTime||Number(tx.timeBounds.maxTime)<=now||Number(tx.timeBounds.maxTime)>now+960||
    !tx.signatures.some(sig=>S.Keypair.fromPublicKey(record.sender).verify(tx.hash(),sig.signature)))
    throw Error("Deposit approval does not match reservation.");
  const op=tx.operations[0],before=S.Claimant.predicateBeforeAbsoluteTime(String(Date.parse(record.expiresAt)/1000));
  const predicate=(claimant,address,p)=>claimant.destination===address&&claimant.predicate.toXDR("base64")===p.toXDR("base64");
  const amountKey=a=>{const [whole,decimal=""]=String(a).split(".");return BigInt(whole)*10000000n+BigInt(decimal.padEnd(7,"0"));};
  if(op.type!=="createClaimableBalance"||op.source&&op.source!==record.sender||!op.asset.equals(asset)||amountKey(op.amount)!==amountKey(record.amount)||
    op.claimants.length!==2||!op.claimants.some(c=>predicate(c,record.destination,before))||
    !op.claimants.some(c=>predicate(c,record.sender,S.Claimant.predicateNot(before))))throw Error("Deposit operation differs from reservation.");
  return Buffer.from(tx.hash()).toString("hex");
}
export async function verifyDeposit(record,hash,chain,expectedNetwork="testnet"){
  if(record.network!==expectedNetwork)throw Error("Deposit network mismatch.");
  const tx=await chain.transactions().transaction(hash).call();
  if(!tx.successful||tx.hash!==hash||tx.source_account!==record.sender)throw Error("Deposit not confirmed.");
  const result=S.xdr.TransactionResult.fromXdr(tx.result_xdr,"base64");
  const balanceId=S.getClaimableBalanceIdFromResult(result,0);
  const balance=await chain.claimableBalances().claimableBalance(balanceId).call();
  verifyLiveBalance({...record,balanceId},balance,Date.now(),expectedNetwork);
  return balanceId;
}

export function validateResendProof(r,xdr,now=Date.now(),expectedNetwork="testnet"){
  if(r.network!==expectedNetwork)throw Error("Resend network mismatch.");
  const tx=S.TransactionBuilder.fromXDR(xdr,authorityNetwork(expectedNetwork).passphrase);
  const op=tx.operations?.[0],max=Number(tx.timeBounds?.maxTime)*1000;
  if(!(tx instanceof S.Transaction)||tx.source!==r.sender||tx.operations.length!==1||op.type!=="manageData"||
    op.source&&op.source!==r.sender||op.name!=="sa-action"||Buffer.from(op.value||[]).toString("utf8")!=="resend:"+r.id||
    !Number.isFinite(max)||max<=now||max>now+600000||
    !tx.signatures.some(sig=>S.Keypair.fromPublicKey(r.sender).verify(tx.hash(),sig.signature)))throw Error("Invalid resend approval.");
  return Buffer.from(tx.hash()).toString("hex");
}

