// Manual integration check. Only a local preview is permitted. The faucet,
// RPC and Stellar ledger are real Testnet; email delivery is stubbed here.
import assert from "node:assert/strict";
import {chromium} from "playwright-core";
const base=process.env.SMART_QA_URL||"http://localhost:3210";
assert.match(base,/^http:\/\/localhost:\d+$/);
const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:["--no-sandbox","--disable-dev-shm-usage","--ignore-certificate-errors","--proxy-bypass-list=localhost;127.0.0.1"],...(process.env.HTTPS_PROXY?{proxy:{server:process.env.HTTPS_PROXY,bypass:"localhost,127.0.0.1"}}:{})});
const options={protocol:"ctap2",ctap2Version:"ctap2_1",transport:"internal",hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true};
async function browserContext(){
 const context=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width:390,height:844}});
 const page=await context.newPage();
 const cdp=await context.newCDPSession(page);await cdp.send("WebAuthn.enable");
 const {authenticatorId}=await cdp.send("WebAuthn.addVirtualAuthenticator",{options});
 page.on("pageerror",error=>console.error("Page error:",error.message.slice(0,200)));
 return {context,page,cdp,authenticatorId};
}
let backup,feeAddress="";
try{
 const {context,page,cdp,authenticatorId}=await browserContext();
 page.on("request",req=>{const m=req.url().match(/horizon-testnet\.stellar\.org\/accounts\/(G[A-Z2-7]{55})/);if(m&&!feeAddress)feeAddress=m[1];});
 await context.route("**/api/smart-backup",async route=>{
   const body=route.request().postDataJSON();
   if(body.action==="code")return route.fulfill({json:{challenge:"fixture-only"}});
   assert.equal(body.code,"135790");backup=body.backup;return route.fulfill({json:{ok:true}});
 });
 await page.goto(base+"/wallet/smart",{waitUntil:"domcontentloaded",timeout:120000});
 await page.getByRole("button",{name:"Create wallet",exact:true}).click();
 await page.getByText("Wallet created. Set up recovery before sending.").waitFor({timeout:180000});
 const address=(await page.locator("p.smart-wallet-address").first().innerText()).trim();
 assert.match(address,/^C[A-Z2-7]{55}$/);console.log("Deployed",address);
 await page.getByRole("button",{name:"Get Testnet XLM"}).click();
 await page.getByText("Testnet XLM received.").waitFor({timeout:180000});console.log("Funded Testnet");
 const primary=(await cdp.send("WebAuthn.getCredentials",{authenticatorId})).credentials[0];assert(primary);
 await page.getByRole("button",{name:"Set up recovery"}).click();
 await page.getByText("Recovery passkey verified. Confirm your email and save your recovery code.").waitFor({timeout:240000});
 const secret=await page.locator("code.smart-wallet-address").innerText();
 await page.getByLabel("Backup email").fill("qa@example.test");await page.getByRole("button",{name:"Confirm your email"}).click();
 await page.getByLabel("Email code").fill("135790");await page.getByRole("button",{name:"Email encrypted backup"}).click();
 await page.getByText("Encrypted recovery file emailed. Keep your recovery code separately.").waitFor();
 assert(backup&&!JSON.stringify(backup).includes(secret));
 const creds=(await cdp.send("WebAuthn.getCredentials",{authenticatorId})).credentials;assert.equal(creds.length,2);
 // Only synthetic test credential is moved. Never export real passkey secrets.
 const recoveryCredential=creds.find(c=>c.credentialId!==primary.credentialId);assert(recoveryCredential);
 const clean=await browserContext();
 await clean.cdp.send("WebAuthn.addCredential",{authenticatorId:clean.authenticatorId,credential:recoveryCredential});
 await clean.page.goto(base+"/wallet/smart",{waitUntil:"domcontentloaded"});
 await clean.page.locator("#smart-recovery-file").setInputFiles({name:"backup.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(backup))});
 await clean.page.getByLabel("Recovery code",{exact:true}).fill(secret);
 await clean.page.getByRole("button",{name:"Recover wallet"}).click();
 await clean.page.getByText("Original wallet recovered.").or(clean.page.getByRole("alert")).first().waitFor({timeout:180000});
 if(await clean.page.getByRole("alert").count())throw Error("Restore failed: "+await clean.page.getByRole("alert").innerText());
 assert.equal((await clean.page.locator("p.smart-wallet-address").first().innerText()).trim(),address);
 assert.match(feeAddress,/^G[A-Z2-7]{55}$/);
 console.log("Recovered",address);
 await clean.page.getByLabel("Amount (XLM)").fill("0.1");await clean.page.getByLabel("Recipient's Stellar address").fill(feeAddress);
 await clean.page.getByRole("button",{name:"Review transfer"}).click();await clean.page.getByRole("button",{name:"Approve with passkey"}).click();
 await clean.page.getByText("Payment confirmed.").waitFor({timeout:180000});
 console.log("Recovered passkey paid",await clean.page.getByRole("link",{name:"View transaction on Stellar"}).getAttribute("href"));
 // Confirm a replacement before removing a previously enrolled signer.
 await clean.context.route("**/api/smart-backup",async route=>{
   const body=route.request().postDataJSON();
   if(body.action==="code")return route.fulfill({json:{challenge:"replacement-fixture-only"}});
   assert.equal(body.code,"135790");return route.fulfill({json:{ok:true}});
 });
 await clean.page.getByRole("button",{name:"Add another recovery passkey"}).click();
 await clean.page.getByText("Recovery passkey verified. Confirm your email and save your recovery code.").waitFor({timeout:240000});
 await clean.page.getByLabel("Backup email").fill("qa@example.test");await clean.page.getByRole("button",{name:"Confirm your email"}).click();
 await clean.page.getByLabel("Email code").fill("135790");await clean.page.getByRole("button",{name:"Email encrypted backup"}).click();
 await clean.page.getByText("Encrypted recovery file emailed. Keep your recovery code separately.").waitFor();
 await clean.page.locator("div").filter({hasText:/^Passkey 0Remove$/}).getByRole("button",{name:"Remove",exact:true}).click();
 await clean.page.getByRole("button",{name:"Confirm removal with passkey"}).click();
 await clean.page.getByText("Old passkey removed.").waitFor({timeout:240000});
 // Isolate the original, now-revoked synthetic authenticator. Fresh connection
 // must not succeed even if the old browser retains its original metadata.
 await cdp.send("WebAuthn.removeCredential",{authenticatorId,credentialId:recoveryCredential.credentialId});
 await page.reload({waitUntil:"domcontentloaded"});
 await page.getByRole("button",{name:"Open with passkey"}).click();
 await page.getByRole("alert").waitFor({timeout:120000});
 assert.equal(await page.getByRole("heading",{name:"Your passkey wallet"}).count(),0);
 console.log("Replacement enrolled and old primary rejected");

}finally{await browser.close();}
