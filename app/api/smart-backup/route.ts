import { NextRequest, NextResponse } from "next/server";
import { randomBytes,randomInt } from "node:crypto";
import { rateLimited,clientKey } from "@/lib/rate-limit";
import { encryptSecret,decryptSecret,hashValue,safeEqual } from "@/lib/vault";
import { consumeProof } from "@/lib/proof-use";
import { sendSigninCodeEmail } from "@/lib/email";
import { validSmartBackup } from "@/lib/smart-backup.mjs";
export const dynamic="force-dynamic";
export async function POST(req:NextRequest){
  if(process.env.VERCEL_ENV==="production")return NextResponse.json({error:"Not available."},{status:404});
  try{
    if(await rateLimited(clientKey(req,"smart-backup"),20))return NextResponse.json({error:"Too many requests."},{status:429});
    const body=await req.json(),email=String(body.email||"").trim().toLowerCase();
    if(!/^\S+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>160)throw Error();
    if(body.action==="code"){
      if(await rateLimited("smart-backup-email:"+email,3,600000))return NextResponse.json({error:"Wait before requesting another code."},{status:429});
      const code=String(randomInt(100000,1000000)),nonce=randomBytes(32).toString("hex");
      const challenge=encryptSecret(JSON.stringify({purpose:"smart-testnet-backup",email,nonce,hash:hashValue(nonce+":"+code),expires:Date.now()+600000}));
      await sendSigninCodeEmail(email,code);
      return NextResponse.json({challenge});
    }
    if(body.action!=="backup"||typeof body.challenge!=="string"||body.challenge.length>2048||!validSmartBackup(body.backup))throw Error();
    const c=JSON.parse(decryptSecret(body.challenge));
    if(c.purpose!=="smart-testnet-backup"||c.email!==email||c.expires<=Date.now()||c.expires>Date.now()+600000||await rateLimited("smart-backup-otp:"+c.nonce,6,600000)||!safeEqual(c.hash,hashValue(c.nonce+":"+String(body.code||""))))throw Error();
    if(!process.env.RESEND_API_KEY||!process.env.EMAIL_FROM)throw Error();
    if(!await consumeProof("smart-backup",c.nonce))throw Error();
    const response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{authorization:"Bearer "+process.env.RESEND_API_KEY,"content-type":"application/json","idempotency-key":"smart-backup-"+c.nonce},
      body:JSON.stringify({from:process.env.EMAIL_FROM,to:[email],subject:"Your Anyway wallet recovery file",text:"Save the attached encrypted Testnet wallet recovery file. You need the recovery code you saved and your enrolled recovery passkey. Never share your recovery code. This file alone cannot sign transactions.",attachments:[{filename:"anyway-recovery-testnet.json",content:Buffer.from(JSON.stringify(body.backup)).toString("base64")}]}),signal:AbortSignal.timeout(10000)});
    if(!response.ok)throw Error();
    return NextResponse.json({ok:true});
  }catch{return NextResponse.json({error:"Backup could not be confirmed. Check your email and code, then try again."},{status:400});}
}
