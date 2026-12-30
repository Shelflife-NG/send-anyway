import test from "node:test";
import assert from "node:assert/strict";
import {sendAuthorityCode} from "../services/email-authority/mail.mjs";
const env={AUTHORITY_RESEND_KEY:"primary-fixture",AUTHORITY_EMAIL_FROM:"Anyway <primary@example.test>",AUTHORITY_SENDPULSE_API_KEY:"fallback-fixture",AUTHORITY_SENDPULSE_EMAIL_FROM:"Anyway <fallback@example.test>"};
const recipient="recipient@example.test",code="012345";
const success={ok:true,json:async()=>({result:true,id:"fixture"})};
test("Resend accepts OTP without calling SendPulse",async()=>{
  let calls=0;
  await sendAuthorityCode(env,recipient,code,async(url,opts)=>{
    calls++;assert.equal(url,"https://api.resend.com/emails");
    assert.equal(opts.headers.authorization,"Bearer primary-fixture");
    const body=JSON.parse(opts.body);assert.match(body.text,/012345/);assert.match(body.html,/anyway-app-icon\.png\?v=efdf0c15/);return {ok:true};
  });
  assert.equal(calls,1);
});
for(const status of [429,503,"timeout"]){
  test("SendPulse reuses the exact OTP after Resend "+status,async()=>{
    let calls=0,primary;
    await sendAuthorityCode(env,recipient,code,async(url,opts)=>{
      calls++;assert.equal(opts.redirect,"error");
      if(calls===1){primary=JSON.parse(opts.body);if(status==="timeout")throw Error("network");return {ok:false,status};}
      assert.equal(url,"https://api.sendpulse.com/smtp/emails");
      assert.equal(opts.headers.authorization,"Bearer fallback-fixture");
      const {email}=JSON.parse(opts.body);
      assert.equal(email.text,primary.text);assert.equal(email.subject,primary.subject);
      assert.deepEqual(email.to,[{email:recipient}]);assert.deepEqual(email.from,{name:"Anyway",email:"fallback@example.test"});
      assert.equal(Buffer.from(email.html,"base64").toString(),primary.html);
      assert.match(primary.html,/anyway-app-icon\.png\?v=efdf0c15/);assert.match(primary.html,/#ebd272/);
      assert.equal(primary.html.split(code).length-1,1);
      return success;
    });
    assert.equal(calls,2);
  });
}
test("recipient rejection is not bypassed by another provider",async()=>{
  let calls=0;
  await assert.rejects(sendAuthorityCode(env,recipient,code,async()=>{calls++;return {ok:false,status:422};}),/Email delivery failed/);
  assert.equal(calls,1);
});
test("missing fallback and failed or malformed provider acknowledgement fail closed",async()=>{
  await assert.rejects(sendAuthorityCode({...env,AUTHORITY_SENDPULSE_API_KEY:""},recipient,code,async()=>({ok:false,status:429})),/Email delivery failed/);
  for(const fallback of [{ok:false,status:503},{ok:true,json:async()=>({result:false})},{ok:true,json:async()=>({result:true})}]){
    let calls=0;
    await assert.rejects(sendAuthorityCode(env,recipient,code,async()=>++calls===1?{ok:false,status:429}:fallback),/Email delivery failed/);
    assert.equal(calls,2);
  }
});
