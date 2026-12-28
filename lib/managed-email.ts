// The public web application never receives a managed escrow seed or KMS IAM
// credential. Its service credential can request only narrow protocol actions.
import { StrKey } from "@stellar/stellar-sdk";
const PREFIX="managed-v1:";
export const managedTicket=(value:unknown):value is string=>typeof value==="string"&&/^managed-v1:[A-Za-z0-9_-]{43}$/.test(value);
export const managedMarker=(address:string)=>PREFIX+address;
export function managedEscrowAddress(value:unknown){
  if(typeof value!=="string"||!value.startsWith(PREFIX))return null;
  const address=value.slice(PREFIX.length);
  return StrKey.isValidEd25519PublicKey(address)?address:null;
}
export function managedEmailConfigured(){
  // Testnet preview only. Never silently revert to the old escrow when a
  // managed configuration is incomplete.
  return Boolean(process.env.ANYWAY_MANAGED_ESCROW_URL||process.env.ANYWAY_MANAGED_ESCROW_TOKEN);
}
export async function managedEmail(action:string,payload:Record<string,unknown>){
  const raw=process.env.ANYWAY_MANAGED_ESCROW_URL,token=process.env.ANYWAY_MANAGED_ESCROW_TOKEN;
  if(!raw||!token||token.length<43)throw Error("Independent claim service is not configured.");
  const url=new URL(raw);
  if(url.protocol!=="https:"||url.username||url.password||url.search||url.hash)throw Error("Invalid claim service configuration.");
  const response=await fetch(new URL("/action",url),{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json"},body:JSON.stringify({...payload,action}),signal:AbortSignal.timeout(25000),redirect:"error",cache:"no-store"});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw Error("Independent claim service could not confirm the operation. Check the original payment before retrying.");
  return data;
}
