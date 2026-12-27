// Opt-in disposable Stellar Testnet integration. A verified email grant is
// seeded in a temporary store; actual provider delivery is NOT tested.
import assert from "node:assert/strict";
import { spawn,execFileSync } from "node:child_process";
import { mkdtemp,symlink,copyFile,writeFile,mkdir,rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve,join } from "node:path";
import { randomBytes,createHash,createCipheriv } from "node:crypto";
import * as S from "@stellar/stellar-sdk";
if(process.env.RUN_TESTNET_QA!=="1")throw Error("Opt in with RUN_TESTNET_QA=1; disposable testnet only.");
const root=process.cwd(),dir=await mkdtemp(join(tmpdir(),"anyway-sec-testnet-")),base="http://127.0.0.1:3222";
const sender=S.Keypair.random(),recipient=S.Keypair.random(),pass=S.Networks.TESTNET,h=new S.Horizon.Server("https://horizon-testnet.stellar.org");
const vault=randomBytes(32).toString("hex"),hash=s=>createHash("sha256").update(s).digest("hex");
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const envProxy=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(https?_proxy|no_proxy|all_proxy|NODE_EXTRA_CA_CERTS|SSL_CERT_FILE|NODE_USE_ENV_PROXY)$/i.test(k)));
function encrypted(secret){
  const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",createHash("sha256").update(vault).digest(),iv);
  const body=Buffer.concat([cipher.update(secret,"utf8"),cipher.final()]);
  return [iv,cipher.getAuthTag(),body].map(b=>b.toString("base64url")).join(".");
}
async function req(path,body){const res=await fetch(base+path,{method:body?"POST":"GET",headers:{"content-type":"application/json"},body:body?JSON.stringify(body):undefined});return {status:res.status,data:await res.json()};}
async function fund(k){execFileSync("curl",["-fsS","--max-time","45","https://friendbot.stellar.org?addr="+k.publicKey()],{stdio:"ignore"});await h.loadAccount(k.publicKey());}
async function submit(k,op){const tx=new S.TransactionBuilder(await h.loadAccount(k.publicKey()),{fee:S.BASE_FEE,networkPassphrase:pass}).addOperation(op).setTimeout(120).build();tx.sign(k);return h.submitTransaction(tx);}
const asset=new S.Asset("USDC",sender.publicKey());
let child;
try {
  await fund(sender);await fund(recipient);
  await submit(recipient,S.Operation.changeTrust({asset}));
  const scenarios=[];
  for(const [assetCode,amount,stellarAsset] of [["XLM","1",S.Asset.native()],["USDC","2",asset]]){
    const escrow=S.Keypair.random(),token=randomBytes(32).toString("base64url"),grant=randomBytes(32).toString("base64url"),expiry=new Date(Math.floor(Date.now()/1000)*1000+3600000);
    const predicate=S.Claimant.predicateBeforeAbsoluteTime(String(expiry.getTime()/1000));
    const result=await submit(sender,S.Operation.createClaimableBalance({asset:stellarAsset,amount,claimants:[new S.Claimant(escrow.publicKey(),predicate),new S.Claimant(sender.publicKey(),S.Claimant.predicateNot(predicate))]}));
    const balanceId=S.getClaimableBalanceIdFromResult(S.xdr.TransactionResult.fromXdr(result.result_xdr,"base64"),0);
    const record={id:randomBytes(8).toString("hex"),amount,asset:assetCode,issuer:assetCode==="XLM"?"native":sender.publicKey(),destination:escrow.publicKey(),contact:"recipient@example.test",note:"",route:"claimable",status:"waiting",createdAt:new Date().toISOString(),expiresAt:expiry.toISOString(),createTx:result.hash,balanceId,network:"testnet",sender:sender.publicKey(),escrowSecretEnc:encrypted(escrow.secret()),claimTokenHash:hash(token),otpVerifiedAt:new Date().toISOString(),otpExpiresAt:new Date(Date.now()+600000).toISOString(),otpHash:hash("claim-grant:"+grant)};
    scenarios.push({record,token,grant});
  }
  for(const item of ["node_modules",".next"])await symlink(resolve(root,item),join(dir,item));
  for(const item of ["package.json","next.config.mjs"])await copyFile(resolve(root,item),join(dir,item));
  await mkdir(join(dir,"data"));await writeFile(join(dir,"data","store.json"),JSON.stringify({sends:scenarios.map(x=>x.record),webhooks:[]}));
  child=spawn(process.execPath,[resolve(root,"node_modules/next/dist/bin/next"),"start","-H","127.0.0.1","-p","3222"],{cwd:dir,env:{...envProxy,PATH:process.env.PATH,HOME:process.env.HOME,NODE_ENV:"production",ANYWAY_LOCAL_QA:"1",TEST_ISSUER_SECRET:sender.secret(),TESTNET_ATOMIC_ESCROW_CLEANUP:"1",CLAIM_VAULT_KEY:vault,WEBHOOK_SECRET:randomBytes(32).toString("hex"),NEXT_PUBLIC_BASE_URL:base},stdio:"ignore"});
  for(let i=0;i<40;i++){try{if((await req("/api/sends?issuerOnly=1")).status===200)break;}catch{}await pause(300);}
  const recv=recipient.publicKey();
  for(const {record,token,grant} of scenarios){
    const {id,amount,asset:code}=record;
    assert.equal((await req("/api/receipt/"+id)).data.receipt.status,"waiting");
    assert.equal((await req("/api/sends/"+id,{action:"cancel"})).status,409);
    assert.equal((await req("/api/sends/"+id,{action:"edit-email",email:"other@example.test"})).status,409);
    const payload={action:"execute",id,token,destination:recv};
    assert.equal((await req("/api/claim",payload)).status,403);
    const bal=async()=>Number((await h.loadAccount(recv)).balances.find(b=>code==="XLM"?b.asset_type==="native":b.asset_code==="USDC"&&b.asset_issuer===sender.publicKey()).balance);
    const before=await bal();
    const result=await req("/api/claim",{...payload,grant});assert.equal(result.status,200,JSON.stringify(result.data));
    const ops=await h.operations().forTransaction(result.data.hash).limit(50).call();
    assert(ops.records.some(o=>o.type==="claim_claimable_balance"&&o.balance_id===record.balanceId));
    assert(ops.records.some(o=>o.type==="payment"&&o.to===recv&&Number(o.amount)===Number(amount)));
    assert(ops.records.some(o=>o.type==="account_merge"&&o.account===record.destination));
    await assert.rejects(h.loadAccount(record.destination),e=>e?.response?.status===404);
    assert.equal(Math.round(((await bal())-before)*1e7),Math.round(Number(amount)*1e7));
    assert.equal((await req("/api/receipt/"+id)).data.receipt.status,"claimed");
    assert.notEqual((await req("/api/claim",{...payload,grant})).status,200);
    assert.equal(Math.round(((await bal())-before)*1e7),Math.round(Number(amount)*1e7));
    console.log("PASS real Testnet "+code+" atomic claim, verified receipt, full credit, unauthorized claim and duplicate rejected");
  }
}finally{if(child){child.kill("SIGTERM");await pause(400);}await rm(dir,{recursive:true,force:true});}
