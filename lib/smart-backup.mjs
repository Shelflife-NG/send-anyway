// Random 256-bit recovery code, never transmitted or stored server-side.
const encode=bytes=>BufferlessBase64(bytes);
function BufferlessBase64(bytes){return btoa(String.fromCharCode(...bytes));}
const decode=value=>Uint8Array.from(atob(value),c=>c.charCodeAt(0));
export const newBackupCode=()=>encode(crypto.getRandomValues(new Uint8Array(32)));
export function validSmartBackup(value){
  try{return value?.format==="anyway-smart-backup-v1"&&typeof value.iv==="string"&&typeof value.ciphertext==="string"&&value.ciphertext.length<=16000&&decode(value.iv).length===12&&decode(value.ciphertext).length>16;}catch{return false;}
}
async function key(code){
  const raw=decode(code.trim());if(raw.length!==32)throw Error("Enter the complete recovery code.");
  return crypto.subtle.importKey("raw",raw,"AES-GCM",false,["encrypt","decrypt"]);
}
export async function sealSmartBackup(text,code){
  if(typeof text!=="string"||text.length>8192)throw Error("Invalid recovery metadata.");
  const iv=crypto.getRandomValues(new Uint8Array(12)),ciphertext=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:new TextEncoder().encode("anyway-smart-backup-v1:testnet")},await key(code),new TextEncoder().encode(text));
  return {format:"anyway-smart-backup-v1",iv:encode(iv),ciphertext:encode(new Uint8Array(ciphertext))};
}
export async function openSmartBackup(value,code){
  if(!validSmartBackup(value))throw Error("Invalid encrypted backup.");
  try{return new TextDecoder().decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:decode(value.iv),additionalData:new TextEncoder().encode("anyway-smart-backup-v1:testnet")},await key(code),decode(value.ciphertext)));}
  catch{throw Error("Recovery code does not match this backup.");}
}
