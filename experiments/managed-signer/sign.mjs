// Isolated Testnet adapter. Not an endpoint or production authorizer.
// Call only from a separate trusted service after independently verifying
// the chain state, recipient grant and immutable transfer record.
import * as Stellar from "@stellar/stellar-sdk";
const canonicalAmount = x => {
  if (!/^\d{1,12}(?:\.\d{1,7})?$/.test(String(x))) throw Error("Invalid amount");
  const [a,b=""]=String(x).split(".");
  return BigInt(a)*10000000n+BigInt(b.padEnd(7,"0"));
};
export function validateNetworkClaim({xdr,record,recipient,grantExpiresAt},publicKey,network){
  if(!["mainnet","testnet"].includes(network))throw Error("Unsupported network.");
  if(record.network!==network||record.status!=="waiting"||record.destination!==publicKey||!Stellar.StrKey.isValidEd25519PublicKey(recipient)||recipient===publicKey)throw Error("Not an approved claim");
  const now=Math.floor(Date.now()/1000), deadline=Math.floor(Math.min(Date.parse(record.expiresAt),Date.parse(grantExpiresAt))/1000);
  if(!Number.isFinite(deadline)||deadline<=now)throw Error("Expired authorization");
  const tx=Stellar.TransactionBuilder.fromXDR(xdr,network==="mainnet"?Stellar.Networks.PUBLIC:Stellar.Networks.TESTNET);
  if(!(tx instanceof Stellar.Transaction)||tx.source!==publicKey||tx.signatures.length||tx.operations.length!==2||
      !tx.timeBounds||Number(tx.timeBounds.maxTime)<=now||Number(tx.timeBounds.maxTime)>Math.min(deadline,now+120)||
      Number(tx.fee)>2000||tx.memo.type!=="none")throw Error("Unexpected transaction");
  const [claim,pay]=tx.operations;
  const expectedAsset=record.asset==="XLM"?Stellar.Asset.native():record.asset==="USDC"?new Stellar.Asset("USDC",record.issuer):null;
  const exactPayment=pay.type==="payment"&&expectedAsset&&pay.asset.equals(expectedAsset)&&canonicalAmount(pay.amount)===canonicalAmount(record.amount);
  const exactCreation=pay.type==="createAccount"&&record.asset==="XLM"&&canonicalAmount(pay.startingBalance)===canonicalAmount(record.amount);
  if(!expectedAsset||claim.type!=="claimClaimableBalance"||claim.balanceId!==record.balanceId||(claim.source&&claim.source!==publicKey)||
      (!exactPayment&&!exactCreation)||(pay.source&&pay.source!==publicKey)||pay.destination!==recipient||
      canonicalAmount(record.amount)<=0n)throw Error("Transaction does not match approval");
  return tx;
}
export function validateTestnetClaim(input,publicKey){return validateNetworkClaim(input,publicKey,"testnet");}
export function attachVerifiedSignature(tx,publicKey,signature){
  const hash=Buffer.from(tx.hash());
  if(signature.length!==64||!Stellar.Keypair.fromPublicKey(publicKey).verify(hash,signature))throw Error("Invalid signer signature");
  tx.addSignature(publicKey,signature.toString("base64"));
  return tx.toXDR();
}
export async function signTestnetClaim(input,{keyVersion,publicKey,accessToken,fetcher=fetch}){
  if(!/^projects\/[\w-]+\/locations\/[\w-]+\/keyRings\/[\w-]+\/cryptoKeys\/[\w-]+\/cryptoKeyVersions\/[1-9]\d*$/.test(keyVersion)||!accessToken)throw Error("Invalid signer configuration");
  const tx=validateTestnetClaim(input,publicKey);
  // Ed25519 signs Stellar's 32-byte transaction hash as the raw input.
  const hash=Buffer.from(tx.hash());
  const response=await fetcher("https://cloudkms.googleapis.com/v1/"+keyVersion+":asymmetricSign", {
    method:"POST",headers:{authorization:"Bearer "+accessToken,"content-type":"application/json"},
    body:JSON.stringify({data:hash.toString("base64")}),signal:AbortSignal.timeout(10000)
  });
  if(!response.ok)throw Error("Signer unavailable");
  const signature=Buffer.from((await response.json()).signature||"","base64");
  return attachVerifiedSignature(tx,publicKey,signature);
}

