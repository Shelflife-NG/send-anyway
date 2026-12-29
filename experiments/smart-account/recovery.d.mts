import type { StoredCredential } from "smart-account-kit";
export function recoveryMetadata(record:unknown, expectedWasm:string, validContract:(address:string)=>boolean):StoredCredential;
export function serializeRecovery(record:StoredCredential, expectedWasm:string, validContract:(address:string)=>boolean):string;
export function parseRecovery(text:string, expectedWasm:string, validContract:(address:string)=>boolean):StoredCredential;
