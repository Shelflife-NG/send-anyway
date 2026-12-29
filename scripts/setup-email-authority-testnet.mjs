// Operator-only. Requires gcloud authenticated as a narrowly scoped KMS
// setup operator. Never exports a secret, never touches Mainnet.
import {execFileSync} from "node:child_process";
import {createPublicKey} from "node:crypto";
import * as S from "@stellar/stellar-sdk";
const keyVersion=process.env.AUTHORITY_KMS_KEY_VERSION;
const issuer=process.env.AUTHORITY_USDC_ISSUER;
if(!/^projects\/[\w-]+\/locations\/[\w-]+\/keyRings\/[\w-]+\/cryptoKeys\/[\w-]+\/cryptoKeyVersions\/[1-9]\d*$/.test(keyVersion||""))throw Error("Set AUTHORITY_KMS_KEY_VERSION to the full Testnet key resource.");
const token=execFileSync("gcloud",["auth","print-access-token"],{encoding:"utf8"}).trim();
const request=async(suffix,options={})=>{
  const response=await fetch("https://cloudkms.googleapis.com/v1/"+keyVersion+suffix,{...options,headers:{authorization:"Bearer "+token,"content-type":"application/json"},signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw Error("Cloud KMS request failed ("+response.status+").");
  return response.json();
};
const publicKey=await request("/publicKey");
if(publicKey.algorithm!=="EC_SIGN_ED25519")throw Error("Choose a dedicated Ed25519 signing key.");
const jwk=createPublicKey(publicKey.pem).export({format:"jwk"});
if(jwk.kty!=="OKP"||jwk.crv!=="Ed25519")throw Error("Unexpected public key.");
const raw=Buffer.from(jwk.x,"base64url");
const address=S.StrKey.encodeEd25519PublicKey(raw);
console.log("AUTHORITY_ESCROW_PUBLIC_KEY="+address);
if(!process.argv.includes("--fund-testnet")){console.log("No transaction sent. Re-run with --fund-testnet to activate this key and add the Testnet USDC trustline.");process.exit(0);}
if(!issuer||!S.StrKey.isValidEd25519PublicKey(issuer)||issuer===address)throw Error("Set the correct public Testnet USDC issuer.");
const chain=new S.Horizon.Server("https://horizon-testnet.stellar.org");
let account;
try{account=await chain.loadAccount(address);}catch(e){if(e?.response?.status!==404)throw e;await chain.friendbot(address).call();account=await chain.loadAccount(address);}
if(account.balances.some(b=>b.asset_code==="USDC"&&b.asset_issuer===issuer)){console.log("Testnet escrow is already activated and has its USDC trustline.");process.exit(0);}
const tx=new S.TransactionBuilder(account,{fee:S.BASE_FEE,networkPassphrase:S.Networks.TESTNET}).addOperation(S.Operation.changeTrust({asset:new S.Asset("USDC",issuer)})).setTimeout(120).build();
const signed=await request(":asymmetricSign",{method:"POST",body:JSON.stringify({data:Buffer.from(tx.hash()).toString("base64")})});
const sig=Buffer.from(signed.signature||"","base64");
if(sig.length!==64||!S.Keypair.fromPublicKey(address).verify(tx.hash(),sig))throw Error("KMS signature did not match the escrow address.");
tx.addSignature(address,sig.toString("base64"));
const result=await chain.submitTransaction(tx);
console.log("Testnet USDC trustline confirmed:",result.hash);
