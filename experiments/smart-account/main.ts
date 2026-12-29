import { SmartAccountKit, IndexedDBStorage, createThresholdParams, type StoredCredential } from "smart-account-kit";
import { Asset, Keypair, Networks, Horizon, StrKey } from "@stellar/stellar-sdk";

// Development-only separate origin. Never accept a production RPC, network,
// user seed, or fee-payer secret from URL, environment, or a form.
const testnet = Networks.TESTNET;
const rpcUrl = "https://soroban-testnet.stellar.org";
const accountWasmHash = "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1";
const webauthnVerifierAddress = "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F";
const thresholdPolicyAddress = "CB3FATQKCIRIQOCYRUPCQ2KREQ7T4RPKS7EAEOZWPEPUKWEDRVROBCEG";
const nativeToken = Asset.native().contractId(testnet);
import {parseRecovery,serializeRecovery} from "./recovery.mjs";
const storage=new IndexedDBStorage();
let verifiedRecovery:StoredCredential|null=null;
const validContract=(address:string)=>StrKey.isValidContract(address);

const button=(id:string)=>document.getElementById(id) as HTMLButtonElement;
const status=(message:string)=>{document.getElementById("status")!.textContent=message;};
let kit:SmartAccountKit|null=null, connected="", running=false;
let payer:Keypair|null=null;
// A separate local-only encrypted store holds the generated faucet fee key.
// It is never a smart-account signer and never imported from another wallet.
async function feeStore():Promise<IDBDatabase>{
  return await new Promise((resolve,reject)=>{
    const req=indexedDB.open("anyway-smart-account-pilot-fee",1);
    req.onupgradeneeded=()=>req.result.createObjectStore("fee");
    req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
  });
}
async function feePayer(){
  const db=await feeStore();
  try {
    const saved=await new Promise<any>((resolve,reject)=>{
      const req=db.transaction("fee").objectStore("fee").get("current");
      req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
    });
    const key=saved
      ? Keypair.fromSecret(new TextDecoder().decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:saved.iv},saved.key,saved.cipher)))
      : Keypair.random();
    if(!saved){
      const aes=await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
      const iv=crypto.getRandomValues(new Uint8Array(12));
      const cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv},aes,new TextEncoder().encode(key.secret()));
      await new Promise<void>((resolve,reject)=>{
        const tx=db.transaction("fee","readwrite");
        // add rather than put so opening two tabs cannot overwrite a fee key.
        tx.objectStore("fee").add({key:aes,iv,cipher},"current");
        tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);
      });
    }
    const horizon=new Horizon.Server("https://horizon-testnet.stellar.org");
    try{await horizon.loadAccount(key.publicKey());}
    catch(error:any){
      if(error?.response?.status!==404)throw Error("Could not reach Stellar Testnet.");
      const res=await fetch("https://friendbot.stellar.org/?addr="+encodeURIComponent(key.publicKey()),{signal:AbortSignal.timeout(30000)});
      if(!res.ok)throw Error("Testnet faucet unavailable. Try later.");
      await horizon.loadAccount(key.publicKey());
    }
    return key;
  }finally{db.close();}
}
async function instance(){
  if(location.hostname!=="localhost")throw Error("Open http://localhost, not the numeric IP, for WebAuthn.");
  if(!window.PublicKeyCredential)throw Error("This browser does not support passkeys.");
  if(kit)return kit;
  payer=await feePayer();
  kit=new SmartAccountKit({rpcUrl,networkPassphrase:testnet,accountWasmHash,webauthnVerifierAddress,
    acceptedWasmHashes:[accountWasmHash],acceptedBirthWasmHashes:[accountWasmHash],
    storage,deployerSecret:payer.secret(),indexerUrl:false,rpName:"Anyway Testnet pilot",
    defaultPolicies:[{address:thresholdPolicyAddress,type:"threshold",installParams:createThresholdParams(1)}],
    signatureExpirationLedgers:120,timeoutInSeconds:60});
  return kit;
}
function render(){
  document.getElementById("account")!.textContent=connected;
  button("export-recovery").disabled=running||!verifiedRecovery;button("restore-recovery").disabled=running||!!connected;button("create").disabled=running||!!connected;button("connect").disabled=running||!!connected;
  for(const id of ["fund","transfer","disconnect","enroll-recovery"])button(id).disabled=running||!connected;
}
async function run(operation:()=>Promise<void>){
  if(running)return;running=true;render();
  try{await operation();}catch(e){status(e instanceof Error?e.message:"Testnet operation failed.");}
  finally{running=false;render();}
}
button("create").onclick=()=>void run(async()=>{
  status("Preparing the Testnet fee payer and creating a passkey…");
  const client=await instance();
  const result=await client.createWallet("Anyway Testnet pilot","Testnet wallet",{autoSubmit:true,autoFund:false,authenticatorSelection:{residentKey:"required"}});
  if(!result.submitResult?.success)throw Error("Smart account deployment did not confirm. Do not create another until you verify its status.");
  connected=result.contractId;status("Testnet deployment confirmed. "+result.submitResult.hash);
});
button("connect").onclick=()=>void run(async()=>{
  const client=await instance();const result=await client.connectWallet({prompt:true,fresh:true});
  if(!result)throw Error("No matching pilot passkey/account found.");
  connected=result.contractId;status("Passkey verified. Reconnected to the Testnet account.");
});
button("fund").onclick=()=>void run(async()=>{
  const result=await (await instance()).fundWallet(nativeToken);
  if(!result.success)throw Error("Testnet faucet transfer failed.");
  status("Testnet XLM received. "+result.hash);
});
button("transfer").onclick=()=>void run(async()=>{
  const recipient=(document.getElementById("recipient") as HTMLInputElement).value.trim();
  if(!StrKey.isValidEd25519PublicKey(recipient)&&!StrKey.isValidContract(recipient))throw Error("Enter a valid Testnet recipient.");
  const result=await (await instance()).transfer(nativeToken,recipient,0.1);
  if(!result.success)throw Error("Testnet transaction did not confirm: "+(result.error?.message||"Unknown error").slice(0,250));
  status("Passkey-authorized Testnet transfer confirmed. "+result.hash);
});
button("enroll-recovery").onclick=()=>void run(async()=>{
  const client=await instance();
  const original=client.credentialId;
  if(!original)throw Error("Reconnect with your original passkey first.");
  status("Create a separate recovery passkey on another device or authenticator. Then approve adding it with the original passkey.");
  const account=connected;
  const added=await client.signers.addPasskey(0,"Anyway Testnet pilot","Recovery passkey",{nickname:"Recovery passkey"});
  if(added.credentialId===original)throw Error("Choose a different authenticator.");
  const result=await client.signAndSubmitAdmin(added.transaction,{credentialId:original});
  if(!result.success)throw Error("Recovery signer addition did not confirm. Check the ledger before retrying.");
  const threshold=client.policyClients.threshold(thresholdPolicyAddress);
  const {result:rule}=await client.rules.get(0);
  // Policy contracts maintain their own signer set. Update it after adding
  // the recovery signer while the original signer is still available.
  const sync=await client.signAndSubmitAdmin(await threshold.setThreshold(1,rule),{credentialId:original});
  if(!sync.success)throw Error("Recovery policy update did not confirm: "+(sync.error?.message||"Unknown error").slice(0,200));
  if(await threshold.getThreshold(0)!==1)throw Error("Recovery threshold is not one.");
  // Explicitly verify fresh user verification, immutable deployment and the
  // exact live recovery signer before permitting a metadata download.
  await client.disconnect();
  const restored=await client.connectWallet({contractId:account,credentialId:added.credentialId,fresh:true});
  if(!restored||restored.contractId!==account||restored.credentialId!==added.credentialId)throw Error("Recovery passkey verification failed.");
  connected=account;
  const record=await storage.get(added.credentialId);
  if(!record)throw Error("Recovery metadata not saved.");
  serializeRecovery(record,accountWasmHash,validContract);
  verifiedRecovery=record;
  status("Recovery signer confirmed on-chain and independently verified. Download its recovery file. The file alone cannot authorize payments. "+result.hash);
});
button("export-recovery").onclick=()=>void run(async()=>{
  if(!verifiedRecovery)throw Error("Verify your recovery passkey first.");
  const blob=new Blob([serializeRecovery(verifiedRecovery,accountWasmHash,validContract)],{type:"application/json"});
  const url=URL.createObjectURL(blob), a=document.createElement("a");
  a.href=url;a.download="anyway-smart-account-recovery-testnet.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  status("Recovery metadata downloaded. Keep this file with your recovery passkey; it contains no secret.");
});
button("restore-recovery").onclick=()=>void run(async()=>{
  const file=(document.getElementById("recovery-file") as HTMLInputElement).files?.[0];
  if(!file||file.size>8192)throw Error("Choose a valid Testnet recovery file.");
  const record=parseRecovery(await file.text(),accountWasmHash,validContract) as StoredCredential;
  const client=await instance();
  if(await storage.get(record.credentialId))throw Error("This recovery credential already exists in this browser. Reconnect instead.");
  await storage.save(record);
  try{
    const restored=await client.connectWallet({contractId:record.contractId,credentialId:record.credentialId,fresh:true});
    if(!restored||restored.contractId!==record.contractId||restored.credentialId!==record.credentialId)throw Error("Recovery verification failed.");
    connected=record.contractId;verifiedRecovery=await storage.get(record.credentialId)??null;
    status("Recovered the original Testnet account. Confirm the address, then sign a transfer with the recovery passkey.");
  }catch(error){await storage.delete(record.credentialId);await client.disconnect();throw error;}
});
button("disconnect").onclick=()=>void run(async()=>{await kit?.disconnect();connected="";verifiedRecovery=null;status("Disconnected. Reconnect with the same pilot passkey.");});
render();

