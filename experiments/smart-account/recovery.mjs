// Recovery files contain public contract/credential metadata only. They do not
// contain a private key, WebAuthn signature, fee-payer secret or recovery grant.
const hex64=v=>typeof v==="string"&&/^[0-9a-f]{64}$/.test(v);
const credentialId=v=>typeof v==="string"&&/^[A-Za-z0-9_-]{16,1024}$/.test(v);
export function recoveryMetadata(record, expectedWasm, validContract) {
  if(!record||!validContract(record.contractId)||!credentialId(record.credentialId)||
    !Array.isArray(record.publicKey)||record.publicKey.length!==65||record.publicKey[0]!==4||
    !record.publicKey.every(x=>Number.isInteger(x)&&x>=0&&x<=255)||
    record.isPrimary!==false||record.associationVerified!==true||record.contextRuleId!==0||
    record.birthWasmHash!==expectedWasm||!hex64(record.creationTransactionHash)||
    !hex64(record.birthConstructorArgsHash)||!Number.isSafeInteger(record.creationLedger)||record.creationLedger<1)
    throw Error("Invalid smart-account recovery metadata.");
  // Whitelist fields; never copy arbitrary properties into SDK storage.
  return {contractId:record.contractId,credentialId:record.credentialId,publicKey:Uint8Array.from(record.publicKey),
    isPrimary:false,associationVerified:true,contextRuleId:0,deploymentStatus:"deployed",
    birthWasmHash:record.birthWasmHash,creationTransactionHash:record.creationTransactionHash,
    birthConstructorArgsHash:record.birthConstructorArgsHash,creationLedger:record.creationLedger,
    createdAt:Date.now(),nickname:"Recovery passkey"};
}
export function serializeRecovery(record,expectedWasm,validContract) {
  const checked=recoveryMetadata({...record,publicKey:Array.from(record.publicKey)},expectedWasm,validContract);
  return JSON.stringify({format:"anyway-smart-account-recovery-testnet-v1",credential:{...checked,publicKey:Array.from(checked.publicKey)}});
}
export function parseRecovery(text,expectedWasm,validContract) {
  if(typeof text!=="string"||text.length>8192)throw Error("Invalid recovery file.");
  const value=JSON.parse(text);
  if(value.format!=="anyway-smart-account-recovery-testnet-v1")throw Error("This is not a Testnet smart-account recovery file.");
  return recoveryMetadata(value.credential,expectedWasm,validContract);
}
