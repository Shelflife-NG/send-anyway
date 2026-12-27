import test from "node:test";
import assert from "node:assert/strict";
import {parseRecovery,serializeRecovery,recoveryMetadata} from "../experiments/smart-account/recovery.mjs";
const digest="a".repeat(64), account="contract";
const validContract=x=>x===account;
const record={contractId:account,credentialId:"abcd".repeat(12),publicKey:[4,...Array(64).fill(2)],isPrimary:false,associationVerified:true,contextRuleId:0,birthWasmHash:digest,creationTransactionHash:"b".repeat(64),birthConstructorArgsHash:"c".repeat(64),creationLedger:100};
test("recovery file whitelists public metadata and preserves exact account and signer",()=>{
  const data=serializeRecovery({...record,secret:"should never be serialized",deviceKey:"not included"},digest,validContract);
  assert(!data.includes("should never be serialized"));assert(!data.includes("deviceKey"));
  const parsed=parseRecovery(data,digest,validContract);
  assert.equal(parsed.contractId,account);assert.equal(parsed.credentialId,record.credentialId);assert.deepEqual(Array.from(parsed.publicKey),record.publicKey);
});
test("rejects malformed metadata, incorrect network code and non-secondary signer",()=>{
  for(const change of [{contractId:"G-invalid"},{publicKey:[4]},{isPrimary:true},{contextRuleId:1},{associationVerified:false},{birthWasmHash:"d".repeat(64)},{creationTransactionHash:"bad"},{creationLedger:0}])
    assert.throws(()=>recoveryMetadata({...record,...change},digest,validContract));
  assert.throws(()=>parseRecovery('{"format":"mainnet"}',digest,validContract));
  assert.throws(()=>parseRecovery("x".repeat(9000),digest,validContract));
});
