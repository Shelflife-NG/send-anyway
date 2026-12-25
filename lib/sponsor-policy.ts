import * as Stellar from "@stellar/stellar-sdk";
import { createHmac } from "crypto";
import { vaultSecret } from "./server-secret";
import { safeEqual } from "./vault";

export function walletSigned(tx: Stellar.Transaction, wallet: string) {
  try {
    const key = Stellar.Keypair.fromPublicKey(wallet);
    return tx.signatures.some(sig => key.verify(tx.hash(), sig.signature));
  } catch { return false; }
}
export function setupGrant(tx: Stellar.Transaction, wallet:string, network:string) {
  const payload=Buffer.from(JSON.stringify({hash:Buffer.from(tx.hash()).toString("hex"),wallet,network,expires:Date.now()+180000})).toString("base64url");
  return payload+"."+createHmac("sha256",vaultSecret()).update("sponsor-setup:"+payload).digest("base64url");
}
export function verifySetupGrant(tx:Stellar.Transaction,grant:string,network:string) {
  try {
    const [payload,sig,extra]=grant.split(".");
    if(extra!==undefined||!payload||!sig||!safeEqual(sig,createHmac("sha256",vaultSecret()).update("sponsor-setup:"+payload).digest("base64url")))return null;
    const data=JSON.parse(Buffer.from(payload,"base64url").toString("utf8"));
    if(data.network!==network||Date.now()>=data.expires||Buffer.from(tx.hash()).toString("hex")!==data.hash||!walletSigned(tx,data.wallet))return null;
    return String(data.wallet);
  } catch{return null;}
}
