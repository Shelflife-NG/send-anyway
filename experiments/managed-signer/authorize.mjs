// Independent Testnet authorization boundary for a managed escrow signer.
// No request-supplied records, KMS key names, or email-verified boolean are trusted.
// A separate recipient-verification service issues the short-lived signature;
// the signing service reads its own immutable transfer and durable replay store.
import * as Stellar from "@stellar/stellar-sdk";
import { signTestnetClaim } from "./sign.mjs";
const hash64=v=>typeof v==="string"&&/^[0-9a-f]{64}$/.test(v);
const idShape=v=>typeof v==="string"&&/^[a-zA-Z0-9_-]{6,40}$/.test(v);
const address=v=>typeof v==="string"&&Stellar.StrKey.isValidEd25519PublicKey(v);
const amount=v=>{
  if(!/^\d{1,12}(?:\.\d{1,7})?$/.test(String(v)))throw Error("Invalid amount.");
  const [a,b=""]=String(v).split(".");return BigInt(a)*10000000n+BigInt(b.padEnd(7,"0"));
};
function grantBytes(grant){
  return Buffer.from(JSON.stringify(["anyway-independent-claim-v1",grant.network,grant.id,grant.depositHash,grant.balanceId,grant.recipient,grant.txHash,grant.jti,grant.issuedAt,grant.expiresAt]));
}
export function verifyClaimGrant(grant,signature,authority,now=Date.now()){
  if(!grant||grant.network!=="testnet"||!idShape(grant.id)||!hash64(grant.depositHash)||
    typeof grant.balanceId!=="string"||!/^00000000[0-9a-f]{64}$/.test(grant.balanceId)||
    !address(grant.recipient)||!hash64(grant.txHash)||!hash64(grant.jti)||
    !Number.isSafeInteger(grant.issuedAt)||!Number.isSafeInteger(grant.expiresAt)||
    grant.issuedAt>now+5000||grant.issuedAt<now-120000||grant.expiresAt<=now||
    grant.expiresAt>grant.issuedAt+120000||!address(authority)||typeof signature!=="string"||
    !/^[A-Za-z0-9+/]{86}==$/.test(signature))throw Error("Invalid or expired claim authorization.");
  if(!Stellar.Keypair.fromPublicKey(authority).verify(grantBytes(grant),Buffer.from(signature,"base64")))throw Error("Invalid claim authorization.");
  return grant;
}
// Issuer belongs to the independent email verification service. Its caller must
// consume a recipient-bound OTP grant atomically before invoking this function.
// signing callback is a separate non-exportable Ed25519 key, not the escrow key.
export async function issueClaimGrant(fields,sign,now=Date.now()){
  const grant={network:"testnet",id:fields.id,depositHash:fields.depositHash,balanceId:fields.balanceId,recipient:fields.recipient,
    txHash:fields.txHash,jti:fields.jti,issuedAt:now,expiresAt:now+90000};
  const signature=Buffer.from(await sign(grantBytes(grant))).toString("base64");
  return {grant,signature};
}
export function verifyLiveBalance(record,balance,now=Date.now(),expectedNetwork="testnet"){
  if(!["mainnet","testnet"].includes(expectedNetwork))throw Error("Unsupported network.");
  const expiry=Math.floor(Date.parse(record.expiresAt)/1000)*1000;
  const expectedAsset=record.asset==="XLM"?"native":record.asset==="USDC"&&address(record.issuer)?"USDC:"+record.issuer:null;
  if(record.network!==expectedNetwork||record.status!=="waiting"||!address(record.sender)||!address(record.destination)||
    record.sender===record.destination||!expectedAsset||!Number.isFinite(expiry)||expiry<=now||
    !balance||balance.id!==record.balanceId||balance.asset!==expectedAsset||amount(balance.amount)!==amount(record.amount)||
    amount(balance.amount)<=0n||balance.claimants?.length!==2)throw Error("Claimable balance does not match the immutable record.");
  const escrow=balance.claimants.find(c=>c.destination===record.destination);
  const sender=balance.claimants.find(c=>c.destination===record.sender);
  // Stellar Horizon represents absolute time as either ISO and/or epoch. The
  // recipient may claim strictly before deadline, sender strictly after.
  const matches=p=>p&&Object.keys(p).every(k=>["abs_before","abs_before_epoch"].includes(k))&&
    (p.abs_before!==undefined||p.abs_before_epoch!==undefined)&&
    (p.abs_before===undefined||Date.parse(p.abs_before)===expiry)&&
    (p.abs_before_epoch===undefined||Number(p.abs_before_epoch)*1000===expiry);
  if(!matches(escrow?.predicate)||!sender?.predicate?.not||Object.keys(sender.predicate).length!==1||!matches(sender.predicate.not))
    throw Error("On-chain claimants or expiry do not match the immutable record.");
}
export async function authorizeAndSignTestnetClaim(request,dependencies){
  const {authority,readTransfer,readClaimable,claimOnce,signer}=dependencies;
  const grant=verifyClaimGrant(request.grant,request.signature,authority);
  // Resolve key and transfer from independent configuration, not the caller.
  const record=await readTransfer(grant.id);
  if(!record||record.id!==grant.id||record.createTx!==grant.depositHash||record.balanceId!==grant.balanceId||
    record.destination!==signer.publicKey)
    throw Error("Claim authorization does not match the transfer.");
  const tx=Stellar.TransactionBuilder.fromXDR(request.xdr,Stellar.Networks.TESTNET);
  if(!(tx instanceof Stellar.Transaction)||Buffer.from(tx.hash()).toString("hex")!==grant.txHash)
    throw Error("Claim authorization does not match the transaction.");
  verifyLiveBalance(record,await readClaimable(record.balanceId));
  // Durable compare-and-set: exactly one signed envelope for a claim. A retry
  // must reconcile the existing hash (not request another signature). Failures
  // after claiming are deliberately left for reconciliation, not unlocked.
  if(!await claimOnce({id:record.id,balanceId:record.balanceId,jti:grant.jti,txHash:grant.txHash,expiresAt:grant.expiresAt}))
    throw Error("Claim already authorized. Reconcile the existing transaction.");
  if(grant.expiresAt<=Date.now())throw Error("Claim authorization expired.");
  return signTestnetClaim({xdr:request.xdr,record,recipient:grant.recipient,grantExpiresAt:new Date(grant.expiresAt).toISOString()},signer);
}

