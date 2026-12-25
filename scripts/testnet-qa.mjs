// Opt-in, disposable Stellar Testnet only. No production env, Neon, email,
// real funds or user-owned wallet used. Requires a reachable Friendbot.
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { mkdtemp, symlink, copyFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve,join } from "node:path";
import { randomBytes } from "node:crypto";
import * as Stellar from "@stellar/stellar-sdk";
if(process.env.RUN_TESTNET_QA!=="1")throw Error("Set RUN_TESTNET_QA=1 to create disposable testnet accounts and test asset transactions.");
const root=process.cwd(),dir=await mkdtemp(join(tmpdir(),"anyway-testnet-"));
const sender=Stellar.Keypair.random(), receiver=Stellar.Keypair.random(), wallet=sender.publicKey(), destination=receiver.publicKey();
const horizon=new Stellar.Horizon.Server("https://horizon-testnet.stellar.org");
const passphrase=Stellar.Networks.TESTNET, asset=new Stellar.Asset("USDC",wallet);
const base="http://127.0.0.1:3218";
let child;
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function req(path,body,headers={}){
 const res=await fetch(base+path,{method:body?"POST":"GET",headers:{"content-type":"application/json",...headers},body:body?JSON.stringify(body):undefined});
 return {status:res.status,data:await res.json()};
}
async function submit(key,op){
 const account=await horizon.loadAccount(key.publicKey());
 const tx=new Stellar.TransactionBuilder(account,{fee:Stellar.BASE_FEE,networkPassphrase:passphrase}).addOperation(op).setTimeout(120).build();
 tx.sign(key);return horizon.submitTransaction(tx);
}
async function fund(key){
 // Curl uses the environment's supported HTTP connection.
 execFileSync("curl",["-fsS","--max-time","45","https://friendbot.stellar.org?addr="+key.publicKey()],{stdio:["ignore","ignore","ignore"]});
 await horizon.loadAccount(key.publicKey());
}
async function record(tx,assetCode,amount,route,expires,bal){
 const id=randomBytes(8).toString("hex");
 const body={record:{id,amount,asset:assetCode,issuer:assetCode==="XLM"?"native":wallet,destination,contact:destination,route,status:route==="direct"?"landed":"waiting",createdAt:new Date().toISOString(),expiresAt:expires.toISOString(),createTx:tx.hash,balanceId:bal,network:"testnet",sender:wallet}};
 let r;
 for(let i=0;i<5;i++){r=await req("/api/sends",body);if(r.status===200)break;await pause(1500);}
 assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.send.id,id);
 assert.equal((await req("/api/receipt/"+id)).status,200);
 return {id,body};
}
try{
 await symlink(resolve(root,"node_modules"),join(dir,"node_modules"));await symlink(resolve(root,".next"),join(dir,".next"));await copyFile(resolve(root,"package.json"),join(dir,"package.json"));await copyFile(resolve(root,"next.config.mjs"),join(dir,"next.config.mjs"));
 child=spawn(process.execPath,[resolve(root,"node_modules/next/dist/bin/next"),"start","-H","127.0.0.1","-p","3218"],{cwd:dir,env:{...Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(https?_proxy|no_proxy|all_proxy|NODE_EXTRA_CA_CERTS|SSL_CERT_FILE|NODE_USE_ENV_PROXY)$/i.test(k))),PATH:process.env.PATH,HOME:process.env.HOME,NODE_ENV:"production",ANYWAY_LOCAL_QA:"1",TEST_ISSUER_SECRET:sender.secret(),CLAIM_VAULT_KEY:randomBytes(32).toString("hex"),WEBHOOK_SECRET:randomBytes(32).toString("hex"),NEXT_PUBLIC_BASE_URL:base},stdio:"ignore"});
 for(let i=0;i<40;i++){try{if((await req("/api/sends?issuerOnly=1")).status===200)break;}catch{}await pause(300);}
 await fund(sender); await fund(receiver); console.log("PASS disposable testnet accounts funded");
 let r=await req("/api/check",{destination,asset:"USDC",network:"testnet"});assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.hasTrustline,false);
 await submit(receiver,Stellar.Operation.changeTrust({asset}));r=await req("/api/check",{destination,asset:"USDC",network:"testnet"});assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.hasTrustline,true);console.log("PASS actual trustline and live destination API");
 const exp=new Date(Date.now()+86400000);
 const xlm=await submit(sender,Stellar.Operation.payment({destination,asset:Stellar.Asset.native(),amount:"1"}));
 await record(xlm,"XLM","1","direct",exp); console.log("PASS actual XLM payment, API record and receipt");
 const usdc=await submit(sender,Stellar.Operation.payment({destination,asset,amount:"2"}));
 await record(usdc,"USDC","2","direct",exp); console.log("PASS actual disposable USDC payment, API record and receipt");
 const expires=new Date(Math.floor(Date.now()/1000)*1000+3600000);
 const when=String(expires.getTime()/1000);
 const tx=await submit(sender,Stellar.Operation.createClaimableBalance({asset:Stellar.Asset.native(),amount:"1",claimants:[new Stellar.Claimant(destination,Stellar.Claimant.predicateBeforeAbsoluteTime(when)),new Stellar.Claimant(wallet,Stellar.Claimant.predicateNot(Stellar.Claimant.predicateBeforeAbsoluteTime(when)))]}));
 const balanceId=Stellar.getClaimableBalanceIdFromResult(Stellar.xdr.TransactionResult.fromXdr(tx.result_xdr,"base64"),0);
 const pending=await record(tx,"XLM","1","claimable",expires,balanceId);
 const claim=await submit(receiver,Stellar.Operation.claimClaimableBalance({balanceId}));
 r=await req("/api/sends/"+pending.id,{action:"claimed",claimTx:claim.hash,destination});assert.equal(r.status,200,JSON.stringify(r.data));
 assert.equal((await req("/api/receipt/"+pending.id)).data.receipt.status,"claimed");console.log("PASS actual claimable balance creation, claim and receipt update");
 r=await req("/api/sends?sender="+wallet+"&network=testnet&status=landed&limit=1");assert.equal(r.status,200);assert.equal(r.data.sends.length,1);assert(r.data.nextCursor);console.log("PASS live-chain records status filter and pagination");
 // Test a separate balance with a short, real ledger expiry. No simulated clock.
 const expiry=new Date(Math.floor(Date.now()/1000)*1000+45000);
 const cutoff=String(expiry.getTime()/1000);
 const returning=await submit(sender,Stellar.Operation.createClaimableBalance({asset:Stellar.Asset.native(),amount:"1",claimants:[new Stellar.Claimant(destination,Stellar.Claimant.predicateBeforeAbsoluteTime(cutoff)),new Stellar.Claimant(wallet,Stellar.Claimant.predicateNot(Stellar.Claimant.predicateBeforeAbsoluteTime(cutoff)))]}));
 const returnId=Stellar.getClaimableBalanceIdFromResult(Stellar.xdr.TransactionResult.fromXdr(returning.result_xdr,"base64"),0);
 const waiting=await record(returning,"XLM","1","claimable",expiry,returnId);
 const early=await req("/api/sends/"+waiting.id,{action:"returned",claimTx:"0".repeat(64)});assert.equal(early.status,400);
 await pause(Math.max(0,expiry.getTime()-Date.now()+7000));
 const returned=await submit(sender,Stellar.Operation.claimClaimableBalance({balanceId:returnId}));
 r=await req("/api/sends/"+waiting.id,{action:"returned",claimTx:returned.hash});assert.equal(r.status,200,JSON.stringify(r.data));
 assert.equal((await req("/api/receipt/"+waiting.id)).data.receipt.status,"returned");console.log("PASS actual expiry, early-return rejection and on-chain return");
 // Verify the grant binds the setup template to the signed destination.
 const fresh=Stellar.Keypair.random();
 r=await req("/api/sponsor",{action:"status",network:"testnet"});assert.equal(r.status,200);assert.equal(r.data.available,true);
 r=await req("/api/sponsor",{destination:fresh.publicKey(),asset:"XLM",network:"testnet"});assert.equal(r.status,200,JSON.stringify(r.data));assert(r.data.setupGrant);
 const setup=Stellar.TransactionBuilder.fromXDR(r.data.xdr,passphrase);setup.sign(fresh);
 const sponsored=await req("/api/sponsor",{action:"submit",network:"testnet",xdr:setup.toXDR(),setupGrant:r.data.setupGrant});
 assert.equal(sponsored.status,200,JSON.stringify(sponsored.data));await horizon.loadAccount(fresh.publicKey());console.log("PASS actual sponsored XLM wallet setup with bound approval grant");
}finally{if(child){child.kill("SIGTERM");await pause(400);}await rm(dir,{recursive:true,force:true});}
