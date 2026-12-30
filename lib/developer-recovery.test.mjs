import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
import { createRequire } from "node:module";
import { PGlite } from "@electric-sql/pglite";
import {buildJobsRunner} from "../services/jobs-runner/worker.mjs";
const source=(p)=>fs.readFileSync(new URL("../"+p,import.meta.url),"utf8");
const require=createRequire(import.meta.url);
function loadTS(path,stubs={}){
  const code=ts.transpileModule(source(path),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
  const module={exports:{}};
  new Function("require","module","exports",code)(id=>Object.hasOwn(stubs,id)?stubs[id]:require(id),module,module.exports);
  return module.exports;
}
test("SDK binds managed escrow before submitting and recovers with the same capability",async()=>{
  const {Anyway}=loadTS("lib/sdk.ts");
  const old=globalThis.fetch;const requests=[];
  try{
    globalThis.fetch=async(url,opts)=>{const body=JSON.parse(opts.body);requests.push({url,body,headers:opts.headers});return Response.json(body.action==="escrow-prepare"?{destination:"G"+"A".repeat(55),ticket:"managed-v1:"+"a".repeat(43),memoHash:"b".repeat(64)}:body.action==="prepare"?{id:"original",hash:"c".repeat(64)}:{pending:true},{status:body.action==="recover"?202:200});};
    const sdk=new Anyway("integration-key","https://example.org");
    const record={id:"original",network:"testnet",sender:"sender",contact:"a@example.org",amount:"1",asset:"XLM",expiresAt:"2099-01-01"};
    const reservation=await sdk.reserveEmail(record);
    await sdk.prepareTransfer({signedXdr:"signed",capability:"opaque",payload:{record,escrowTicket:reservation.ticket,claimToken:"claim"}});
    assert.equal((await sdk.recoverTransfer(record.id,"opaque")).pending,true);
    assert.deepEqual(requests.map(r=>r.body.action),["escrow-prepare","prepare","recover"]);
    assert.equal(requests[1].body.payload.escrowTicket,reservation.ticket);
    assert.equal(requests[2].body.capability,"opaque");
    assert(requests.every(r=>r.headers["x-api-key"]==="integration-key"));
    assert(!JSON.stringify(requests).includes("escrowSecret"));
    globalThis.fetch=async()=>Response.json({destination:"G"+"A".repeat(55),ticket:"legacy"});
    await assert.rejects(sdk.reserveEmail(record),/Independent email escrow/);
  }finally{globalThis.fetch=old;}
});

test("prepared developer owner is authoritative when recording and recovering",async()=>{
  const S=require("@stellar/stellar-sdk");
  const sender=S.Keypair.random().publicKey(),destination=S.Keypair.random().publicKey();
  const developer=S.Keypair.random().publicKey(),other=S.Keypair.random().publicKey();
  const record={id:"recovery01",amount:"1.25",asset:"XLM",issuer:"native",destination,contact:destination,route:"direct",status:"landed",createdAt:new Date().toISOString(),expiresAt:new Date(Date.now()+86400000).toISOString(),createTx:"a".repeat(64),network:"testnet",sender};
  const entry={id:record.id,network:"testnet",sender,tx_hash:record.createTx,capability_hash:"cap"};
  let saved,marked=0, webhook;
  const payload={record,apiOwner:developer};
  const {recordTransfer}=loadTS("lib/record-transfer.ts",{
    "@/lib/managed-email":{managedTicket:()=>false},
    "@/lib/send-lock":{acquireSendLock:async()=>async()=>{}},
    "next/server":{NextResponse:{json:(body,init)=>Response.json(body,init)}},
    "@/lib/stellar":{findSend:async()=>saved,saveStore:async s=>{saved=s.sends[0]},verifyCreateTx:async()=>true,fireWebhook:async(event,send)=>{webhook={event,send}}},
    "@/lib/email":{emailConfigured:()=>false,emailCredsFor:async()=>null},
    "@/lib/vault":{publicSend:x=>x,maskedSend:x=>x,safeEqual:(a,b)=>a===b},
    "@/lib/api-keys":{presentedKey:r=>r.headers.get("x-api-key"),authenticateKey:async k=>k==="owner"?developer:k==="other"?other:null},
    "@/lib/owner-auth":{requestOwner:()=>null},
    "@/lib/rate-limit":{rateLimited:async()=>false,clientKey:()=>""},
    "@/lib/activity":{recordActivity:async()=>{}},
    "@/lib/stellar-recipient.mjs":{validDirectAddress:()=>true,baseAddress:x=>x},
    "@/lib/transfer-rules.mjs":{validTransferAmount:()=>true},
    "@/lib/site-url":{baseUrl:()=>""},
    "@/lib/transfer-journal":{journalForRecord:async()=>entry,journalMatches:(e,r)=>e.id===r.id&&e.network===r.network&&e.sender===r.sender&&e.tx_hash===r.createTx,journalAttributionMatches:(_e,r)=>r.owner===developer&&r.viaApi,journalPayload:()=>payload,markJournal:async()=>{marked++}}
  });
  const req=(key,override={})=>new Request("http://localhost/api/sends",{method:"POST",headers:key?{"x-api-key":key}:{},body:JSON.stringify({record:{...record,...override},apiOwner:other,viaApi:false})});
  assert.equal((await recordTransfer(req("other"))).status,403);
  assert.equal((await recordTransfer(req(null))).status,403);
  assert.equal((await recordTransfer(req("owner",{id:"wrong-id"}))).status,409);
  assert.equal(saved,undefined);
  assert.equal((await recordTransfer(req("owner"))).status,200);
  assert.equal(saved.owner,developer);assert.equal(saved.viaApi,true);assert.equal(marked,1);
  assert.equal(webhook.send.owner,developer);
  // After an interrupted record, internal recovery must have the same owner
  // without needing to store or replay the original API key.
  saved=undefined;marked=0;
  assert.equal((await recordTransfer(new Request("http://localhost/api/sends",{method:"POST"}),entry)).status,200);
  assert.equal(saved.owner,developer);assert.equal(saved.viaApi,true);assert.equal(marked,1);
  assert.equal((await recordTransfer(req("owner"))).status,200);assert.equal(marked,2);
});

test("real PostgreSQL outbox SQL records retry evidence atomically and keeps event payload stable",async()=>{
  const db=new PGlite();
  try{
    await db.exec(source("db/schema.sql"));
    await db.exec(`insert into sends(id,amount,asset,issuer,destination,contact,note,route,status,created_at,expires_at,network,sender,owner,via_api)
      values ('testjob','1','XLM','native','destination','destination','','direct','landed',now(),now(),'testnet','sender','developer',true),
      ('livejob','1','XLM','native','destination','destination','','direct','landed',now(),now(),'mainnet','sender','developer',true)`);
    const original=(await db.query("select * from webhook_jobs where send_id='testjob'")).rows[0];
    const src=source("lib/stellar.ts");
    function queryFrom(start,values){
      const sql=src.slice(src.indexOf(start)).match(/sql`([\s\S]*?)`/)[1];
      const args=[];const query=sql.replace(/\$\{([^}]+)\}/g,(_,exp)=>{assert(Object.hasOwn(values,exp),exp);args.push(values[exp]);return "$"+args.length;});
      return db.query(query,args);
    }
    const claim=()=>queryFrom("const jobs:DeliveryJob[]=",{"id||null":null,"network||null":"testnet","Math.min(10,limit)":10});
    const first=(await claim()).rows;assert.equal(first.length,1);assert.equal(first[0].id,original.id);
    assert.equal(first[0].owner,"developer");
    const complete=(lease,delivered,attempts)=>queryFrom("const rows=await sql`with updated as",{"attempts":attempts,"delivered":delivered,"Math.min(3600,30*2**Math.min(attempts,7))":60,"job.id":original.id,"job.lease||null":lease,"masked":"signature...","targetHost":"example.org"});
    await complete(first[0].lease,false,1);
    assert.equal((await claim()).rows.length,0);
    assert.deepEqual((await db.query("select attempts,delivered from webhook_jobs where send_id='testjob'")).rows,[{attempts:1,delivered:false}]);
    await db.exec("update webhook_jobs set next_attempt_at=now()-interval '1 second' where send_id='testjob'");
    const second=(await claim()).rows[0];assert.equal(second.id,original.id);assert.equal(second.payload,original.payload);
    assert.equal((await complete(first[0].lease,true,2)).rows.length,0);
    await complete(second.lease,true,2);
    assert.deepEqual((await db.query("select attempts,delivered from webhooks where send_id='testjob'")).rows,[{attempts:2,delivered:true}]);
    assert.equal((await claim()).rows.length,0);
    assert.equal((await db.query("select attempts from webhook_jobs where send_id='livejob'")).rows[0].attempts,0);
  }finally{await db.close();}
});

test("scheduler authenticates a fixed network, records separate counts and fails on queue errors",async()=>{
  const env={JOBS_URL:"https://example.org/api/jobs",JOBS_NETWORK:"testnet",CRON_SECRET:"x".repeat(43)};
  const log=[];let response={network:"testnet",webhooks:{attempted:1,delivered:0,failed:1,errors:0},reconciled:1,claimsReconciled:0,failures:0};
  const worker=buildJobsRunner(async(url,opts)=>{assert.equal(url.href,"https://example.org/api/jobs?network=testnet");assert.equal(opts.headers.authorization,"Bearer "+env.CRON_SECRET);return Response.json(response);},{info:(...v)=>log.push(v)});
  assert.equal(worker.fetch().status,404);
  await worker.scheduled({scheduledTime:123},env);
  assert.equal(log[0][1].webhooks.delivered,0);
  response={...response,webhooks:{...response.webhooks,errors:1}};
  await assert.rejects(worker.scheduled({scheduledTime:124},env),/Job execution failed/);
  await assert.rejects(worker.scheduled({scheduledTime:124},{...env,JOBS_URL:"http://example.org/api/jobs"}),/Invalid scheduler/);
});
