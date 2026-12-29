// Deploy this as a separate private service, with its own database and IAM.
// The app receives no escrow private key, KMS access token, or OTP hash.
import {createServer} from "node:http";
import {neon} from "@neondatabase/serverless";
import * as S from "@stellar/stellar-sdk";
import {equal} from "./validation.mjs";
import {signTestnetClaim} from "../../experiments/managed-signer/sign.mjs";
const env=process.env;
export {createAuthority} from "./authority.mjs";
import {createAuthority} from "./authority.mjs";
async function metadataToken(){
  const response=await fetch("http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token",{headers:{"Metadata-Flavor":"Google"},signal:AbortSignal.timeout(5000)});
  if(!response.ok)throw Error("Workload identity unavailable.");
  return (await response.json()).access_token;
}
export function start(){
  const required=["AUTHORITY_DATABASE_URL","AUTHORITY_API_TOKEN","AUTHORITY_OTP_KEY","AUTHORITY_ESCROW_PUBLIC_KEY","AUTHORITY_KMS_KEY_VERSION","AUTHORITY_RESEND_KEY","AUTHORITY_EMAIL_FROM"];
  if(required.some(k=>!env[k])||env.AUTHORITY_API_TOKEN.length<43||env.AUTHORITY_OTP_KEY.length<43||!S.StrKey.isValidEd25519PublicKey(env.AUTHORITY_ESCROW_PUBLIC_KEY))throw Error("Authority environment configuration is incomplete.");
  const chain=new S.Horizon.Server("https://horizon-testnet.stellar.org");
  const action=createAuthority({sql:neon(env.AUTHORITY_DATABASE_URL),chain,escrow:env.AUTHORITY_ESCROW_PUBLIC_KEY,issuer:env.AUTHORITY_USDC_ISSUER,secret:env.AUTHORITY_OTP_KEY,
    sendCode:async(email,code)=>{
      const response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{authorization:"Bearer "+env.AUTHORITY_RESEND_KEY,"content-type":"application/json"},
        body:JSON.stringify({from:env.AUTHORITY_EMAIL_FROM,to:[email],subject:"Your Anyway claim code",text:"Your Anyway claim code is "+code+". It expires in 10 minutes. Never share this code."}),signal:AbortSignal.timeout(10000)});
      if(!response.ok)throw Error("Email delivery failed.");
    },
    sign:async input=>signTestnetClaim(input,{keyVersion:env.AUTHORITY_KMS_KEY_VERSION,publicKey:env.AUTHORITY_ESCROW_PUBLIC_KEY,accessToken:await metadataToken()})
  });
  const server=createServer(async(req,res)=>{
    res.setHeader("Content-Type","application/json");res.setHeader("Cache-Control","no-store");
    function reply(status,data){res.writeHead(status);res.end(JSON.stringify(data));}
    if(req.method==="GET"&&req.url==="/health")return reply(200,{status:"ok",network:"testnet"});
    if(req.method!=="POST"||req.url!=="/action"||!equal(req.headers.authorization,"Bearer "+env.AUTHORITY_API_TOKEN))return reply(401,{error:"Unauthorized."});
    try{
      let raw="";for await(const chunk of req){raw+=chunk;if(raw.length>65536){reply(413,{error:"Request too large."});req.destroy();return;}}
      return reply(200,await action(JSON.parse(raw)));
    }catch(e){return reply(400,{error:"Claim authority could not confirm the operation. Check the original payment before retrying."});}
  });
  server.listen(Number(env.PORT||8080),"0.0.0.0");return server;
}
if(process.argv[1]&&import.meta.url===new URL("file://"+process.argv[1]).href)start();

