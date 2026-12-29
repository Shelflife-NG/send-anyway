// The authority owns the OTP: fallback never generates a second code or signs anything.
import {codeEmail,sendPulsePayload} from "../../lib/email-core.mjs";
const post=(fetcher,url,key,body)=>fetcher(url,{method:"POST",redirect:"error",
  headers:{authorization:"Bearer "+key,"content-type":"application/json"},
  body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});

export async function sendAuthorityCode(env,email,code,fetcher=fetch){
  if(!/^\d{6}$/.test(code))throw Error("Invalid verification code.");
  const subject="Your Anyway claim code";
  const {text,html}=codeEmail(code,"claim");
  // A timeout can mean the primary already accepted the request. Both providers
  // carry the identical code, not a new grant. Never bypass a recipient rejection.
  let response;
  try{response=await post(fetcher,"https://api.resend.com/emails",env.AUTHORITY_RESEND_KEY,
    {from:env.AUTHORITY_EMAIL_FROM,to:[email],subject,text,html});}catch{}
  if(response?.ok)return;
  if(response&&response.status!==429&&!(response.status>=500))throw Error("Email delivery failed.");
  if(!env.AUTHORITY_SENDPULSE_API_KEY||!env.AUTHORITY_SENDPULSE_EMAIL_FROM)throw Error("Email delivery failed.");
  try{
    const fallback=await post(fetcher,"https://api.sendpulse.com/smtp/emails",env.AUTHORITY_SENDPULSE_API_KEY,
      sendPulsePayload({to:email,html,text,subject},env.AUTHORITY_SENDPULSE_EMAIL_FROM));
    if(fallback.ok){
      const data=await fallback.json();
      if(data?.result===true&&typeof data.id==="string"&&data.id)return;
    }
  }catch{}
  throw Error("Email delivery failed.");
}
