import test from "node:test";
import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {renderCsp} from "./content-security.mjs";
test("production policy blocks inline scripts and event attributes",()=>{
  const nonce=randomBytes(24).toString("base64");
  const csp=renderCsp(nonce);
  const scripts=csp.split("; ").find(x=>x.startsWith("script-src "));
  assert.match(scripts,new RegExp("nonce-"+nonce.replace(/[.*+?^$\{\}()|[\]\\]/g,"\\$&")));
  assert(!scripts.includes("unsafe-inline"));assert(!scripts.includes("unsafe-eval"));
  assert(csp.includes("script-src-attr 'none'"));assert(csp.includes("frame-ancestors 'none'"));assert(csp.includes("base-uri 'none'"));
});
test("nonce cannot inject new CSP directives",()=>assert.throws(()=>renderCsp("x'; script-src *")));
test("development permits eval but never arbitrary inline scripts",()=>{
  const csp=renderCsp(randomBytes(24).toString("base64"),{development:true});
  assert(csp.includes("'unsafe-eval'"));assert(!csp.split("; ").find(x=>x.startsWith("script-src ")).includes("unsafe-inline"));
});
