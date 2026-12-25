import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { request } from "node:https";

export function validWebhookTarget(value:string){
 try{
  const u=new URL(value);
  const h=u.hostname.toLowerCase().replace(/\.$/,"");
  return u.protocol==="https:"&&!u.username&&!u.password&&(!u.port||u.port==="443")&&!u.hash&&!isIP(h)&&!h.includes(":")&&h.includes(".")&&!/(^|\.)(localhost|local|internal|test|invalid|onion|home|lan)$/.test(h);
 }catch{return false;}
}
export function publicAddress(address:string){
 const version=isIP(address);
 if(version===6)return /^[23][0-9a-f]{0,3}:/i.test(address)&&!/^2001:(?:0|db8):/i.test(address)&&!/^2002:/i.test(address);
 if(version!==4)return false;
 const [a,b,c]=address.split(".").map(Number);
 return a>0&&a<224&&a!==10&&a!==127&&!(a===169&&b===254)&&!(a===172&&b>=16&&b<=31)&&!(a===192&&(b===168||b===0||b===88))&&!(a===100&&b>=64&&b<=127)&&!(a===198&&(b===18||b===19||b===51))&&!(a===203&&b===0&&c===113);
}
/** Resolve all addresses, reject non-public ranges, pin a validated address in
 * the TLS connection, and never follow redirects. */
export async function deliverDeveloperWebhook(target:string,payload:string,signature:string){
 if(!validWebhookTarget(target))return false;
 const url=new URL(target);
 const addresses=await lookup(url.hostname,{all:true});
 if(!addresses.length||addresses.some(a=>!publicAddress(a.address)))return false;
 const chosen=addresses[0];
 return new Promise<boolean>((resolve)=>{
  const req=request(url,{method:"POST",family:chosen.family,lookup:(_host,options,cb:any)=>{if((options as any).all)cb(null,[chosen]);else cb(null,chosen.address,chosen.family);},headers:{"content-type":"application/json","content-length":Buffer.byteLength(payload),"x-anyway-signature":signature}},res=>{const ok=Boolean(res.statusCode&&res.statusCode>=200&&res.statusCode<300);res.destroy();resolve(ok);});
  req.on("error",()=>resolve(false));req.setTimeout(8000,()=>req.destroy());req.end(payload);
 });
}
