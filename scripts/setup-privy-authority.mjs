// Operator-only. Requires a dedicated Privy app and one wallet owned by a
// network-specific authorization-key quorum. This script cannot fund Mainnet.
import * as S from "@stellar/stellar-sdk";
import {privyConfig,privySignHash} from "../services/email-authority/privy-sign.mjs";
import {attachVerifiedSignature} from "../experiments/managed-signer/sign.mjs";
const env=process.env;
const network=env.AUTHORITY_NETWORK;
if(!["mainnet","testnet"].includes(network))throw Error("Set AUTHORITY_NETWORK to mainnet or testnet.");
if(network!=="testnet"&&process.argv.includes("--fund-testnet"))throw Error("Mainnet funding is never automated.");
const appId=env.PRIVY_APP_ID,secret=env.PRIVY_APP_SECRET,owner=env.PRIVY_OWNER_ID;
if(!/^[\w-]{8,128}$/.test(appId||"")||!secret||!owner||!env.PRIVY_AUTHORIZATION_KEY)throw Error("Set PRIVY_APP_ID, PRIVY_APP_SECRET, PRIVY_OWNER_ID and PRIVY_AUTHORIZATION_KEY.");
let id=env.PRIVY_WALLET_ID;
const headers={"privy-app-id":appId,authorization:"Basic "+Buffer.from(appId+":"+secret).toString("base64"),"content-type":"application/json"};
const api=async(path,options={})=>{
  const response=await fetch("https://api.privy.io/v1/wallets"+path,{...options,headers:{...headers,...options.headers},redirect:"error",signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw Error("Privy wallet request failed ("+response.status+").");
  return response.json();
};
if(!id){
  if(!process.argv.includes("--create"))throw Error("Set the existing PRIVY_WALLET_ID or run --create once in a dedicated network-specific wallet.");
  const wallet=await api("",{method:"POST",headers:{"privy-idempotency-key":"anyway-email-authority-"+network+"-v1"},body:JSON.stringify({chain_type:"stellar",owner_id:owner,display_name:"Anyway email authority "+network.toUpperCase()})});
  id=wallet.id;
  // Print only public identifiers, never authorization keys.
  console.log("PRIVY_WALLET_ID="+id);
}
if(!/^[\w-]{8,128}$/.test(id))throw Error("Invalid Privy wallet ID.");
const wallet=await api("/"+id);
const address=wallet.address;
if(wallet.chain_type!=="stellar"||wallet.owner_id!==owner||wallet.exported_at!=null||wallet.imported_at!=null||!S.StrKey.isValidEd25519PublicKey(address))throw Error("Use a new, dedicated, authorization-key-owned Stellar wallet.");
const config=privyConfig({...env,PRIVY_WALLET_ID:id});
console.log("PRIVY_WALLET_ID="+id);
console.log("AUTHORITY_ESCROW_PUBLIC_KEY="+address);
if(!process.argv.includes("--fund-testnet")){console.log("No ledger operation. Save these public identifiers. Testnet only: use --fund-testnet after setting PRIVY_WALLET_ID.");process.exit(0);}
const issuer=env.AUTHORITY_USDC_ISSUER;
if(!issuer||!S.StrKey.isValidEd25519PublicKey(issuer)||issuer===address)throw Error("Set the public Testnet USDC issuer address.");
const chain=new S.Horizon.Server("https://horizon-testnet.stellar.org");
let account;
try{account=await chain.loadAccount(address);}catch(e){if(e?.response?.status!==404)throw e;await chain.friendbot(address).call();account=await chain.loadAccount(address);}
if(account.balances.some(b=>b.asset_code==="USDC"&&b.asset_issuer===issuer)){console.log("Already activated with Testnet USDC trustline.");process.exit(0);}
const tx=new S.TransactionBuilder(account,{fee:S.BASE_FEE,networkPassphrase:S.Networks.TESTNET}).addOperation(S.Operation.changeTrust({asset:new S.Asset("USDC",issuer)})).setTimeout(120).build();
const signed=attachVerifiedSignature(tx,address,await privySignHash(Buffer.from(tx.hash()),config));
const result=await chain.submitTransaction(S.TransactionBuilder.fromXDR(signed,S.Networks.TESTNET));
console.log("Testnet USDC trustline confirmed: "+result.hash);
