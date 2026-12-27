export type EncryptedBackup = {
  ciphertext: string;
  salt: string;
  iv: string;
  iterations: number;
};

const ITERATIONS = 600000;
const PREFIX = "v2:";
export function generateRecoveryCode() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2,"0")).join("").match(/.{4}/g)!.join("-");
}
function normalizedCode(code: string) {
  const value = code.replace(/[\s-]/g,"").toLowerCase();
  if (!/^[a-f0-9]{32}$/.test(value)) throw new Error("Enter the complete 32-character recovery code.");
  return value;
}
export function isStrongBackup(backup: EncryptedBackup) {
  try {
    return backup.ciphertext.startsWith(PREFIX) && backup.iterations === ITERATIONS &&
      fromBase64(backup.salt).length === 16 && fromBase64(backup.iv).length === 12 &&
      fromBase64(backup.ciphertext.slice(PREFIX.length)).length === 72;
  } catch { return false; }
}

function toBase64(bytes: Uint8Array) {
  let text = "";
  bytes.forEach((byte) => { text += String.fromCharCode(byte); });
  return btoa(text);
}
function fromBase64(value: string) {
  const text = atob(value);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
}

async function backupKey(pin: string, salt: Uint8Array, iterations: number) {
  const material = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function encryptBackup(secret: string, recoveryCode: string): Promise<EncryptedBackup> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await backupKey(normalizedCode(recoveryCode), salt, ITERATIONS);
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as BufferSource }, key, new TextEncoder().encode(secret),
  );
  return {
    ciphertext: PREFIX + toBase64(new Uint8Array(cipher)),
    salt: toBase64(salt),
    iv: toBase64(iv),
    iterations: ITERATIONS,
  };
}

export async function decryptBackup(backup: EncryptedBackup, credential: string): Promise<string> {
  const strong = backup.ciphertext.startsWith(PREFIX);
  const iterations = backup.iterations || ITERATIONS;
  if (strong ? !isStrongBackup(backup) : !/^\d{6}$/.test(credential) || !Number.isInteger(iterations) || iterations < 100000 || iterations > 2000000) throw new Error("Invalid recovery credential or backup.");
  try {
    const key = await backupKey(strong ? normalizedCode(credential) : credential, fromBase64(backup.salt), iterations);
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromBase64(backup.iv) as BufferSource }, key,
      fromBase64(strong ? backup.ciphertext.slice(PREFIX.length) : backup.ciphertext) as BufferSource,
    );
    return new TextDecoder().decode(plain);
  } catch {
    throw new Error("That recovery credential did not open the backup. Check it and try again.");
  }
}
