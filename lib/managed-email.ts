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
type Network = "testnet" | "mainnet";
// No credential fallback between networks; existing records retain their route.
function credentials(network: unknown) {
  if (network === "testnet") return {raw:process.env.ANYWAY_MANAGED_ESCROW_URL,token:process.env.ANYWAY_MANAGED_ESCROW_TOKEN};
  if (network === "mainnet") return {raw:process.env.ANYWAY_MAINNET_ESCROW_URL,token:process.env.ANYWAY_MAINNET_ESCROW_TOKEN};
  throw Error("Invalid claim network.");
}
export function managedEmailConfigured(network: Network = "testnet"){
  const {raw,token}=credentials(network);
  return Boolean(raw||token);
}
export function managedMainnetEnabled(){
  const {raw,token}=credentials("mainnet"), test=credentials("testnet");
  return process.env.ENABLE_MAINNET_EMAIL==="1" && Boolean(raw&&token&&token.length>=43&&raw!==test.raw&&token!==test.token);
}
export async function managedEmail(action:string,payload:Record<string,unknown>,network:unknown="testnet"){
  const {raw,token}=credentials(network);
  if(!raw||!token||token.length<43)throw Error("Independent claim service is not configured.");
  const url=new URL(raw);
  if(url.protocol!=="https:"||url.username||url.password||url.search||url.hash)throw Error("Invalid claim service configuration.");
  if(network==="mainnet"){
    const test=credentials("testnet");
    if(raw===test.raw||token===test.token)throw Error("Mainnet and Testnet claim services must be isolated.");
  }
  const response=await fetch(new URL("/action",url),{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json"},body:JSON.stringify({...payload,action,network}),signal:AbortSignal.timeout(25000),redirect:"error",cache:"no-store"});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw Error("Independent claim service could not confirm the operation. Check the original payment before retrying.");
  return data;
}
