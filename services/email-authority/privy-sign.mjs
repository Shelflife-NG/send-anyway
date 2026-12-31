// Privy REST adapter: fixed wallet, fixed endpoint, signed request, exact hash.
// Raw signing is deliberately NOT an HTTP action exposed to the main app.
import {createPrivateKey,sign as ecdsaSign} from "node:crypto";
import {validateActivationSettlementXdr} from "./activation-protocol.mjs";
import {validateNetworkClaim,attachVerifiedSignature} from "../../experiments/managed-signer/sign.mjs";

export function privyConfig(env){
  const {PRIVY_APP_ID:appId,PRIVY_APP_SECRET:appSecret,PRIVY_WALLET_ID:walletId,PRIVY_AUTHORIZATION_KEY:authorizationKey}=env;
  if(!/^[A-Za-z0-9_-]{8,128}$/.test(appId||"")||!appSecret||! /^[A-Za-z0-9_-]{8,128}$/.test(walletId||"")||!authorizationKey)throw Error("Privy configuration incomplete.");
  const keyBytes=authorizationKey.replace(/\s/g,"").replace(/^(wallet-auth:|wallet-api:)/,"");
  if(!/^[A-Za-z0-9+/]+={0,2}$/.test(keyBytes))throw Error("Invalid Privy authorization key.");
  const key=createPrivateKey({key:Buffer.from(keyBytes,"base64"),format:"der",type:"pkcs8"});
  if(key.asymmetricKeyType!=="ec"||key.asymmetricKeyDetails?.namedCurve!=="prime256v1")throw Error("Privy authorization key must be P-256.");
  return {appId,appSecret,walletId,key};
}

// Canonical JSON for the fixed documented request shape (all keys ordered).
// This interoperates with Privy's v1 P-256 DER authorization signature.
export async function privySignHash(hash,config,fetcher=fetch,network="testnet"){
  if(!["mainnet","testnet"].includes(network))throw Error("Unsupported signing network.");
  if(!Buffer.isBuffer(hash)||hash.length!==32)throw Error("Expected the Stellar transaction hash.");
  const url="https://api.privy.io/v1/wallets/"+config.walletId+"/raw_sign";
  const body={params:{hash:"0x"+hash.toString("hex")}};
  const headers={"privy-app-id":config.appId,"privy-idempotency-key":"anyway-"+network+"-"+hash.toString("hex"),"privy-request-expiry":String(Date.now()+30000)};
  const canonical=JSON.stringify({body,headers,method:"POST",url,version:1});
  const signature=ecdsaSign("sha256",Buffer.from(canonical),config.key).toString("base64");
  const response=await fetcher(url,{method:"POST",redirect:"error",signal:AbortSignal.timeout(10000),
    headers:{...headers,"content-type":"application/json",authorization:"Basic "+Buffer.from(config.appId+":"+config.appSecret).toString("base64"),"privy-authorization-signature":signature},
    body:JSON.stringify(body)});
  if(!response.ok)throw Error("Privy signer unavailable.");
  const data=await response.json();
  if(data?.method!=="raw_sign"||data?.data?.encoding!=="hex"||!/^0x[0-9a-fA-F]{128}$/.test(data?.data?.signature||""))throw Error("Unexpected Privy signature.");
  return Buffer.from(data.data.signature.slice(2),"hex");
}

export async function signPrivyClaim(input,{publicKey,config,network,fetcher=fetch}){
  if(input.record.network!==network||input.record.destination!==publicKey||input.record.status!=="waiting")throw Error("Invalid claim approval.");
  const tx=input.record.activationDeposit?validateActivationSettlementXdr(input).tx:validateNetworkClaim(input,publicKey,network);
  const signature=await privySignHash(Buffer.from(tx.hash()),config,fetcher,network);
  return attachVerifiedSignature(tx,publicKey,signature);
}

export function signPrivyTestnetClaim(input,options){return signPrivyClaim(input,{...options,network:"testnet"});}
