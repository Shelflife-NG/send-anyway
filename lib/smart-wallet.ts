"use client";
import { SmartAccountKit, IndexedDBStorage, createThresholdParams, getCredentialIdFromSigner, type StoredCredential } from "smart-account-kit";
import { Asset, Keypair, Networks, Horizon, StrKey, rpc, Contract, Address, TransactionBuilder, BASE_FEE, scValToNative } from "@stellar/stellar-sdk";
import { parseRecovery, serializeRecovery } from "../experiments/smart-account/recovery.mjs";

// This app integration is deliberately pinned to Testnet. No production
// funding, signer secrets, or mainnet endpoint can be supplied by the client.
export const SMART_NETWORK = Networks.TESTNET;
export const SMART_WASM = "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1";
const verifier = "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F";
const policy = "CB3FATQKCIRIQOCYRUPCQ2KREQ7T4RPKS7EAEOZWPEPUKWEDRVROBCEG";
const horizon = new Horizon.Server("https://horizon-testnet.stellar.org");
const server = new rpc.Server("https://soroban-testnet.stellar.org");
const xlm = Asset.native().contractId(SMART_NETWORK);
const isContract = (a:string)=>StrKey.isValidContract(a);

async function feePayer(){
  const db=await new Promise<IDBDatabase>((resolve,reject)=>{
    const req=indexedDB.open("anyway-smart-fee-testnet-v1",1);
    req.onupgradeneeded=()=>req.result.createObjectStore("keys");
    req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
  });
  try{
    const saved=await new Promise<any>((resolve,reject)=>{
      const req=db.transaction("keys").objectStore("keys").get("payer");
      req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
    });
    const key=saved?Keypair.fromSecret(new TextDecoder().decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:saved.iv},saved.key,saved.cipher))):Keypair.random();
    if(!saved){
      const aes=await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
      const iv=crypto.getRandomValues(new Uint8Array(12));
      const cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv},aes,new TextEncoder().encode(key.secret()));
      await new Promise<void>((resolve,reject)=>{
        const tx=db.transaction("keys","readwrite");tx.objectStore("keys").add({key:aes,iv,cipher},"payer");
        tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);
      });
    }
    try{await horizon.loadAccount(key.publicKey());}
    catch(e:any){
      if(e?.response?.status!==404)throw Error("Could not reach Stellar Testnet.");
      const response=await fetch("https://friendbot.stellar.org/?addr="+encodeURIComponent(key.publicKey()),{signal:AbortSignal.timeout(30000)});
      if(!response.ok)throw Error("Testnet faucet unavailable.");
      await horizon.loadAccount(key.publicKey());
    }
    return key;
  }finally{db.close();}
}

export class SmartWallet {
  private constructor(public kit:SmartAccountKit,private storage:IndexedDBStorage,private payer:Keypair){}
  static async open(){
    if(!window.isSecureContext||!window.PublicKeyCredential)throw Error("Use a secure browser that supports passkeys.");
    const storage=new IndexedDBStorage("anyway-smart-wallet-testnet-v1");
    const payer=await feePayer();
    return new SmartWallet(new SmartAccountKit({
      rpcUrl:"https://soroban-testnet.stellar.org",networkPassphrase:SMART_NETWORK,accountWasmHash:SMART_WASM,
      webauthnVerifierAddress:verifier,acceptedWasmHashes:[SMART_WASM],acceptedBirthWasmHashes:[SMART_WASM],
      storage,deployerSecret:payer.secret(),indexerUrl:false,rpName:"Anyway Wallet",defaultPolicies:[{address:policy,type:"threshold",installParams:createThresholdParams(1)}],
      signatureExpirationLedgers:120,timeoutInSeconds:60
    }),storage,payer);
  }
  async create(){
    if((await this.storage.getAll()).length)throw Error("A passkey wallet is already saved here. Open it instead.");
    const result=await this.kit.createWallet("Anyway Wallet","Wallet passkey",{autoSubmit:true,autoFund:false,authenticatorSelection:{residentKey:"required"}});
    if(!result.submitResult?.success)throw Error("Deployment not confirmed. Check the original passkey before trying again.");
    return result.contractId;
  }
  async connect(){
    const result=await this.kit.connectWallet({prompt:true,fresh:true});
    if(!result)throw Error("No matching passkey wallet found. Use your recovery file.");
    return result.contractId;
  }
  async disconnect(){await this.kit.disconnect();}
  async enroll(){
    const original=this.kit.credentialId,account=this.kit.contractId;
    if(!original||!account)throw Error("Open your wallet first.");
    const added=await this.kit.signers.addPasskey(0,"Anyway Wallet","Recovery passkey",{nickname:"Recovery passkey"});
    if(added.credentialId===original)throw Error("Choose a separate passkey.");
    const result=await this.kit.signAndSubmitAdmin(added.transaction,{credentialId:original});
    if(!result.success)throw Error("Recovery signer not confirmed. Check the network before retrying.");
    const threshold=this.kit.policyClients.threshold(policy), {result:rule}=await this.kit.rules.get(0);
    const sync=await this.kit.signAndSubmitAdmin(await threshold.setThreshold(1,rule),{credentialId:original});
    if(!sync.success||await threshold.getThreshold(0)!==1)throw Error("Recovery policy could not be verified.");
    await this.kit.disconnect();
    const recovered=await this.kit.connectWallet({contractId:account,credentialId:added.credentialId,fresh:true});
    if(!recovered||recovered.contractId!==account||recovered.credentialId!==added.credentialId)throw Error("Recovery verification failed.");
    const record=await this.storage.get(added.credentialId);
    if(!record)throw Error("Recovery metadata unavailable.");
    return serializeRecovery(record,SMART_WASM,isContract);
  }
  async restore(text:string){
    const record=parseRecovery(text,SMART_WASM,isContract) as StoredCredential;
    const existing=await this.storage.get(record.credentialId);
    if(!existing)await this.storage.save(record);
    try{
      const recovered=await this.kit.connectWallet({contractId:record.contractId,credentialId:record.credentialId,fresh:true});
      if(!recovered||recovered.contractId!==record.contractId||recovered.credentialId!==record.credentialId)throw Error("Recovery passkey did not match the original wallet.");
      return recovered.contractId;
    }catch(e){if(!existing)await this.storage.delete(record.credentialId);await this.kit.disconnect();throw e;}
  }
  async recoveryMetadata(){
    const current=this.kit.credentialId;
    if(!current)throw Error("Open your wallet first.");
    const record=await this.storage.get(current);
    if(!record||record.isPrimary!==false)throw Error("Open with your recovery passkey first.");
    return serializeRecovery(record,SMART_WASM,isContract);
  }
  async signerList(){
    const {result:rule}=await this.kit.rules.get(0);
    return rule.signers.map((signer,index)=>({id:rule.signer_ids[index],current:getCredentialIdFromSigner(signer)===this.kit.credentialId}));
  }
  async revokeSigner(id:number){
    const current=this.kit.credentialId;
    if(!current)throw Error("Open your wallet first.");
    const {result:rule}=await this.kit.rules.get(0);
    if(rule.signers.length<3)throw Error("Add and back up a replacement passkey before removing one.");
    const target=rule.signers[rule.signer_ids.indexOf(id)];
    if(!target||getCredentialIdFromSigner(target)===current)throw Error("Cannot remove the passkey you are using.");
    const removed=await this.kit.signAndSubmitAdmin(await this.kit.signers.remove(0,target),{credentialId:current});
    if(!removed.success)throw Error("Removal not confirmed. Check the network.");
    const {result:updated}=await this.kit.rules.get(0);
    const threshold=this.kit.policyClients.threshold(policy);
    const sync=await this.kit.signAndSubmitAdmin(await threshold.setThreshold(1,updated),{credentialId:current});
    if(!sync.success||updated.signer_ids.includes(id)||await threshold.getThreshold(0)!==1)throw Error("Check the changed policy before sending.");
    return removed.hash;
  }
  async backupReady(){
    const account=this.kit.contractId;if(!account)return false;
    const {result:rule}=await this.kit.rules.get(0);
    const threshold=await this.kit.policyClients.threshold(policy).getThreshold(0);
    return rule.signers.length>=2&&threshold===1;
  }
  async fund(){const result=await this.kit.fundWallet(xlm);if(!result.success)throw Error("Testnet funding did not confirm.");return result.hash;}
  token(asset:"XLM"|"USDC",issuer:string|null){
    if(asset==="XLM")return xlm;
    if(!issuer||!StrKey.isValidEd25519PublicKey(issuer))throw Error("Testnet USDC issuer is unavailable.");
    return new Asset("USDC",issuer).contractId(SMART_NETWORK);
  }
  async balance(asset:"XLM"|"USDC",issuer:string|null){
    if(!this.kit.contractId)throw Error("Open your wallet first.");
    const account=await server.getAccount(this.payer.publicKey());
    const tx=new TransactionBuilder(account,{fee:BASE_FEE,networkPassphrase:SMART_NETWORK}).addOperation(new Contract(this.token(asset,issuer)).call("balance",Address.fromString(this.kit.contractId).toScVal())).setTimeout(30).build();
    const result=await server.simulateTransaction(tx);
    if(!rpc.Api.isSimulationSuccess(result)||!result.result)throw Error("Balance unavailable.");
    const raw=BigInt(scValToNative(result.result.retval));
    return (raw/10000000n).toString()+"."+(raw%10000000n).toString().padStart(7,"0");
  }
  async send(asset:"XLM"|"USDC",issuer:string|null,to:string,amount:string){
    if(!await this.backupReady())throw Error("Set up your recovery passkey first.");
    if(!StrKey.isValidEd25519PublicKey(to)&&!StrKey.isValidContract(to))throw Error("Enter a valid Stellar address.");
    if(to===this.kit.contractId)throw Error("Choose another receiving wallet.");
    if(!/^\d{1,6}(?:\.\d{1,7})?$/.test(amount)||Number(amount)<=0)throw Error("Enter a positive amount with up to seven decimal places.");
    const result=await this.kit.transfer(this.token(asset,issuer),to,Number(amount));
    if(!result.success)throw Error("Payment not confirmed. Check the network before sending again.");
    if(!result.hash)throw Error("Missing transaction confirmation.");
    return result.hash;
  }
}
