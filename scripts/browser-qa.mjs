// Runs against a local production build ONLY. All API/Horizon requests are
// intercepted; generated keys and OTP are test fixtures, never real money.
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import * as Stellar from "@stellar/stellar-sdk";
const base = process.env.QA_BASE_URL || "http://127.0.0.1:3211";
assert.match(base, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
const key = Stellar.Keypair.random(), recipient = Stellar.Keypair.random(), issuer = Stellar.Keypair.random().publicKey();
const wallet = key.publicKey(), dest = recipient.publicKey();
const hash = "a".repeat(64);
const claim = { id:"sample01", sender:wallet, destination:dest, contact:"recipient@example.test", amount:"30", asset:"USDC", issuer, status:"waiting", canCancel:false, emailStatus:"failed", route:"claimable", network:"testnet", createdAt:"2026-12-21T10:00:00Z", expiresAt:"2099-12-31T10:00:00Z", createTx:hash };
const testRows = [claim,{...claim,id:"sample02",contact:"other@example.test",amount:"5",asset:"XLM",status:"landed",canCancel:false,route:"direct",createTx:"b".repeat(64)},{...claim,id:"live001",network:"mainnet",contact:"live-only@example.test",amount:"999"}];
const errors=[], failures=[], requests=[], submissions=[], widths=[320,360,390,414,768,1024,1280,1440,1920];
const journals=new Map();
let databaseReady=true, recordingBlocked=false,broadcasts=0,recipientState="ready",managedReview=false;
let keyCreated=false, revoked=false, deny=false, omitEmail=false, otpSent=false, verified=false;
const browser = await chromium.launch({headless:true, executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,args:["--no-sandbox","--disable-dev-shm-usage","--disable-gpu","--no-zygote"]});
const context = await browser.newContext({viewport:{width:390,height:844}});
let approvalGate = null;
await context.exposeFunction("__qaSign", async (xdr,passphrase) => {
  if (approvalGate) await approvalGate;
  if (deny) throw Error("Approval cancelled. Nothing was sent.");
  const tx=Stellar.TransactionBuilder.fromXDR(xdr,passphrase); tx.sign(key); return tx.toXDR();
});
await context.addInitScript(({wallet}) => {
  localStorage.setItem("sa-wallet",wallet); localStorage.setItem("sa-wallet-kind","xbull");
  if (!sessionStorage.getItem("qa-mode-initialized")) { localStorage.setItem("sa-mode","test"); sessionStorage.setItem("qa-mode-initialized","1"); }
  sessionStorage.setItem("anyway-owner-token:"+wallet,JSON.stringify({session:true,expiresAt:"2099-01-01"}));
  Object.defineProperty(navigator,"share",{configurable:true,value:async()=>{}});
  window.xBullSDK={connect:async()=>{},getPublicKey:async()=>wallet,signXDR:(xdr,options)=>window.__qaSign(xdr,options.network)};
},{wallet});
const fulfill=async(route,obj,status=200)=>route.fulfill({status,contentType:"application/json",headers:{"access-control-allow-origin":"*"},body:JSON.stringify(obj)});
async function routeFixture(route) {
  const req=route.request(), url=new URL(req.url()), path=url.pathname;
  if (req.method()==="OPTIONS") return route.fulfill({status:204,headers:{"access-control-allow-origin":"*","access-control-allow-methods":"GET,POST,OPTIONS","access-control-allow-headers":"*"}});
  if (url.origin===base && !path.startsWith("/api/")) return route.continue();
  let body={}; try { body=req.postDataJSON?.() || {}; } catch {}
  requests.push([url.hostname,path,req.method(),body.action||""]);
  if (url.origin===base) {
    if(path==="/api/market-rates")return fulfill(route,{rates:{xlmUsd:0.1,usdcUsd:1,fx:{USD:1,NGN:1500,EUR:0.9}}});
    if(path==="/api/health")return fulfill(route,{status:databaseReady?"ok":"migration-required"},databaseReady?200:503);
    if(path==="/api/address-claims")return fulfill(route,{claims:[]});
    if(path==="/api/transfer-intents"){
      if(body.action==="escrow-prepare"){assert.equal(body.network,"testnet");return fulfill(route,managedReview?{destination:dest,ticket:"managed-v1:fixture",memoHash:"c".repeat(64),activationDeposit:"1.50007",claimFeeAllowance:"0.00007"}:{destination:dest,ticket:"opaque-test-ticket"});}
      if(body.action==="prepare"){if(body.payload.record.route==="claimable"){assert.equal(body.payload.escrowTicket,"opaque-test-ticket");assert(!body.payload.escrowSecret);}journals.set(body.payload.record.id,body.payload);return fulfill(route,{id:body.payload.record.id,hash});}
      if(recordingBlocked)return fulfill(route,{pending:true},202);
      const payload=journals.get(body.id);if(!payload)return fulfill(route,{error:"not found"},404);
      const send={...payload.record,createTx:hash,emailStatus:omitEmail?"failed":"sent"};submissions.push(send);
      return fulfill(route,{send,claimLink:send.route==="claimable"?"/claim/"+send.id+"#fixture-token":""});
    }
    if (path==="/api/sends" && req.method()==="GET") return fulfill(route,{sends:(url.searchParams.has("cursor")?[{...claim,id:"sample03",contact:"third@example.test"}]:testRows).filter(r=>!url.searchParams.has("status")||r.status===url.searchParams.get("status")),issuer,emailConfigured:true,webhooks:[],nextCursor:url.searchParams.has("cursor")?null:"fixture-next"});
    if(path==="/api/check")return fulfill(route,{accountExists:true,hasTrustline:true,route:"direct",usdcBalance:"100",xlmBalance:"100"});
    if (path==="/api/sends" && req.method()==="POST") { submissions.push(body.record); return fulfill(route,{send:{...body.record,emailStatus:omitEmail?"failed":"sent"}}); }
    if (path==="/api/sends/sample01"){
      if (body.action==="resend"){const proof=Stellar.TransactionBuilder.fromXDR(body.proofXdr,Stellar.Networks.TESTNET);assert.equal(proof.source,wallet);assert.equal(proof.operations[0].name,"sa-action");return fulfill(route,{send:{...claim,status:"waiting",canCancel:false}});}
      return fulfill(route,{send:claim});
    }
    if (path==="/api/sends/missing-claim") return fulfill(route,{error:"not found"},404);
    if (path==="/api/sends/expired01") return fulfill(route,{send:{...claim,id:"expired01",expiresAt:"2000-01-01"}});
    if (path==="/api/receipt/sample01") return fulfill(route,{receipt:{title:"Waiting for recipient",...claim,from:wallet,to:"recipient@example.test",txHash:hash}});
    if (path.startsWith("/api/receipt/")) {
      const id=path.split("/").at(-1);
      const send=submissions.find(s=>s.id===id);
      if(send)return fulfill(route,{receipt:{...send,kind:"send",from:wallet,to:send.contact}});
      if(id==="tx-"+hash)return fulfill(route,{receipt:{kind:"swap",network:"testnet",status:"done",amount:"19.9",asset:"XLM"}});
      return fulfill(route,{error:"not found"},404);
    }
    if (path==="/api/receivers")return fulfill(route,{receivers:[{key:"recipient@example.test",contact:"recipient@example.test",count:1,waiting:1,last:claim.createdAt,totals:{USDC:30}}],nextOffset:null});
    if (path==="/api/activity") return fulfill(route,{activity:[]});
    if (path==="/api/sponsor") return fulfill(route,body.action==="status"?{available:false}:{ready:true});
    if (path==="/api/wallet-link") return fulfill(route,{hasBackup:false});
    if (path==="/api/claim") {
      if(body.action==="otp-send"){otpSent=true;return fulfill(route,{ok:true});}
      if(body.action==="otp-verify"){if(!otpSent||body.code!=="135790")return fulfill(route,{error:"Incorrect code"},400);verified=true;return fulfill(route,{ok:true});}
      if(body.action==="execute"){assert(verified);return fulfill(route,{hash});}
    }
    if (path==="/api/keys") {
      if(body.action==="revoke"){revoked=true;return fulfill(route,{ok:true});}
      if(req.method()==="POST"){keyCreated=true;return fulfill(route,{secret:"fixture-key-shown-once"});}
      return fulfill(route,{keys:keyCreated?[{id:"fixture",name:"QA",prefix:"fixture",revokedAt:revoked?"2026-12-24":null}]:[]});
    }
    if (path==="/api/dev-config") return fulfill(route,{config:{},ok:true});
    return fulfill(route,{ok:true});
  }
  if (/^horizon(-testnet)?\.stellar\.org$/.test(url.hostname)) {
    if (path.startsWith("/accounts/") && !path.endsWith("/operations")) {
      const account=path.split("/")[2];
      if(account===dest&&recipientState==="inactive")return fulfill(route,{type:"not_found",status:404},404);
      if(account===dest&&recipientState==="no-trust")return fulfill(route,{id:account,account_id:account,sequence:"100",balances:[{asset_type:"native",balance:"100.0000000"}],data:{},_links:{}});
      return fulfill(route,{id:account,account_id:account,sequence:"100",balances:[{asset_type:"native",balance:"100.0000000",selling_liabilities:"0"},{asset_type:"credit_alphanum4",asset_code:"USDC",asset_issuer:issuer,balance:"100.0000000",selling_liabilities:"0"}],subentry_count:1,num_sponsoring:0,num_sponsored:0,data:{},data_attr:{},_links:{}});
    }
    if (path==="/ledgers") return fulfill(route,{_embedded:{records:[{base_reserve_in_stroops:5000000}]}});
    if (path==="/paths/strict-send") return fulfill(route,{_embedded:{records:[{destination_amount:"20.0000000",path:[]}]}});
    if (path==="/transactions" && req.method()==="POST"){broadcasts++;return fulfill(route,{hash,successful:true,result_xdr:""});}
    if (path.endsWith("/operations")) return fulfill(route,{_embedded:{records:path.startsWith("/transactions/")?[{type:"path_payment_strict_send",amount:"19.9"}]:[]}});
    return fulfill(route,{_embedded:{records:[]}});
  }
  return route.abort(); // Never allow a real provider request.
}
await context.route("**/*",routeFixture);
const page=await context.newPage();
page.on("pageerror",e=>errors.push(e.message));
page.setDefaultTimeout(7000);
async function open(path) { const r=await page.goto(base+path,{waitUntil:"domcontentloaded"}); assert(r?.ok(),path); await page.waitForTimeout(350); }
async function check(label,fn){try{await fn();console.log("PASS",label)}catch(e){failures.push(label+": "+e.message);console.log("FAIL",label,e.message, "\nPAGE:",(await page.locator("body").innerText().catch(()=>"")).slice(-1600))}}
const routes=["/","/pricing","/docs","/blog","/blog/cash-out","/blog/network-fees","/blog/get-xlm","/blog/wallet-keys","/blog/back-up-wallet","/blog/wallet-security","/blog/email-payments","/blog/send-money","/blog/receive-money","/blog/swap-assets","/privacy","/terms","/wallet","/wallet/smart","/wallet/send","/wallet/receive","/wallet/receive-address","/wallet/receive-request","/wallet/receive-setup","/wallet/receive-incoming","/wallet/swap","/wallet/activity","/wallet/settings","/wallet/claim","/wallet?tab=more","/send","/claim/sample01#fixture-token","/claim/expired01#fixture-token","/receipt/sample01","/receipt/missing1","/developers","/developers/keys","/developers/transactions","/developers/receivers","/developers/webhooks","/developers/settings","/developers/api-test","/dashboard","/dashboard/balances","/dashboard/developers","/dashboard/receivers","/dashboard/settings","/dashboard/transactions","/dashboard/wallet","/dashboard/webhooks"];
let examined=0;
try {
  if (!process.env.QA_AUTH_ONLY) {
  await check("production CSP enforces nonce-based script execution",async()=>{
    const first=await page.goto(base+"/wallet",{waitUntil:"domcontentloaded"});
    const csp=first?.headers()["content-security-policy"]||"";
    const scripts=csp.split("; ").find(x=>x.startsWith("script-src "))||"";
    assert.match(scripts,/'nonce-[A-Za-z0-9+/]{32}'/);assert(!scripts.includes("unsafe-inline"));assert(!scripts.includes("unsafe-eval"));
    // DevTools evaluate itself is privileged and can bypass CSP; inject into
    // the network-delivered HTML instead, exercising normal parser execution.
    await page.route(base+"/wallet?csp-injection-qa=1",async route=>{
      const response=await route.fetch();
      const html=await response.text();
      assert(html.includes("</head>"));
      await route.fulfill({response,body:html.replace("</head>","<script>window.__qaInjectedScript=true</script></head>")});
    },{times:1});
    const attack=await page.goto(base+"/wallet?csp-injection-qa=1",{waitUntil:"domcontentloaded"});
    assert.match(attack?.headers()["content-security-policy"]||"",/'nonce-[A-Za-z0-9+/]{32}'/);
    assert.equal(await page.evaluate(()=>Boolean(window.__qaInjectedScript)),false,"unnonced parser-injected script must not execute");
    const second=await page.goto(base+"/wallet",{waitUntil:"domcontentloaded"});
    assert.notEqual(second?.headers()["content-security-policy"],csp,"nonce must change with each full render");
    await page.getByRole("heading",{name:"Assets",exact:true}).waitFor();
  });
  await check("blog navigation and contextual cash-out links",async()=>{
    await open("/blog");await page.getByRole("heading",{name:"Blog",exact:true}).waitFor();
    await page.getByRole("link",{name:/How to turn USDC or XLM into cash/}).click();
    await page.getByRole("heading",{name:"How to turn USDC or XLM into cash"}).waitFor();
    await page.getByRole("link",{name:"network fee and any required account reserve"}).click();
    await page.getByRole("heading",{name:"Why do I need XLM to send or swap?"}).waitFor();
    await page.getByRole("link",{name:/Get a small amount of XLM on Stellar/}).click();
    await page.getByRole("heading",{name:"How to get XLM and fund your wallet"}).waitFor();
  });
  await check("home guides are discoverable, controllable and do not replace wallet actions",async()=>{
    await page.emulateMedia({reducedMotion:"reduce"});
    for(const width of [320,390,1440]){
      await page.setViewportSize({width,height:844});await open("/wallet");
      const guides=page.getByRole("region",{name:"Wallet guides"});
      const first=guides.getByRole("link",{name:"Turn crypto into cash: read guide"});
      await first.waitFor();
      const balance=await page.locator(".wallet-balance-card").boundingBox(),strip=await guides.boundingBox();
      assert(balance&&strip&&strip.y>=balance.y+balance.height+16,"guide touches balance: "+width);
      assert.equal(await page.locator(".wallet-cashout").count(),0);
      assert.equal(await page.locator(".wallet-actions button").count(),4);
      await guides.getByRole("button",{name:"Get XLM for your wallet",exact:true}).click();
      await guides.getByRole("button",{name:"Get XLM for your wallet",exact:true}).and(guides.locator('[aria-current="true"]')).waitFor();
      await guides.getByRole("button",{name:"Keep your wallet safe",exact:true}).click();
      await guides.getByRole("button",{name:"Keep your wallet safe",exact:true}).and(guides.locator('[aria-current="true"]')).waitFor();
      await guides.getByRole("button",{name:"Turn crypto into cash",exact:true}).click();
      await guides.getByRole("button",{name:"Turn crypto into cash",exact:true}).and(guides.locator('[aria-current="true"]')).waitFor();
      await first.click();await page.waitForURL("**/blog/cash-out");
      await page.getByRole("heading",{name:"Option 1: Withdraw to your bank using an exchange"}).waitFor();
      assert.equal(await page.getByRole("link",{name:"Kraken",exact:true}).getAttribute("href"),"https://www.kraken.com/");
      assert.equal(await page.getByRole("link",{name:"LOBSTR",exact:true}).getAttribute("href"),"https://lobstr.co/");
      assert(await page.locator(".guide-steps li").count()>=10);
    }
    await page.emulateMedia({reducedMotion:"no-preference"});
    await page.setViewportSize({width:390,height:844});await page.mouse.move(0,0);await open("/wallet");
    const guide=page.getByRole("region",{name:"Wallet guides"});
    const firstDot=guide.getByRole("button",{name:"Turn crypto into cash",exact:true});
    const secondDot=guide.getByRole("button",{name:"Get XLM for your wallet",exact:true});
    assert.equal(await guide.locator(".home-guide-pause").count(),0);
    await secondDot.and(guide.locator('[aria-current="true"]')).waitFor({timeout:13000});
    await guide.hover();
    await page.waitForTimeout(9000);
    assert.equal(await secondDot.getAttribute("aria-current"),"true","rotation should pause on hover");
    await firstDot.click();
    await firstDot.and(guide.locator('[aria-current="true"]')).waitFor();
    await guide.locator(".home-guide-track").evaluate(el=>el.scrollLeft=el.scrollWidth-el.clientWidth);
    await guide.getByRole("button",{name:"Keep your wallet safe",exact:true}).and(guide.locator('[aria-current="true"]')).waitFor();
  });
  await check("wallet loading, unavailable, empty and retry states",async()=>{
    const sends=base+"/api/sends**";
    const horizonAccount="https://horizon-testnet.stellar.org/accounts/"+wallet;
    const apiActivity=base+"/api/activity**";
    let finishLoad;
    const loading=new Promise(resolve=>{finishLoad=resolve;});
    const accountHandler=async route=>{await loading;return fulfill(route,{error:"Unavailable"},503);};
    const emptySends=route=>fulfill(route,{sends:[],issuer,nextCursor:null});
    const failedActivity=route=>fulfill(route,{error:"Unavailable"},503);
    await page.route(sends,emptySends);await page.route(horizonAccount,accountHandler);await page.route(apiActivity,failedActivity);
    try{
      await open("/wallet");
      await page.getByLabel("Loading balance",{exact:true}).waitFor();finishLoad();
      await page.locator(".balance-number").filter({hasText:"Unavailable"}).waitFor();
      await page.getByText("Activity may be incomplete.").waitFor();
      await page.unroute(horizonAccount,accountHandler);await page.unroute(apiActivity,failedActivity);
      await page.getByRole("button",{name:"Retry balance"}).click();
      await page.locator(".wallet-asset-values").first().getByText("100.00 USDC",{exact:true}).waitFor();
      await page.getByRole("button",{name:"Retry",exact:true}).click();
      await page.getByText("No activity yet.",{exact:true}).waitFor();
    }finally{finishLoad();await page.unroute(sends,emptySends);await page.unroute(horizonAccount,accountHandler);await page.unroute(apiActivity,failedActivity);}
  });
  await check("dark home sections use transparent backgrounds",async()=>{
    await open("/wallet");await page.getByRole("heading",{name:"Assets",exact:true}).waitFor();
    await page.evaluate(()=>{localStorage.setItem("anyway-theme","dark");document.documentElement.dataset.theme="dark";window.dispatchEvent(new Event("anyway-theme"));});
    for(const width of [390,768,1024,1440]){
      await page.setViewportSize({width,height:844});
      const backgrounds=await page.locator(".wallet-home .wallet-section").evaluateAll(nodes=>nodes.map(n=>getComputedStyle(n).backgroundColor));
      assert(backgrounds.length>=2);assert(backgrounds.every(color=>color==="rgba(0, 0, 0, 0)"));
    }
    await page.evaluate(()=>{localStorage.setItem("anyway-theme","light");document.documentElement.dataset.theme="light";window.dispatchEvent(new Event("anyway-theme"));});
  });
  await check("branded missing route",async()=>{
    const response=await page.goto(base+"/qa-page-not-found");
    assert.equal(response.status(),404);
    await page.getByRole("heading",{name:"Page not found"}).waitFor();
    await page.getByRole("link",{name:"Back to home"}).waitFor();
  });

  for (const path of (process.env.QA_FLOWS_ONLY ? [] : routes)) {
    await check("layout "+path,async()=>{
      await open(path);
      await page.waitForFunction(()=>document.body.innerText.trim().length>30&&!document.body.innerText.includes("Checking your saved session."),{},{timeout:15000});
      assert((await page.locator("body").innerText()).trim().length>30,"empty page");
      if(path.startsWith("/wallet")&&path!=="/wallet") assert(!await page.getByRole("heading",{name:"Sign in",exact:true}).isVisible(),"unexpected sign-in");
      const overflow=[];
      for(const theme of ["light","dark"]){
        await page.evaluate(t=>{localStorage.setItem("anyway-theme",t);document.documentElement.dataset.theme=t;window.dispatchEvent(new Event("anyway-theme"));},theme);
        for(const width of widths){
          await page.setViewportSize({width,height:width<768?844:1000});
          const result=await page.evaluate(()=>({w:innerWidth,scroll:document.documentElement.scrollWidth,body:document.body.scrollWidth,offenders:[...document.querySelectorAll("body *")].filter(e=>e.getBoundingClientRect().right>innerWidth+3&&getComputedStyle(e).position!=="fixed"&&!e.closest(".table-scroll,pre,.tabs")).slice(0,3).map(e=>e.tagName+"."+String(e.className).slice(0,55))}));
          examined++;
          if (process.env.QA_SCREENSHOT_DIR && [390,1440].includes(width)) {
            await page.waitForTimeout(220);
            await mkdir(process.env.QA_SCREENSHOT_DIR,{recursive:true});
            await page.screenshot({path:process.env.QA_SCREENSHOT_DIR+"/"+(path.replace(/[^a-z0-9]+/gi,"-")||"home")+"-"+theme+"-"+width+".png",fullPage:true});
          }
          if(result.scroll>width+2 || result.body>width+2) overflow.push({theme,width,...result});
        }
      }
      assert.equal(overflow.length,0,JSON.stringify(overflow.slice(0,4)));
    });
  }
  await page.setViewportSize({width:390,height:844});
  await check("new wallet defaults live; network confirmation, cancel and persistent Test mode",async()=>{
    await page.evaluate(()=>localStorage.removeItem("sa-mode"));
    await open("/wallet/settings");
    await page.getByRole("button",{name:"Advanced",exact:true}).click();
    await page.getByText("Off",{exact:true}).waitFor();
    await page.getByRole("button",{name:"Switch to Test mode",exact:true}).click();
    const dialog=page.getByRole("dialog");await dialog.waitFor();
    await dialog.getByRole("button",{name:"Cancel",exact:true}).click();
    assert.equal(await page.evaluate(()=>localStorage.getItem("sa-mode")),null);
    await page.getByRole("button",{name:"Switch to Test mode",exact:true}).click();
    await dialog.getByRole("button",{name:"Switch to Test mode",exact:true}).click();
    assert.equal(await page.evaluate(()=>localStorage.getItem("sa-mode")),"test");
    await page.getByRole("button",{name:"Switch to Live mode",exact:true}).click();
    await dialog.getByText(/separate/).waitFor();
    await dialog.getByRole("button",{name:"Cancel",exact:true}).click();
    await open("/wallet/settings");
    await page.getByRole("button",{name:"Advanced",exact:true}).click();
    await page.getByText("On · test assets only",{exact:true}).waitFor();
  });
  await check("quiet wallet action palette and accessible form focus",async()=>{
    for(const theme of ["light","dark"]){
      await page.setViewportSize({width:390,height:844});
      await open("/wallet/send");
      await page.evaluate(t=>{localStorage.setItem("anyway-theme",t);document.documentElement.dataset.theme=t;window.dispatchEvent(new Event("anyway-theme"));},theme);
      const field=page.locator("#send-amount");
      await field.waitFor({state:"visible"});
      // CSS theme transitions must finish before comparing computed colors.
      await page.waitForTimeout(400);
      const background=await field.evaluate(e=>getComputedStyle(e).backgroundColor);
      const initialBorder=await field.evaluate(e=>getComputedStyle(e).borderColor);
      await field.click();
      await page.waitForTimeout(180);
      const focused=await field.evaluate(e=>({background:getComputedStyle(e).backgroundColor,border:getComputedStyle(e).borderColor,shadow:getComputedStyle(e).boxShadow,outline:getComputedStyle(e).outlineStyle}));
      assert.equal(focused.background,background);
      assert.equal(focused.border,initialBorder,"no extra pointer focus border");
      assert.equal(focused.outline,"none");assert.equal(focused.shadow,"none");
      await page.keyboard.press("Shift+Tab");await page.keyboard.press("Tab");
      assert(await field.evaluate(e=>e===document.activeElement));
      await page.waitForTimeout(180);
      const keyboard=await field.evaluate(e=>({border:getComputedStyle(e).borderColor,shadow:getComputedStyle(e).boxShadow}));
      assert.notEqual(keyboard.border,initialBorder,"keyboard focus must remain visible");
      assert(keyboard.shadow.includes("inset"),"no outer focus glow");
      if(theme==="dark"){
        const contrast=async locator=>locator.evaluate(e=>{
          const rgb=c=>c.match(/\d+(?:\.\d+)?/g).slice(0,3).map(Number);
          const lum=c=>rgb(c).map(x=>x/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((n,x,i)=>n+x*[.2126,.7152,.0722][i],0);
          const cs=getComputedStyle(e),a=lum(cs.color),b=lum(cs.backgroundColor);
          return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
        });
        await open("/wallet/settings");
        const selected=page.getByRole("button",{name:"General",exact:true});await selected.click();
        assert(await contrast(selected)>=4.5,"selected dark settings tab contrast");
        assert.equal(await selected.evaluate(e=>getComputedStyle(e).outlineStyle),"none","no click outline");
        await open("/claim/sample01#fixture-token");
        const testBadge=page.locator(".claim-top .testnet-tag");await testBadge.waitFor();
        assert(await contrast(testBadge)>=4.5,"dark claim warning contrast");
      }
      await open("/wallet");
      await page.mouse.move(1,1);
      await page.waitForTimeout(400);
      const icons=page.locator(".wallet-actions button>span");
      assert.equal(await icons.count(),4);
      const colors=await icons.evaluateAll(nodes=>nodes.map(e=>getComputedStyle(e).backgroundColor));
      assert(colors.every(color=>color===background),"action icons must share the input surface");
      await page.locator(".wallet-actions button").first().hover();
      await page.waitForTimeout(180);
      assert.notEqual(await icons.first().evaluate(e=>getComputedStyle(e).backgroundColor),background,"subtle hover feedback");
    }
    await page.evaluate(()=>{localStorage.setItem("anyway-theme","light");document.documentElement.dataset.theme="light";window.dispatchEvent(new Event("anyway-theme"));});
  });
  await check("tablet navigation, unified activity and readable modal actions",async()=>{
    for(const width of [320,390,768,900,1024,1280]){
      await page.setViewportSize({width,height:844});
      await open("/wallet/activity");
      await page.locator(width<768?".wallet-bottom-nav":".wallet-side").waitFor({state:"visible"});
      assert.equal(await page.locator(".wallet-bottom-nav").isVisible(),width<768,"bottom navigation visibility: "+width);
      assert.equal(await page.locator(".wallet-side").isVisible(),width>=768,"side navigation visibility: "+width);
      const filter=page.getByLabel("Filter activity",{exact:true});
      assert.match(await filter.innerText(),/All activity/);
      assert.equal(await page.getByLabel("Search loaded activity").count(),0);
      await page.getByRole("button",{name:"Search activity",exact:true}).click();
      const search=page.getByLabel("Search loaded activity");
      await search.fill("no-match-for-activity");
      await page.getByText("No activity to show.",{exact:true}).waitFor();
      await page.getByRole("button",{name:"Close search",exact:true}).click();
      assert.equal(await search.count(),0);
      await filter.click();await page.getByRole("dialog",{name:"Filter activity"}).getByRole("button",{name:"Swaps",exact:true}).click();
      await page.getByText("No activity to show.",{exact:true}).waitFor();
      await filter.click();await page.getByRole("dialog",{name:"Filter activity"}).getByRole("button",{name:"All activity",exact:true}).click();
      const row=page.locator(".activity-row").filter({hasText:"recipient@example.test"}).first();
      await row.waitFor();assert.equal(await row.locator("svg").count(),1);
      await row.click();
      const drawer=page.getByRole("dialog",{name:"Transaction details"});
      await drawer.getByText("Manage transfer",{exact:true}).waitFor();
      await drawer.getByText("Not delivered",{exact:true}).waitFor();
      await drawer.getByRole("button",{name:"Resend claim link"}).waitFor();
      assert.equal(await drawer.getByRole("button",{name:"Cancel and return funds"}).count(),0);
      assert.equal(await drawer.getByText("Change recipient email",{exact:true}).count(),0);
      const share=drawer.getByRole("link",{name:"View receipt",exact:true});
      await share.scrollIntoViewIfNeeded();
      const rect=await share.boundingBox();
      assert(rect&&rect.width>=100&&rect.height<=100,"receipt action crushed: "+width);
      const visible=await share.evaluate(e=>{const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));});
      assert(visible,"drawer under navigation: "+width);
      await drawer.getByRole("button",{name:"Close",exact:true}).click();
      await drawer.waitFor({state:"detached"});
      await open("/wallet/settings");
      await page.getByRole("button",{name:"General",exact:true}).waitFor();
      await page.getByText("Balance visibility",{exact:true}).waitFor();
      await open("/wallet/send");
      const gap=await page.locator(".wallet-panel").evaluate(e=>{const r=e.getBoundingClientRect(),p=e.parentElement.getBoundingClientRect();return Math.abs((r.left-p.left)-(p.right-r.right));});
      assert(gap<3,"send panel not centered: "+width);
    }
    await page.setViewportSize({width:390,height:844});await open("/wallet/activity");
    await page.locator(".activity-row").filter({hasText:"other@example.test"}).click();
    assert.equal(await page.getByRole("button",{name:"Cancel and return funds"}).count(),0);
    await page.getByRole("button",{name:"Close",exact:true}).click();
    await page.locator(".activity-row").filter({hasText:"recipient@example.test"}).first().click();
    assert.equal(await page.getByRole("button",{name:"Cancel and return funds"}).count(),0);
    assert.equal(await page.getByText("Change recipient email",{exact:true}).count(),0);
    await page.getByText("The recipient is fixed.",{exact:false}).waitFor();
    const before=broadcasts;
    await page.getByRole("button",{name:"Resend claim link"}).click();
    await page.getByText(/Fresh claim email sent|Email not delivered/).waitFor();
    assert.equal(broadcasts,before,"sender approval must not broadcast proof");
    await page.setViewportSize({width:900,height:844});await open("/");
    await page.getByRole("button",{name:"Open menu",exact:true}).click();
    const menu=page.locator(".mobile-nav");const m=await menu.boundingBox();
    assert(m&&m.width<=380&&m.x>400,"tablet menu not anchored");
    await page.keyboard.press("Escape");await menu.waitFor({state:"detached"});
    await page.setViewportSize({width:390,height:844});
  });
  await check("connected wallet settings do not request recovery backup",async()=>{
    await open("/wallet/settings");await page.getByRole("button",{name:"Security",exact:true}).click();
    await page.getByText(/Managed by /).waitFor();
    assert.equal(await page.getByLabel("Recovery email address").count(),0);
    assert.equal(await page.getByRole("button",{name:"Save encrypted backup",exact:true}).count(),0);
    assert.equal(await page.getByRole("button",{name:"Set PIN",exact:true}).count(),0);
    assert.equal(await page.getByRole("button",{name:"Set up backup",exact:true}).count(),0);
  });
  await check("muxed wallet address and memo review preserve routing",async()=>{
    const muxed=new Stellar.MuxedAccount(new Stellar.Account(dest,"0"),"123").accountId();
    await open("/wallet/send");await page.locator("#send-amount").fill("1");await page.locator("#send-recipient").fill(muxed);
    await page.getByRole("button",{name:"Review transfer"}).click();await page.getByText("Direct to wallet",{exact:true}).waitFor();assert(await page.getByText(muxed,{exact:true}).isVisible());
    await page.getByRole("button",{name:"Edit",exact:true}).click();await page.locator("#send-recipient").fill(dest);
    await page.getByRole("button",{name:"Add memo (optional)",exact:true}).click();await page.getByRole("dialog",{name:"Transaction memo"}).getByRole("button",{name:"ID",exact:true}).click();await page.getByRole("textbox",{name:"Transaction memo",exact:true}).fill("12345");await page.getByRole("button",{name:"Done",exact:true}).click();
    await page.getByRole("button",{name:"Review transfer"}).click();await page.getByText("12345",{exact:true}).waitFor();
  });
  await check("unready address blocked before approval; no claim or broadcast",async()=>{
    const count=broadcasts;
    await open("/wallet/send");
    await page.locator("#send-amount").fill("10");
    await page.locator("#send-recipient").fill(dest);
    assert.equal(await page.getByLabel("Claim window",{exact:true}).count(),0);
    try{
      recipientState="inactive";await page.getByRole("button",{name:"Review transfer"}).click();
      await page.getByText(/This address is not active/).waitFor();
      recipientState="no-trust";await page.getByRole("button",{name:"Review transfer"}).click();
      await page.getByText(/This wallet cannot receive USDC yet/).waitFor();
      assert.equal(broadcasts,count);
      recipientState="inactive";
      await page.getByRole("button",{name:"XLM",exact:true}).click();
      await page.locator("#send-amount").fill("0.5");
      await page.getByRole("button",{name:"Review transfer"}).click();
      await page.getByText(/needs at least 1 XLM/).waitFor();
      await page.locator("#send-amount").fill("2");
      await page.getByRole("button",{name:"Review transfer"}).click();
      await page.getByText("Activate wallet with XLM",{exact:true}).waitFor();
      assert.equal(broadcasts,count);
    }finally{recipientState="ready";}
  });
  await check("wallet send validation, review, edit, sign, receipt",async()=>{
    await open("/wallet?tab=send");
    const review=page.getByRole("button",{name:"Review transfer"});
    assert(await review.isDisabled());
    await page.locator("#send-amount").fill("10");
    await page.locator("#send-recipient").fill("recipient@example.test");
    await page.locator("#send-confirm").fill("wrong@example.test");
    assert(await review.isDisabled());
    await page.locator("#send-confirm").fill("recipient@example.test");
    await review.click(); await page.getByRole("heading",{name:"Review transfer"}).waitFor();
    assert(await page.getByText("Private claim link",{exact:true}).isVisible());
    assert(await page.getByText("1 XLM (not a fee)",{exact:true}).isVisible());
    await page.getByRole("button",{name:"Edit",exact:true}).click();
    await page.locator("#send-recipient").fill(dest); await review.click();
    await page.getByText("Direct to wallet",{exact:true}).waitFor();
    deny=true; let releaseApproval;
    approvalGate=new Promise(resolve=>{releaseApproval=resolve;});
    try {
      await page.getByRole("button",{name:"Confirm and send"}).click();
      await page.locator(".flow-exclusive.flow-waiting").waitFor();
      for(const width of [320,390,768,1024,1440]){
        await page.setViewportSize({width,height:844});
        assert.equal(await page.locator(".flow-exclusive").count(),1);
        assert.equal(await page.locator("#send-amount").count(),0);
        assert.equal(await page.getByRole("button",{name:"Confirm and send"}).count(),0);
        assert.equal(await page.getByText("Approve there, then come back to this page. Keep this page open.").count(),0);
        assert.equal(await page.getByText(/Approve in xBull, then come back here/i).count(),0);
      }
      assert.equal(submissions.length,0);
      releaseApproval(); await page.getByText(/Approval (was )?cancelled/).first().waitFor();
      assert.equal(submissions.length,0);
    } finally { releaseApproval(); approvalGate=null; deny=false; await page.setViewportSize({width:390,height:844}); }
    await review.click(); await page.getByRole("button",{name:"Confirm and send"}).click();
    await page.waitForURL("**/wallet/complete/**");
    await page.getByRole("heading",{name:"Payment sent",exact:true}).waitFor();
    assert.equal(submissions.at(-1).route,"direct");
    assert.equal(await page.locator("#send-amount, .wallet-bottom-nav, .wallet-side").count(),0);
    assert.equal(new URL(page.url()).hash,"");
    for(const width of [320,390,768,1024,1440]){
      await page.setViewportSize({width,height:844});
      const card=page.locator(".transaction-complete-card");
      assert(await card.evaluate(e=>e.scrollWidth<=e.clientWidth+1),"confirmation overflow "+width);
      const done=page.getByRole("button",{name:"Done",exact:true});await done.scrollIntoViewIfNeeded();
      assert(await done.evaluate(e=>{const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}),"CTA obscured "+width);
    }
    await page.setViewportSize({width:390,height:844});
    await page.reload();await page.getByRole("heading",{name:"Payment sent",exact:true}).waitFor();
    await page.getByRole("button",{name:"Done",exact:true}).click();await page.waitForURL("**/wallet");
  });
  await check("database preflight prevents broadcast; interrupted record survives reload",async()=>{
    const initial=broadcasts;
    await open("/wallet/send");databaseReady=false;
    await page.locator("#send-amount").fill("12");
    await page.locator("#send-recipient").fill(dest);
    await page.getByRole("button",{name:"Review transfer"}).click();
    await page.getByText(/Transfer recording is unavailable/).first().waitFor();
    assert.equal(broadcasts,initial);databaseReady=true;
    await page.getByRole("button",{name:"Review transfer"}).click();
    await page.getByRole("button",{name:"Confirm and send"}).waitFor();
    recordingBlocked=true;
    await page.getByRole("button",{name:"Confirm and send"}).click();
    await page.getByText("Transfer pending confirmation",{exact:true}).waitFor({timeout:45000});
    assert.equal(broadcasts,initial+1);
    await page.reload();await page.getByRole("button",{name:"Check transfer status"}).waitFor();
    recordingBlocked=false;
    await page.getByRole("button",{name:"Check transfer status"}).click();
    await page.waitForURL("**/wallet/complete/**");await page.getByRole("heading",{name:"Payment sent",exact:true}).waitFor();
    assert.equal(broadcasts,initial+1);
  });
  await check("standalone send review and direct delivery",async()=>{
    await open("/send");
    await page.getByLabel("Amount",{exact:true}).fill("5");
    await page.getByLabel("Recipient",{exact:true}).fill(dest);
    await page.getByRole("button",{name:"Review transfer"}).click();
    await page.getByText("Direct to wallet",{exact:true}).waitFor();
    await page.getByRole("button",{name:"Confirm and send"}).click();
    await page.waitForURL("**/wallet/complete/**");await page.getByRole("heading",{name:"Payment sent",exact:true}).waitFor();
    assert.equal(await page.getByRole("button",{name:"Review transfer"}).count(),0);
  });
  await check("transfer review aligns fee labels, values and help icons",async()=>{
    managedReview=true;
    try{
      for(const theme of ["light","dark"]) for(const width of [320,390,768,1440]){
        await page.setViewportSize({width,height:844});await open("/wallet/send");
        await page.evaluate(t=>{localStorage.setItem("anyway-theme",t);document.documentElement.dataset.theme=t;window.dispatchEvent(new Event("anyway-theme"));},theme);
        await page.locator("#send-amount").fill("30");await page.locator("#send-recipient").fill("recipient@example.test");
        await page.locator("#send-confirm").fill("recipient@example.test");
        await page.getByRole("button",{name:"Review transfer"}).click();
        const review=page.getByRole("region",{name:"Review transfer"});await review.waitFor();
        await review.getByText("1.50007 XLM",{exact:true}).waitFor();await review.getByText("2 XLM (not a fee)",{exact:true}).waitFor();
        const geometry=await review.locator(".kv dt").filter({has:page.locator(".review-label-with-tip")}).evaluateAll(labels=>labels.map(label=>{
          const value=label.nextElementSibling, group=label.querySelector(".review-label-with-tip"), icon=group.querySelector("button");
          const l=label.getBoundingClientRect(),v=value.getBoundingClientRect(),g=group.getBoundingClientRect(),i=icon.getBoundingClientRect();
          return {labelRight:l.right,valueLeft:v.left,labelMiddle:(l.top+l.bottom)/2,valueMiddle:(v.top+v.bottom)/2,groupRight:g.right,iconRight:i.right,labelHeight:l.height,iconHeight:i.height};
        }));
        assert.equal(geometry.length,2);
        for(const row of geometry){assert(row.valueLeft-row.labelRight>=8,"fee columns overlap at "+width);assert(Math.abs(row.labelMiddle-row.valueMiddle)<2,"fee values not aligned at "+width);assert(row.groupRight<=row.labelRight+1&&row.iconRight<=row.groupRight+1,"info icon clipped at "+width);if(width>=1024)assert(row.labelHeight<=row.iconHeight+2,"desktop label wraps at "+width);}
        if(process.env.QA_SCREENSHOT_DIR){await mkdir(process.env.QA_SCREENSHOT_DIR,{recursive:true});await page.screenshot({path:process.env.QA_SCREENSHOT_DIR+"/transfer-review-"+theme+"-"+width+".png",fullPage:true});}
      }
    }finally{managedReview=false;await page.setViewportSize({width:390,height:844});}
  });
  await check("claimable send, email failure and share fallback",async()=>{
    await open("/wallet?tab=send"); omitEmail=true;
    await page.locator("#send-amount").fill("30");
    await page.locator("#send-recipient").fill("recipient@example.test");
    await page.locator("#send-confirm").fill("recipient@example.test");
    await page.getByRole("button",{name:"Review transfer"}).click();
    await page.getByRole("button",{name:"Confirm and send"}).click();
    await page.waitForURL("**/wallet/complete/**");
    await page.getByRole("heading",{name:"Waiting for recipient",exact:true}).waitFor();
    await page.getByRole("button",{name:"Share claim link",exact:true}).waitFor();
    assert.equal(submissions.at(-1).route,"claimable");
    assert.equal(new URL(page.url()).hash,"");
    assert.equal(await page.getByRole("button",{name:"Confirm and send"}).count(),0);
    await page.reload();
    await page.getByRole("heading",{name:"Waiting for recipient",exact:true}).waitFor();
    assert.equal(await page.getByRole("button",{name:"Share claim link",exact:true}).count(),0);
  });
  await check("claim choices and email verification at mobile, tablet and desktop in both themes",async()=>{
    for(const theme of ["light","dark"]) for(const width of [320,390,768,1440]){
      await page.setViewportSize({width,height:width<768?540:900});
      await open("/wallet");await open("/claim/sample01#fixture-token");
      await page.evaluate(t=>{localStorage.setItem("anyway-theme",t);document.documentElement.dataset.theme=t;window.dispatchEvent(new Event("anyway-theme"));},theme);
      await page.getByRole("button",{name:"Email me a code"}).click();
      const input=page.getByLabel("Email verification code");await input.fill("135790");
      await input.focus();await page.keyboard.press("Tab");
      assert.equal(await page.evaluate(()=>document.activeElement?.textContent?.trim()),"Confirm");
      await page.keyboard.press("Enter");
      const choices=page.locator(".claim-choices");await choices.waitFor();
      for (const choice of await choices.locator("button").all()) {
        const b=await choice.locator("b").boundingBox(),d=await choice.locator("span").boundingBox();
        assert(b&&d&&d.y>=b.y+b.height+4,"claim title/description overlap: "+width);
      }
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
      await choices.locator("button:not(:disabled)").first().focus();
      assert(await choices.locator("button:not(:disabled)").first().evaluate(e=>e===document.activeElement));
    }
    await page.setViewportSize({width:390,height:844});await open("/wallet");
  });
  await check("claim email OTP, incorrect then valid, paste destination",async()=>{
    await open("/claim/sample01#fixture-token");
    await page.getByRole("button",{name:"Email me a code"}).click();
    await page.getByLabel("Email verification code").fill("123456");
    await page.getByRole("button",{name:"Confirm",exact:true}).click();
    await page.getByText("Incorrect code").waitFor();
    await page.getByLabel("Email verification code").fill("135790");
    await page.getByRole("button",{name:"Confirm",exact:true}).click();
    await page.getByRole("button",{name:/Paste address/}).click();
    assert.equal(await page.locator(".claim-choices").count(),0);
    await page.getByRole("button",{name:"Change",exact:true}).click();
    await page.getByRole("button",{name:/Paste address/}).click();
    assert.equal(await page.locator(".claim-choices").count(),0);
    await page.getByLabel("Your wallet address").fill(dest);
    await page.getByRole("button",{name:"Claim 30 USDC"}).click();
    await page.getByRole("heading",{name:"Payment received",exact:true}).waitFor();
    const walletCta=page.getByRole("link",{name:"Open wallet",exact:true});
    await walletCta.waitFor();assert.equal(await walletCta.getAttribute("href"),"/wallet");
    assert.equal(await page.getByRole("button",{name:"Claim 30 USDC"}).count(),0);
  });
  await check("missing claim cannot be created from a link payload",async()=>{
    const forged=Buffer.from(JSON.stringify({...claim,id:"missing-claim",status:"waiting"})).toString("base64url");
    await open("/claim/missing-claim#fixture-token."+forged);
    await page.getByText("Payment link not found",{exact:true}).waitFor();
    assert.equal(await page.getByRole("button",{name:"Email me a code"}).count(),0);
  });
  await check("expired claim unavailable",async()=>{await open("/claim/expired01#fixture-token");await page.getByRole("heading",{name:"Claim window expired"}).waitFor();assert.equal(await page.getByRole("button",{name:"Email me a code"}).count(),0);});
  await check("swap quote and approval",async()=>{
    await open("/wallet?tab=swap");await page.getByLabel("Amount you pay").fill("10");await page.getByRole("button",{name:"Get quote"}).click();
    await page.getByRole("button",{name:"Swap USDC to XLM"}).click();await page.waitForURL("**/wallet/complete/**");await page.getByRole("heading",{name:"Swap complete",exact:true}).waitFor();
  });
  await check("API keys create, reveal, revoke confirmation",async()=>{
    await open("/developers/keys");await page.getByLabel("Key name").fill("QA");await page.getByRole("button",{name:"Create API key"}).click();await page.getByText("fixture-key-shown-once").waitFor();await page.getByRole("button",{name:"Hide key"}).click();await page.getByRole("button",{name:"Revoke",exact:true}).click();await page.getByRole("button",{name:"Keep key"}).click();assert(!revoked);await page.getByRole("button",{name:"Revoke",exact:true}).click();await page.getByRole("button",{name:"Confirm revoke"}).click();await page.getByText(/revoked/).first().waitFor();assert(revoked);
  });
  await check("receivers scoped in Test",async()=>{await open("/developers/receivers");await page.getByText("recipient@example.test",{exact:true}).waitFor();assert.equal(await page.getByText("live-only@example.test").count(),0);});
  await check("mobile wallet menu and receive QR",async()=>{
    await open("/wallet"); await page.locator(".wallet-actions").getByRole("button",{name:"Claim",exact:true}).click();
    await page.getByRole("heading",{name:"Claim a payment"}).waitFor();
    await page.locator(".wallet-bottom-nav").getByRole("button",{name:"Receive",exact:true}).click();
    await page.getByRole("button",{name:"Wallet address",exact:true}).click();
    await page.getByRole("button",{name:"Copy wallet address"}).waitFor();
    assert(await page.locator("img[alt*=QR]").count()||await page.locator(".qr").count()||await page.getByText(wallet,{exact:true}).count());
  });
  await check("developer navigation, docs menu and keyboard dismissal",async()=>{
    await open("/developers"); await page.getByRole("button",{name:"Open developer menu"}).click();
    await page.getByRole("dialog",{name:"Developer menu"}).waitFor(); await page.keyboard.press("Escape");
    assert.equal(await page.getByRole("dialog",{name:"Developer menu"}).count(),0);
    await open("/docs"); await page.getByRole("button",{name:"Open docs menu"}).click();
    await page.getByRole("dialog",{name:"API docs menu"}).getByRole("link",{name:"Quickstart"}).click();
    assert.equal(new URL(page.url()).hash,"#quickstart");
  });
  await check("short-screen overlays stay above wallet and developer navigation",async()=>{
    await page.setViewportSize({width:390,height:450});
    await open("/wallet/send");
    await page.getByRole("button",{name:"Recipients",exact:true}).click();
    const help=page.getByRole("dialog",{name:"Recipients"});
    await help.waitFor();
    const next=help.getByRole("button",{name:"Close",exact:true});
    await next.scrollIntoViewIfNeeded();
    assert(await next.evaluate(e=>{const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}),"help action obscured");
    await page.keyboard.press("Escape");
    await help.waitFor({state:"detached"});
    await open("/developers");
    await page.getByRole("button",{name:"Open developer menu"}).click();
    const menu=page.getByRole("dialog",{name:"Developer menu"});
    const link=menu.getByRole("link",{name:"API tester",exact:true});
    await link.scrollIntoViewIfNeeded();
    assert(await link.evaluate(e=>{const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}),"developer menu obscured");
    await page.keyboard.press("Escape");
    await menu.waitFor({state:"detached"});
    await page.setViewportSize({width:390,height:844});
  });
  await check("homepage draft, direct route and no auto-send",async()=>{await open("/");await page.locator("#hero-amount").fill("12");await page.locator("#hero-recipient").fill("friend@example.test");await page.getByRole("button",{name:"Continue",exact:true}).click();await page.waitForURL("**/wallet/send");assert.equal(await page.locator("#send-amount").inputValue(),"12");assert.equal(await page.locator("#send-recipient").inputValue(),"friend@example.test");assert(await page.getByRole("button",{name:"Review transfer"}).isDisabled());});
  await check("focused receive screens and action spacing",async()=>{
    for(const width of [320,390,768,1440]){
      await page.setViewportSize({width,height:844});
      await open("/wallet/receive");
      assert.equal(await page.locator("#request-amount").count(),0);
      assert.equal(await page.getByRole("button",{name:"Copy wallet address"}).count(),0);
      await page.getByRole("button",{name:"Request payment",exact:true}).click();
      await page.waitForURL("**/wallet/receive-request");
      const input=page.getByLabel("Amount",{exact:true}),share=page.getByRole("button",{name:"Share request",exact:true});
      await input.waitFor();const a=await input.boundingBox(),b=await share.boundingBox();
      assert(a&&b&&b.y-(a.y+a.height)>=12,"request button touches input: "+width);
      assert(await share.isDisabled());
      await input.fill("5");await page.getByRole("button",{name:"XLM",exact:true}).click();
      await page.getByAltText("Payment request QR code").waitFor();assert(await share.isEnabled());
      assert.equal(await page.getByRole("button",{name:"Copy wallet address"}).count(),0);
      await page.getByRole("button",{name:"‹ Receive",exact:true}).click();
      await page.getByRole("button",{name:"Wallet address",exact:true}).click();
      await page.getByRole("button",{name:"Copy wallet address"}).waitFor();
      assert.equal(await page.locator("#request-amount").count(),0);
      await page.goBack();await page.getByRole("heading",{name:"Receive",exact:true}).waitFor();
      await open("/wallet");
      await page.getByRole("heading",{name:"Assets",exact:true}).waitFor();
      const cards=await page.locator(".wallet-home").evaluate(e=>({display:getComputedStyle(e).display,gap:parseFloat(getComputedStyle(e).rowGap)}));
      assert(cards.display==="grid"&&cards.gap>=20,"home cards lack spacing");
      await open("/wallet/send");assert.equal(await page.locator(".wallet-panel details").count(),0);
      await page.getByRole("button",{name:"Recipients",exact:true}).click();
      await page.getByRole("dialog",{name:"Recipients"}).waitFor();
      await page.keyboard.press("Escape");await page.getByRole("dialog",{name:"Recipients"}).waitFor({state:"detached"});
      await open("/send");
      assert.equal(await page.locator(".app-side").count(),0);
      assert.equal(await page.locator("#standalone-note").count(),0);
      await page.getByRole("button",{name:"Add note (optional)",exact:true}).click();
      await page.getByLabel("Note",{exact:true}).fill("Fixture note");
      await page.getByRole("button",{name:"Done",exact:true}).click();
      assert(await page.getByRole("button",{name:"Edit note",exact:true}).isVisible());
      await open("/wallet/smart");
      assert.equal(await page.locator("#smart-recovery-file").count(),0);
      await page.getByRole("button",{name:"Recover from backup",exact:true}).click();
      await page.getByLabel("Recovery file",{exact:true}).waitFor();
      await open("/developers/keys");
      const keyInput=page.locator("#key-name");await keyInput.waitFor();const keyBox=await keyInput.boundingBox();assert(keyBox&&keyBox.height<=65,"API key input is oversized: "+width);
      await open("/developers/settings");
      if(width<=640){const controls=page.locator(".settings-card>.option-seg button");await controls.first().waitFor();const boxes=await controls.evaluateAll(nodes=>nodes.map(e=>({top:e.offsetTop,width:e.offsetWidth,height:e.offsetHeight})));assert(boxes.length===4&&new Set(boxes.map(e=>e.top)).size===2&&boxes.every(e=>e.width>=65&&e.height>=44),"developer settings tabs cramped: "+width);}
      await page.getByRole("button",{name:"Webhooks",exact:true}).click();
      assert.equal(await page.locator("#email-from").count(),0);await page.locator("#webhook-url").waitFor();
      await page.getByRole("button",{name:"WalletConnect",exact:true}).click();
      assert.equal(await page.locator("#webhook-url").count(),0);await page.locator("#wc-project").waitFor();
    }
    await page.setViewportSize({width:390,height:844});
  });
  await check("mobile popovers, settings, filters and receive geometry",async()=>{
    for(const width of [320,360,390,414,768,1024]){
      await page.setViewportSize({width,height:width<768?700:900});
      // The home balance intentionally has only its privacy control.
      await open("/wallet");
      const heading=page.locator(".balance-heading");
      await heading.waitFor();
      assert.equal(await heading.getByRole("button").count(),1,"unexpected balance controls at "+width);
      assert.equal(await heading.locator(".help-tip").count(),0,"removed balance info returned");
      assert(await heading.getByRole("button",{name:/^(Hide|Show) balance$/}).isVisible());

      // Address payments have no claim window or network help bubble.
      await open("/wallet/send");
      await page.locator("#send-recipient").waitFor();
      assert.equal(await page.locator(".transaction-context .help-tip").count(),0);
      await page.locator("#send-recipient").fill(dest);
      assert.equal(await page.getByRole("button",{name:"What is a claim window?"}).count(),0);
      await page.locator("#send-recipient").fill("recipient@example.test");

      // Keep testing real help popovers, not removed controls.
      const checkTip=async(name)=>{
        const tip=page.getByRole("button",{name,exact:true});
        await tip.click();
        const panel=page.locator(".help-popover-portal");
        await panel.waitFor({state:"visible"});
        const box=await panel.boundingBox();
        const height=page.viewportSize().height;
        assert(box&&box.x>=0&&box.x+box.width<=width+1&&box.y>=0&&box.y+box.height<=height+1,"popover clipped at "+width+": "+name);
        await page.keyboard.press("Escape");
        await panel.waitFor({state:"detached"});
        assert.equal(await tip.getAttribute("aria-expanded"),"false");
      };
      await checkTip("What is a claim window?");
      await open("/wallet/settings");
      await page.getByRole("button",{name:"General",exact:true}).click();
      const link=page.getByRole("link",{name:"Open developer workspace"});
      for(const action of [page.getByRole("button",{name:"Hide balance",exact:true}),page.getByRole("button",{name:"Copy",exact:true}),link]){
        const style=await action.evaluate(e=>({background:getComputedStyle(e).backgroundColor,border:getComputedStyle(e).borderTopWidth,height:e.getBoundingClientRect().height}));
        assert(style.background!=="rgba(0, 0, 0, 0)"&&parseFloat(style.border)>=1&&style.height>=44,"settings action needs visible affordance");
      }
      const parent=await link.locator("..").boundingBox(),linkBox=await link.boundingBox();
      assert(parent&&linkBox&&linkBox.x>=parent.x-1&&linkBox.x+linkBox.width<=parent.x+parent.width+1,"settings action clipped");
      await open("/wallet/receive-address");await page.locator(".receive-detail").first().waitFor();
      await checkTip("About your wallet address");
      const gap=await page.locator(".receive-detail").first().evaluate(e=>{const a=e.children[0].getBoundingClientRect(),b=e.children[1].getBoundingClientRect();return b.left-a.right;});
      assert(gap>=4,"receive label/value gap");
      await open("/developers/transactions");await page.getByRole("button",{name:"Cancelled",exact:true}).click();
      await page.getByText("Nothing here yet.",{exact:true}).waitFor();
      assert(await page.getByText("Nothing here yet.",{exact:true}).isVisible(),"empty state hidden");
      assert(requests.some(r=>r[1]==="/api/sends"&&r[2]==="GET"));
    }
    await page.setViewportSize({width:390,height:844});
  });
  await check("wallet total combines XLM and USDC; currency preference persists",async()=>{
    await open("/wallet/settings"); await page.getByRole("button",{name:"Display currency",exact:true}).click();await page.getByRole("dialog",{name:"Display currency"}).getByRole("button",{name:/^USD ·/}).click();
    await open("/wallet"); await page.locator(".balance-number").filter({hasText:"$110.00"}).waitFor();
    assert(await page.locator(".wallet-asset-values").getByText("$10.00",{exact:true}).isVisible());
    await open("/wallet/settings"); await page.getByRole("button",{name:"Display currency",exact:true}).click();await page.getByRole("dialog",{name:"Display currency"}).getByRole("button",{name:/^NGN ·/}).click();
    await open("/wallet"); await page.locator(".balance-number").filter({hasText:"₦165,000.00"}).waitFor();
    await page.getByRole("button",{name:"Hide balance"}).click();
    assert(!(await page.locator(".wallet-asset-values").allInnerTexts()).join(" ").includes("₦"));
    await page.getByRole("button",{name:"Show balance"}).click();
    await open("/wallet/settings");assert.match(await page.getByRole("button",{name:"Display currency",exact:true}).innerText(),/^NGN ·/);
    await page.getByRole("button",{name:"Display currency",exact:true}).click();await page.getByRole("dialog",{name:"Display currency"}).getByRole("button",{name:/^USD ·/}).click();
  });
  await check("balance privacy and direct activity pagination",async()=>{await open("/wallet");await page.getByRole("button",{name:"Hide balance"}).click();assert(await page.locator(".balance-number").innerText().then(t=>t.includes("••")));await page.getByRole("button",{name:"Show balance"}).click();await open("/wallet/activity");await page.getByRole("button",{name:"Load more",exact:true}).click();await page.getByText(/third@example.test/).first().waitFor();});
  await check("API tester",async()=>{await open("/developers/api-test");await page.getByLabel("Stellar address").fill(dest);await page.getByRole("button",{name:"Run request"}).click();await page.getByText("Response · HTTP 200").waitFor();});
  await check("receipt not found",async()=>{await open("/receipt/missing1");await page.getByRole("heading",{name:"Receipt not found"}).waitFor();});
  }
  await check("browser wallet create, PIN, encrypted recovery backup, restore and reopen",async()=>{
    const auth=await browser.newContext({viewport:{width:390,height:844}});
    await auth.addInitScript(()=>{Object.defineProperty(window,"PublicKeyCredential",{value:undefined,configurable:true});});
    await auth.route("**/*",routeFixture);
    let linkedWallet="",backupRecord=null,recoveryCode="";
    const backupFixture=async route=>{
      const body=route.request().postDataJSON();
      if(body.action==="code-send"){if(body.publicKey)linkedWallet=body.publicKey;return fulfill(route,{ok:true});}
      if(body.action==="code-verify"){assert.equal(body.code,"135790");return fulfill(route,{ok:true,linked:true,publicKey:linkedWallet,backup:backupRecord});}
      if(body.action==="backup-save"){
        assert.equal(body.publicKey,linkedWallet);assert(body.backup.ciphertext.startsWith("v2:"));
        assert(!JSON.stringify(body).includes(recoveryCode));
        assert(Stellar.Keypair.fromPublicKey(linkedWallet).verify(Buffer.from(JSON.stringify(["anyway-backup-v2",body.email,linkedWallet,body.issuedAt,body.backup.ciphertext,body.backup.salt,body.backup.iv,body.backup.iterations])),Buffer.from(body.signature,"base64")));
        backupRecord={...body.backup,publicKey:linkedWallet};
        return fulfill(route,{ok:true});
      }
      return fulfill(route,{hasBackup:!!backupRecord,version:backupRecord?2:0,email:"r***@example.test"});
    };
    await auth.route("**/api/wallet-link",backupFixture);
    const ap=await auth.newPage(); ap.on("pageerror",e=>errors.push(e.message)); ap.setDefaultTimeout(10000);
    try {
      await ap.goto(base+"/wallet");
      await ap.getByRole("button",{name:"Other ways to sign in"}).click();await ap.getByRole("button",{name:"Connect a wallet"}).click();
      await ap.getByRole("heading",{name:"Connect your wallet"}).waitFor();
      const options=ap.locator(".wallet-picker .wallet-card");
      await ap.waitForFunction(()=>!document.querySelector(".wallet-card[aria-busy=true]"),{},{timeout:8000});
      for(const option of await options.all()){
        const unavailable=/Not detected|Unavailable|Live only/.test(await option.innerText());
        if(unavailable)assert(await option.isDisabled());
      }
      await ap.getByRole("button",{name:"Back to sign-in options"}).click();
      await ap.getByRole("button",{name:"Use backup key"}).click();
      await ap.getByRole("heading",{name:"Restore your wallet"}).waitFor();
      assert.equal(await ap.getByLabel("Encrypted backup file").count(),0);
      await ap.getByRole("button",{name:"Back to sign-in options"}).click();
      await ap.getByRole("button",{name:"Back to sign in",exact:true}).click();
      await ap.getByRole("tab",{name:"Create wallet"}).click();
      assert.equal(await ap.getByLabel("Email address (optional)").count(),0);
      for(const theme of ["dark","light"]){
        await ap.evaluate(t=>{localStorage.setItem("anyway-theme",t);document.documentElement.dataset.theme=t;window.dispatchEvent(new Event("anyway-theme"));},theme);
        const black=ap.locator(".wallet-header-brand .logo-light"),white=ap.locator(".wallet-header-brand .logo-dark");
        assert.equal(await black.isVisible(),theme==="light");assert.equal(await white.isVisible(),theme==="dark");
      }
      await ap.getByRole("button",{name:"Create my wallet"}).click();
      const sheet=ap.getByRole("dialog");await sheet.waitFor();
      for(const theme of ["light","dark"]) for(const width of [320,390,768,1440]){
        await ap.setViewportSize({width,height:width<768?450:900});
        await ap.evaluate(t=>{localStorage.setItem("anyway-theme",t);document.documentElement.dataset.theme=t;},theme);
        const r=await sheet.boundingBox();assert(r&&r.x>=0&&r.x+r.width<=width+1&&r.y>=0&&r.y+r.height<=(width<768?450:900)+1,"PIN dialog clipped: "+width);
        const pin=ap.getByLabel("Wallet PIN",{exact:true});await pin.focus();
        const approve=await ap.getByRole("button",{name:"Set PIN and approve"}).boundingBox();assert(approve&&approve.y+approve.height<=r.y+r.height+1,"approval button clipped: "+width);
        await ap.keyboard.press("Shift+Tab");
        assert.equal(await ap.evaluate(()=>document.activeElement?.textContent?.trim()),"Set PIN and approve");
        await ap.keyboard.press("Tab");assert(await pin.evaluate(e=>e===document.activeElement));
        await pin.fill("123");await ap.getByRole("button",{name:"Set PIN and approve"}).click();
        await sheet.getByRole("alert").filter({hasText:"Use exactly 6 numbers."}).waitFor();
        assert.equal(await pin.getAttribute("aria-invalid"),"true");await pin.fill("");
      }
      await ap.setViewportSize({width:390,height:450});
      await ap.getByLabel("Wallet PIN",{exact:true}).fill("135790");
      await ap.getByLabel("Wallet PIN again",{exact:true}).fill("135790");
      await ap.getByRole("button",{name:"Set PIN and approve"}).click();
      await ap.setViewportSize({width:390,height:844});
      await ap.getByText("Recent activity").waitFor();
      // Account home renders before the asynchronous first-PIN write finishes.
      // Reload only after the wallet creation workflow has actually completed.
      await ap.getByText("Wallet created on this device. Set up your backup from Home.",{exact:true}).waitFor();
      await ap.waitForFunction(()=>new Promise(resolve=>{
        const request=indexedDB.open("send-anyway-wallet",1);
        request.onerror=()=>resolve(false);
        request.onsuccess=()=>{
          const db=request.result;
          const read=db.transaction("wallet").objectStore("wallet").get("current");
          read.onsuccess=()=>{const pinSaved=Boolean(read.result?.pinHash);db.close();resolve(pinSaved);};
          read.onerror=()=>{db.close();resolve(false);};
        };
      }),{},{timeout:10000});
      const previousAddress=await ap.evaluate(()=>localStorage.getItem("sa-wallet"));
      assert(previousAddress);
      await ap.addInitScript(()=>{
        let delayed=false;
        const open=IDBFactory.prototype.open;
        IDBFactory.prototype.open=function(...args){
          const request=open.apply(this,args);
          if(args[0]!=="send-anyway-wallet"||delayed)return request;
          delayed=true;
          return new Proxy(request,{
            get(target,prop){return Reflect.get(target,prop,target);},
            set(target,prop,value){
              if(prop==="onsuccess"){target.onsuccess=e=>setTimeout(()=>value.call(target,e),1500);return true;}
              return Reflect.set(target,prop,value,target);
            }
          });
        };
        const observer=new MutationObserver(()=>{
          if([...document.querySelectorAll("h1")].some(e=>e.textContent==="Sign in"))window.__qaSawSignIn=true;
        });
        observer.observe(document,{subtree:true,childList:true});
      });
      await ap.evaluate(()=>{localStorage.removeItem("sa-wallet");localStorage.removeItem("sa-wallet-kind");});
      await ap.reload({waitUntil:"domcontentloaded"});
      await ap.getByRole("heading",{name:"Opening your wallet"}).waitFor();
      await ap.getByText("Recent activity").waitFor();
      assert.equal(await ap.evaluate(()=>localStorage.getItem("sa-wallet")),previousAddress);
      assert.equal(await ap.evaluate(()=>!!window.__qaSawSignIn),false,"returning wallet must not flash sign in");
      await ap.reload({waitUntil:"domcontentloaded"});
      await ap.getByText("Recent activity").waitFor();
      assert.equal(await ap.evaluate(()=>!!window.__qaSawSignIn),false,"stored session must not flash sign in");

      // New wallets can browse and receive before backup but cannot initiate a send.
      await ap.locator(".wallet-bottom-nav").getByRole("button",{name:"Send",exact:true}).click();
      await ap.getByPlaceholder("0.00").fill("1");
      await ap.getByPlaceholder("Email or wallet address").fill(dest);
      await ap.getByRole("button",{name:"Review transfer",exact:true}).click();
      await ap.getByText("Complete your email backup in Settings > Security before sending or swapping.").waitFor();
      await ap.locator(".wallet-bottom-nav").getByRole("button",{name:"Home",exact:true}).click();
      await ap.getByRole("button",{name:"Set up backup"}).waitFor();
      await ap.getByRole("heading",{name:"Set up USDC",exact:true}).waitFor();
      await ap.getByRole("region",{name:"Wallet guides"}).getByRole("button",{name:"Get XLM for your wallet",exact:true}).click();
      assert(await ap.getByRole("heading",{name:"Set up USDC",exact:true}).isVisible(),"setup must stay visible while guides rotate");
      for(const width of [390,1440]){
        await ap.setViewportSize({width,height:844});
        const gaps=await ap.locator(".wallet-home").evaluate(home=>{const cards=[...home.children].filter(e=>e.classList.contains("wallet-balance-card")||e.classList.contains("wallet-backup-prompt"));return cards.slice(1).map((e,i)=>e.getBoundingClientRect().top-cards[i].getBoundingClientRect().bottom);});
        assert(gaps.every(g=>g>=20),"backup card touches adjacent container: "+width);
        if(process.env.QA_SCREENSHOT_DIR){await mkdir(process.env.QA_SCREENSHOT_DIR,{recursive:true});await ap.screenshot({path:process.env.QA_SCREENSHOT_DIR+"/wallet-backup-"+width+".png",fullPage:true});}
      }
      await ap.setViewportSize({width:390,height:844});
      await ap.getByRole("button",{name:"Set up backup"}).click();
      await ap.getByRole("dialog",{name:"Email backup"}).waitFor();
      await ap.getByText("Confirm your email",{exact:true}).waitFor();
      assert.equal(await ap.getByRole("button",{name:"Download encrypted backup",exact:true}).count(),0);
      assert.equal(await ap.getByRole("button",{name:"View private key",exact:true}).count(),0);
      await ap.getByPlaceholder("you@example.com").fill("recovery@example.test");
      await ap.getByRole("button",{name:"Email me a code",exact:true}).click();
      await ap.getByPlaceholder("6-digit code").fill("135790");
      await ap.getByRole("button",{name:"Confirm",exact:true}).click();
      await ap.getByText(/Email confirmed: recovery@example.test/).waitFor();
      await ap.getByRole("button",{name:"Save encrypted backup",exact:true}).click();
      await ap.getByLabel("Wallet PIN",{exact:true}).fill("135790");
      await ap.getByRole("button",{name:"Approve",exact:true}).click();
      const recovery=ap.getByRole("dialog",{name:"Save your recovery code"});
      await recovery.waitFor();recoveryCode=await recovery.locator(".recovery-code").innerText();
      assert.match(recoveryCode,/^(?:[a-f0-9]{4}-){7}[a-f0-9]{4}$/);
      assert(await recovery.getByRole("button",{name:"Save backup",exact:true}).isDisabled());
      await recovery.getByRole("checkbox").check();
      await recovery.getByRole("button",{name:"Save backup",exact:true}).click();
      await ap.getByLabel("Wallet PIN",{exact:true}).fill("135790");
      await ap.getByRole("button",{name:"Approve",exact:true}).click();
      await ap.getByText(/Saved for recovery@example.test/).waitFor();
      assert.equal(await ap.getByLabel("Recovery email address").count(),0);
      assert.equal(await ap.getByRole("button",{name:"Download encrypted backup",exact:true}).count(),0);
      await ap.getByRole("button",{name:"Manage backup",exact:true}).click();
      await ap.getByRole("dialog",{name:"Wallet backup"}).getByRole("button",{name:"Download encrypted backup",exact:true}).click();
      await ap.getByLabel("Wallet PIN",{exact:true}).fill("135790");
      await ap.getByRole("button",{name:"Approve",exact:true}).click();
      const fileDialog=ap.getByRole("dialog",{name:"Save your recovery code"});
      const fileCode=await fileDialog.locator(".recovery-code").innerText();
      await fileDialog.getByRole("checkbox").check();
      const download=ap.waitForEvent("download");
      await fileDialog.getByRole("button",{name:"Save backup",exact:true}).click();
      const backupDownload=await download;
      const backupPath=await backupDownload.path();
      const file=JSON.parse(await readFile(backupPath,"utf8"));
      assert.equal(file.format,"anyway-encrypted-wallet-v2");assert.equal(file.publicKey,previousAddress);
      assert(file.backup.ciphertext.startsWith("v2:"));assert(!JSON.stringify(file).includes(fileCode));
      const offline=await browser.newContext({viewport:{width:390,height:844}});
      try {
        await offline.addInitScript(()=>Object.defineProperty(window,"PublicKeyCredential",{value:undefined,configurable:true}));
        await offline.route("**/*",routeFixture);
        const op=await offline.newPage();op.setDefaultTimeout(15000);
        await op.goto(base+"/wallet");await op.getByRole("button",{name:"Other ways to sign in"}).click();await op.getByRole("button",{name:"Use backup key"}).click();await op.getByRole("button",{name:"Encrypted backup file"}).click();
        await op.getByLabel("Encrypted backup file").setInputFiles(backupPath);
        await op.getByRole("button",{name:"Import wallet"}).click();
        const restoreDialog=op.getByRole("dialog",{name:"Restore wallet"});
        await restoreDialog.locator("input").fill(fileCode);
        await restoreDialog.getByRole("button",{name:"Restore wallet"}).click();
        await op.getByText("Recent activity").waitFor();
        assert.equal(await op.evaluate(()=>localStorage.getItem("sa-wallet")),previousAddress);
      }finally{await offline.close();}
      assert(backupRecord);const original=await ap.evaluate(()=>localStorage.getItem("sa-wallet"));assert.equal(original,linkedWallet);
      const restore=await browser.newContext({viewport:{width:390,height:844}});
      try{
        await restore.addInitScript(()=>Object.defineProperty(window,"PublicKeyCredential",{value:undefined,configurable:true}));
        await restore.route("**/*",routeFixture);await restore.route("**/api/wallet-link",backupFixture);
        const rp=await restore.newPage();rp.on("pageerror",e=>errors.push(e.message));rp.setDefaultTimeout(15000);
        await rp.goto(base+"/wallet");await rp.getByRole("button",{name:"Sign in with email",exact:true}).click();await rp.getByPlaceholder("you@example.com").fill("recovery@example.test");
        await rp.getByRole("button",{name:"Email me a code",exact:true}).click();
        await rp.getByPlaceholder("6-digit code").fill("135790");assert.equal(await rp.getByPlaceholder("you@example.com").count(),0);await rp.getByRole("button",{name:"Sign in",exact:true}).click();
        const rd=rp.getByRole("dialog",{name:"Restore wallet"});await rd.locator("input").fill(recoveryCode);
        await rd.getByRole("button",{name:"Restore wallet",exact:true}).click();
        await rp.getByLabel("Wallet PIN",{exact:true}).fill("246810");
        await rp.getByLabel("Wallet PIN again",{exact:true}).fill("246810");
        await rp.getByRole("button",{name:"Set PIN and approve",exact:true}).click();
        await rp.getByText("Recent activity").waitFor();
        assert.equal(await rp.evaluate(()=>localStorage.getItem("sa-wallet")),original);
      }finally{await restore.close();}
      await ap.locator(".wallet-bottom-nav").getByRole("button",{name:"Settings",exact:true}).click();
      await ap.getByRole("heading",{name:"Settings",exact:true}).waitFor();
      await ap.locator(".settings-nav").getByRole("button",{name:"General",exact:true}).click();
      await ap.getByRole("button",{name:"Sign out"}).click();
      await ap.getByRole("button",{name:"Open my wallet"}).click();
      await ap.getByText("Recent activity").waitFor();
    } catch(e) { console.log("AUTH PAGE:",(await ap.locator("body").innerText()).slice(-1200)); throw e; } finally { await auth.close(); }
  });
}finally{await browser.close();}
console.log(JSON.stringify({layoutChecks:examined,routeCount:routes.length,failures,pageErrors:errors,recordedMockSends:submissions.length},null,2));
if(failures.length||errors.length)process.exitCode=1;

