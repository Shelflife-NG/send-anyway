import test from "node:test";
import assert from "node:assert/strict";
import { encryptBackup, decryptBackup, generateRecoveryCode, isStrongBackup } from "./encrypted-backup.ts";
import { Keypair } from "@stellar/stellar-sdk";
test("new backups use random high entropy recovery code; roundtrip and reject bad credentials or tampering",async()=>{
  const secret=Keypair.random().secret(),code=generateRecoveryCode();
  assert.match(code,/^(?:[a-f0-9]{4}-){7}[a-f0-9]{4}$/);
  assert.notEqual(code,generateRecoveryCode());
  const backup=await encryptBackup(secret,code);
  assert(isStrongBackup(backup));
  assert.equal(await decryptBackup(backup,code),secret);
  assert.equal(await decryptBackup(backup,code.replaceAll("-","").toUpperCase()),secret);
  await assert.rejects(decryptBackup(backup,generateRecoveryCode()));
  await assert.rejects(encryptBackup(secret,"123456"));
  await assert.rejects(decryptBackup({...backup,iterations:1000000000},code));
  const changed=Buffer.from(backup.ciphertext.slice(3),"base64");changed[0]^=1;
  await assert.rejects(decryptBackup({...backup,ciphertext:"v2:"+changed.toString("base64")},code));
});
test("old six-digit PIN backups still decrypt without changing wallet",async()=>{
  const secret=Keypair.random().secret(),pin="482619",salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
  const material=await crypto.subtle.importKey("raw",new TextEncoder().encode(pin),"PBKDF2",false,["deriveKey"]);
  const key=await crypto.subtle.deriveKey({name:"PBKDF2",hash:"SHA-256",salt,iterations:600000},material,{name:"AES-GCM",length:256},false,["encrypt"]);
  const ciphertext=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,new TextEncoder().encode(secret));
  const b={ciphertext:Buffer.from(ciphertext).toString("base64"),salt:Buffer.from(salt).toString("base64"),iv:Buffer.from(iv).toString("base64"),iterations:600000};
  assert(!isStrongBackup(b));assert.equal(await decryptBackup(b,pin),secret);
  await assert.rejects(decryptBackup(b,"000000"));
});
