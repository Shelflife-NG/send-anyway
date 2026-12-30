// Isolated browser fixture: no real money, actual installed app build.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";
const base=process.env.QA_BASE_URL||"http://127.0.0.1:3211";
assert.match(base,/^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:["--no-sandbox","--disable-dev-shm-usage"]});
const context=await browser.newContext({viewport:{width:390,height:844},locale:"en-US"});const page=await context.newPage();
let status="waiting"; const titles={waiting:"Waiting for recipient (not paid)",expired:"Claim window expired (not paid)",returned:"Returned to sender",claimed:"Recipient claimed payment",unverified:"Payment not verified"};
let calls=0;
await context.route("**/api/receipt/*",route=>{calls++;return route.fulfill({status:200,contentType:"application/json",body:JSON.stringify({receipt:{kind:"send",title:titles[status],status,amount:"0.0000001",asset:"USDC",network:"testnet",from:"GABCDE…12345",to:"r***@example.test",detail:status==="waiting"?"Funds are reserved, not received.":status==="unverified"?"Do not accept this as proof of payment.":"Synthetic receipt fixture.",createdAt:"2026-12-30T08:00:00Z",checkedAt:"2026-12-30T08:01:00Z",expiresAt:"2027-01-01T08:00:00Z",txHash:"a".repeat(64)}})});});
await context.addInitScript(()=>{window.print=()=>{window.__receiptPrinted=true;};});
try{
  await page.goto(base+"/receipt/receipt-fixture");
  await page.getByText("Waiting · Not paid",{exact:true}).waitFor();
  assert(await page.getByText("0.0000001",{exact:false}).isVisible());
  assert(await page.getByText("Funding transaction",{exact:true}).isVisible());
  assert.equal(await page.locator(".receipt-status-success").count(),0);
  await page.getByRole("button",{name:"Print or save as PDF"}).click();
  assert(await page.evaluate(()=>window.__receiptPrinted===true));
  for(const width of [320,390,768,1280]){
    await page.setViewportSize({width,height:844});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),"receipt overflow "+width);
  }
  await mkdir("screenshots/competitive",{recursive:true});
  await page.setViewportSize({width:390,height:844});
  await page.screenshot({path:"screenshots/competitive/receipt-waiting-mobile.png",fullPage:true});
  status="expired"; await page.evaluate(()=>window.dispatchEvent(new Event("focus")));
  await page.getByText("Expired · Not paid",{exact:true}).waitFor();
  status="returned"; await page.evaluate(()=>window.dispatchEvent(new Event("focus")));
  await page.getByText("Returned",{exact:true}).waitFor();
  assert(await page.getByText("Return transaction",{exact:true}).isVisible());
  assert.equal(await page.locator(".receipt-status-success").count(),0);
  status="claimed";await page.reload();await page.getByText("Claimed",{exact:true}).waitFor();
  assert(await page.getByText("Claim transaction",{exact:true}).isVisible());
  await page.setViewportSize({width:1280,height:844});
  await page.screenshot({path:"screenshots/competitive/receipt-claimed-desktop.png",fullPage:true});
  await page.pdf({path:"screenshots/competitive/receipt-fixture.pdf",format:"A4",printBackground:false});
  status="unverified";await page.reload();await page.getByText("Not verified",{exact:true}).waitFor();
  assert.equal(await page.locator(".receipt-status-success").count(),0);
  assert(calls>=5);
  console.log("Receipt fixture QA passed: waiting, expired, returned, claimed, unverified; responsive fit; print handler/PDF.");
}finally{await browser.close();}
