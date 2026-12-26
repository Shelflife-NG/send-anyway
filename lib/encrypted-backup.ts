// Email code + PIN encrypted backup. The server only ever stores this
// ciphertext. Email verification controls retrieval, not offline decryption.
// A stolen ciphertext can be attacked offline because a six-digit PIN has
// low entropy. A stronger versioned backup scheme is a launch blocker.
export type EncryptedBackup = {
  ciphertext: string;
  salt: string;
  iv: string;
  iterations: number;
};

const ITERATIONS = 600000;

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

export async function encryptBackup(secret: string, pin: string): Promise<EncryptedBackup> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await backupKey(pin, salt, ITERATIONS);
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as BufferSource }, key, new TextEncoder().encode(secret),
  );
  return {
    ciphertext: toBase64(new Uint8Array(cipher)),
    salt: toBase64(salt),
    iv: toBase64(iv),
    iterations: ITERATIONS,
  };
}

export async function decryptBackup(backup: EncryptedBackup, pin: string): Promise<string> {
  const key = await backupKey(pin, fromBase64(backup.salt), backup.iterations || ITERATIONS);
  try {
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromBase64(backup.iv) as BufferSource }, key, fromBase64(backup.ciphertext) as BufferSource,
    );
    return new TextDecoder().decode(plain);
  } catch {
    throw new Error("That PIN did not open the backup. Check the PIN and try again.");
  }
}
