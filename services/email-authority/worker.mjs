// Fixed-network authority. Use distinct environments, DB credentials, wallets and authorization keys.
import {neon} from "@neondatabase/serverless";
import * as S from "@stellar/stellar-sdk";
import {createAuthority} from "./authority.mjs";
import {equal,tokenShape} from "./validation.mjs";
import {authorityNetwork,MAINNET_USDC_ISSUER} from "./networks.mjs";
import {privyConfig,signPrivyClaim} from "./privy-sign.mjs";

export function settings(env){
  const network=authorityNetwork(env.AUTHORITY_NETWORK);
  if(network.network==="mainnet"&&(env.AUTHORITY_MAINNET_READY!=="1"||env.AUTHORITY_USDC_ISSUER!==MAINNET_USDC_ISSUER))throw Error("Mainnet deployment not ready.");
  if(!tokenShape(env.AUTHORITY_API_TOKEN)||!tokenShape(env.AUTHORITY_OTP_KEY)||env.AUTHORITY_API_TOKEN===env.AUTHORITY_OTP_KEY||
     !env.AUTHORITY_DATABASE_URL||!env.AUTHORITY_RESEND_KEY||!env.AUTHORITY_EMAIL_FROM||
     !S.StrKey.isValidEd25519PublicKey(env.AUTHORITY_ESCROW_PUBLIC_KEY||"")||!S.StrKey.isValidEd25519PublicKey(env.AUTHORITY_USDC_ISSUER||"")||
     env.AUTHORITY_ESCROW_PUBLIC_KEY===env.AUTHORITY_USDC_ISSUER)throw Error("Authority configuration incomplete.");
  return {...privyConfig(env),...network};
}
const json=(status,data)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json","cache-control":"no-store","x-content-type-options":"nosniff"}});
async function limitedJson(request){
  if(!request.body||!request.headers.get("content-type")?.toLowerCase().startsWith("application/json"))throw Error("Invalid request.");
  const reader=request.body.getReader();
  let total=0;const chunks=[];
  try{
    for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>65536){await reader.cancel();throw Error("Request too large.");}chunks.push(value);}
  }finally{reader.releaseLock();}
  const data=JSON.parse(Buffer.concat(chunks).toString("utf8"));
  if(!data||typeof data!=="object"||Array.isArray(data))throw Error("Invalid request.");
  return data;
}
export function buildWorker({makeSql=neon,makeChain=network=>new S.Horizon.Server(network.horizon),fetcher=fetch}={}){
  return {async fetch(request,env){
    const path=new URL(request.url).pathname;
    if(request.method==="GET"&&path==="/health"){
      try{const c=settings(env);return json(200,{status:"ok",network:c.network,signer:"privy",accepting:c.network==="testnet"||env.AUTHORITY_ACCEPT_NEW==="1"});}catch{return json(503,{status:"unavailable"});}
    }
    if(request.method!=="POST"||path!=="/action"||!tokenShape(env.AUTHORITY_API_TOKEN)||!equal(request.headers.get("authorization"),"Bearer "+env.AUTHORITY_API_TOKEN))return json(401,{error:"Unauthorized."});
    try{
      const config=settings(env);
      const body=await limitedJson(request);
      const action=createAuthority({sql:makeSql(env.AUTHORITY_DATABASE_URL),chain:makeChain(config),network:config.network,allowNew:config.network==="testnet"||env.AUTHORITY_ACCEPT_NEW==="1",escrow:env.AUTHORITY_ESCROW_PUBLIC_KEY,issuer:env.AUTHORITY_USDC_ISSUER,secret:env.AUTHORITY_OTP_KEY,
        sendCode:async(email,code)=>{
          const response=await fetcher("https://api.resend.com/emails",{method:"POST",redirect:"error",
            headers:{authorization:"Bearer "+env.AUTHORITY_RESEND_KEY,"content-type":"application/json"},
            body:JSON.stringify({from:env.AUTHORITY_EMAIL_FROM,to:[email],subject:"Your Anyway claim code",text:"Your Anyway claim code is "+code+". It expires in 10 minutes. Never share this code."}),signal:AbortSignal.timeout(10000)});
          if(!response.ok)throw Error("Email delivery failed.");
        },
        sign:input=>signPrivyClaim(input,{publicKey:env.AUTHORITY_ESCROW_PUBLIC_KEY,config,network:config.network,fetcher})
      });
      return json(200,await action(body));
    }catch{return json(400,{error:"Claim authority could not confirm the operation. Check the original payment before retrying."});}
  }};
}
export default buildWorker();
