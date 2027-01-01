// Isolated browser fixture: no real money, actual installed app build.
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
const base=process.env.QA_BASE_URL||"http://127.0.0.1:3211";
assert.match(base,/^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:["--no-sandbox","--disable-dev-shm-usage"]});
const context=await browser.newContext({viewport:{width:390,height:844},locale:"en-US"});const page=await context.newPage();
let status="waiting", network="testnet"; const titles={waiting:"Waiting for recipient (not paid)",expired:"Claim window expired (not paid)",returned:"Returned to sender",claimed:"Recipient claimed payment",unverified:"Payment not verified"};
let calls=0;
await context.route("**/api/receipt/*",route=>{calls++;return route.fulfill({status:200,contentType:"application/json",body:JSON.stringify({receipt:{kind:"send",title:titles[status],status,amount:"0.0000001",asset:"USDC",network,activationDeposit:"1.50007",...(status==="claimed"?{activationUsed:"0",activationRefund:"1.50003",settlementNetworkFee:"0.00004"}:{}),from:"GABCDE…12345",to:"r***@example.test",detail:status==="waiting"?"Funds are reserved, not received.":status==="unverified"?"Do not accept this as proof of payment.":"Synthetic receipt fixture.",createdAt:"2026-12-30T08:00:00Z",checkedAt:"2026-12-30T08:01:00Z",expiresAt:"2027-01-01T08:00:00Z",txHash:"a".repeat(64)}})});});
await context.addInitScript(()=>{Object.defineProperty(navigator,"share",{configurable:true,value:async data=>{window.__sharedReceipt=data;}});});
try{
  await page.goto(base+"/receipt/receipt-fixture");
  await page.getByText("Waiting · Not paid",{exact:true}).waitFor();
  assert(await page.getByText("0.0000001",{exact:false}).isVisible());
  assert(await page.getByText("Funding transaction",{exact:true}).isVisible());
  assert.equal(await page.locator(".receipt-status-success").count(),0);
  assert.equal(await page.locator(".simplified-receipt-tools button").count(),2);
  assert.equal(await page.getByRole("button",{name:/Print/}).count(),0);
  assert(await page.getByRole("link",{name:"View on blockchain"}).isVisible());
  const downloadPromise=page.waitForEvent("download");
  await page.getByRole("button",{name:"Download image"}).click();
  const download=await downloadPromise;
  assert.equal(download.suggestedFilename(),"anyway-payment-status.png");
  await mkdir("screenshots/competitive",{recursive:true});
  await download.saveAs("screenshots/competitive/receipt-waiting-export.png");
  const image=await readFile(await download.path());
  assert.equal(image.subarray(0,8).toString("hex"),"89504e470d0a1a0a");
  assert.equal(image.readUInt32BE(16),1440);
  assert(image.readUInt32BE(20)>800);
  await page.getByRole("button",{name:"Share link"}).click();
  assert.equal(await page.evaluate(()=>window.__sharedReceipt.url),base+"/receipt/receipt-fixture");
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
  status="claimed";network="mainnet";await page.reload();await page.getByText("Claimed",{exact:true}).waitFor();
  assert(await page.getByText("Claim transaction",{exact:true}).isVisible());
  const completedDownload=page.waitForEvent("download");await page.getByRole("button",{name:"Download receipt"}).click();const completed=await completedDownload;assert.equal(completed.suggestedFilename(),"anyway-receipt.png");await completed.saveAs("screenshots/competitive/receipt-claimed-export.png");
  assert(await page.getByText("Stellar Mainnet",{exact:true}).isVisible());
  assert.equal(await page.getByText("Testnet",{exact:true}).count(),0);
  assert(await page.getByText("1.50003 XLM",{exact:true}).isVisible());
  await page.setViewportSize({width:1280,height:844});
  await page.screenshot({path:"screenshots/competitive/receipt-claimed-desktop.png",fullPage:true});
  status="unverified";await page.reload();await page.getByText("Not verified",{exact:true}).waitFor();
  assert.equal(await page.locator(".receipt-status-success").count(),0);
  assert(calls>=5);
  console.log("Receipt fixture QA passed: waiting, expired, returned, claimed, unverified; responsive fit; PNG download, share link and verification.");
}finally{await browser.close();}
