import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";
const source=await readFile(new URL("./rate-limit.ts",import.meta.url),"utf8");
async function fixture(db){
  // Exercise the real limiter with a controlled database implementation.
  const code=ts.transpileModule(source.replace('import { database } from "./database";','const database = globalThis.__rateTestDb;'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
  globalThis.__rateTestDb=db;
  return import("data:text/javascript;base64,"+Buffer.from(code+"\n// "+Math.random()).toString("base64"));
}
test("read and mutation budgets are separate; exceeds limit with Retry-After",async()=>{
  const m=await fixture(()=>null),r=new Request("https://example.test/");
  assert.equal(await m.guardRequest(r,"read",2),null);
  assert.equal(await m.guardRequest(r,"read",2),null);
  const blocked=await m.guardRequest(r,"read",2);
  assert.equal(blocked.status,429);
  assert.equal(blocked.headers.get("retry-after"),"60");
  assert.equal(blocked.headers.get("cache-control"),"no-store");
  assert.equal(await m.guardRequest(r,"write",2),null);
});
test("limiter database outage fails closed",async()=>{
  const m=await fixture(()=>{throw Error("DB unavailable")});
  const response=await m.guardRequest(new Request("https://example.test/"),"read",3);
  assert.equal(response.status,503);
  assert.equal(response.headers.get("cache-control"),"no-store");
});
test("untrusted request identity cannot rotate arbitrary forwarded strings",async()=>{
  const m=await fixture(()=>null), prior=process.env.VERCEL;
  try {
    delete process.env.VERCEL;
    assert.equal(m.clientKey(new Request("https://example.test/",{headers:{"x-forwarded-for":"203.0.113.1"}}),"read"),"read:local");
    process.env.VERCEL="1";
    assert.equal(m.clientKey(new Request("https://example.test/",{headers:{"x-forwarded-for":"203.0.113.1"}}),"read"),"read:203.0.113.1");
    assert.equal(m.clientKey(new Request("https://example.test/",{headers:{"x-forwarded-for":"203.0.113.1, 10.0.0.1"}}),"read"),"read:local");
  } finally { if(prior===undefined)delete process.env.VERCEL;else process.env.VERCEL=prior; }
});
