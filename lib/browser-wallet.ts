import * as StellarSdk from "@stellar/stellar-sdk";

const DB = "send-anyway-wallet";
const STORE = "wallet";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet(key: string): Promise<any> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE).objectStore(STORE).get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbSet(key: string, value: any) {
  const db = await openDb();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

const b64 = (buf: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(buf as ArrayBuffer)));
const unb64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

export async function createBrowserWallet(contact: string) {
  const keys = StellarSdk.Keypair.random();
  let passkeyId = "";
  if (window.PublicKeyCredential && navigator.credentials?.create) {
    try {
      const credential: any = await navigator.credentials.create({
        publicKey: {
          challenge: crypto.getRandomValues(new Uint8Array(32)),
          rp: { name: "Anyway", id: window.location.hostname },
          user: {
            id: crypto.getRandomValues(new Uint8Array(16)),
            name: contact || "Anyway wallet",
            displayName: contact || "Anyway wallet",
          },
          pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
          authenticatorSelection: { residentKey: "preferred", userVerification: "preferred" },
          timeout: 60000,
        },
      });
      passkeyId = credential?.id || "";
    } catch {
      passkeyId = "";
    }
  }
  const deviceKey = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, deviceKey, new TextEncoder().encode(keys.secret()));
  await idbSet("current", {
    publicKey: keys.publicKey(),
    passkeyId,
    deviceKey,
    iv: b64(iv),
    cipher: b64(cipher),
    createdAt: new Date().toISOString(),
  });
  localStorage.setItem("sa-wallet", keys.publicKey());
  localStorage.setItem("sa-wallet-kind", "browser");
  return { publicKey: keys.publicKey(), secret: keys.secret(), passkey: Boolean(passkeyId) };
}

export async function savedBrowserWallet() {
  try {
    const saved = await idbGet("current");
    return saved?.publicKey ? { publicKey: saved.publicKey as string, passkey: Boolean(saved.passkeyId) } : null;
  } catch {
    return null;
  }
}

export async function unlockBrowserWallet() {
  const saved = await idbGet("current");
  if (!saved) throw new Error("No wallet saved on this device. Create one here or connect another wallet.");
  if (saved.passkeyId && navigator.credentials?.get) {
    await navigator.credentials.get({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        allowCredentials: [{ type: "public-key", id: unb64(saved.passkeyId.replace(/-/g, "+").replace(/_/g, "/")) }],
        userVerification: "preferred",
        timeout: 60000,
      },
    });
  }
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: unb64(saved.iv) },
    saved.deviceKey,
    unb64(saved.cipher),
  );
  return StellarSdk.Keypair.fromSecret(new TextDecoder().decode(plain));
}

export async function importBrowserWallet(secret: string, contact: string) {
  const keys = StellarSdk.Keypair.fromSecret(secret.trim());
  let passkeyId = "";
  if (window.PublicKeyCredential && navigator.credentials?.create) {
    try {
      const credential: any = await navigator.credentials.create({
        publicKey: {
          challenge: crypto.getRandomValues(new Uint8Array(32)),
          rp: { name: "Anyway", id: window.location.hostname },
          user: { id: crypto.getRandomValues(new Uint8Array(16)), name: contact || "Anyway wallet", displayName: contact || "Anyway wallet" },
          pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
          authenticatorSelection: { residentKey: "preferred", userVerification: "preferred" },
          timeout: 60000,
        },
      });
      passkeyId = credential?.id || "";
    } catch { passkeyId = ""; }
  }
  const deviceKey = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, deviceKey, new TextEncoder().encode(keys.secret()));
  await idbSet("current", { publicKey: keys.publicKey(), passkeyId, deviceKey, iv: b64(iv), cipher: b64(cipher), createdAt: new Date().toISOString() });
  localStorage.setItem("sa-wallet", keys.publicKey());
  localStorage.setItem("sa-wallet-kind", "browser");
  return { publicKey: keys.publicKey(), passkey: Boolean(passkeyId) };
}

export async function exportBrowserWalletSecret() {
  const keys = await unlockBrowserWallet();
  return keys.secret();
}
