import * as StellarSdk from "@stellar/stellar-sdk";

const DB = "send-anyway-wallet";
const STORE = "wallet";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error("Wallet storage is busy."));
  });
}

async function idbGet(key: string): Promise<any> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE).objectStore(STORE).get(key);
    req.onsuccess = () => { const value=req.result; db.close(); resolve(value); };
    req.onerror = () => { db.close(); reject(req.error); };
  });
}

async function idbSet(key: string, value: any) {
  const db = await openDb();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
    tx.onabort = () => { db.close(); reject(tx.error || new Error("Wallet storage transaction aborted.")); };
  });
}

const b64 = (buf: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(buf as ArrayBuffer)));
const unb64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

export async function createBrowserWallet(contact: string) {
  if(await idbGet("current"))throw new Error("A wallet is already saved here. Sign in to it or import a backed-up wallet explicitly.");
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
          authenticatorSelection: { residentKey: "preferred", userVerification: "required" },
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
    email: contact.includes("@") ? contact.trim().toLowerCase() : "",
    passkeyId,
    emailBackupRequired: true,
    deviceKey,
    iv: b64(iv),
    cipher: b64(cipher),
    createdAt: new Date().toISOString(),
  });
  localStorage.setItem("sa-wallet", keys.publicKey());
  localStorage.setItem("sa-wallet-kind", "browser");
  if (contact.includes("@")) localStorage.setItem("sa-wallet-email", contact.trim().toLowerCase());
  return { publicKey: keys.publicKey(), secret: keys.secret(), passkey: Boolean(passkeyId) };
}

export async function savedBrowserWallet(strict = false) {
  try {
    const saved = await idbGet("current");
    return saved?.publicKey ? { publicKey: saved.publicKey as string, passkey: Boolean(saved.passkeyId), pinSet: Boolean(saved.pinHash), emailBackupRequired: Boolean(saved.emailBackupRequired), email: (saved.email as string) || localStorage.getItem("sa-wallet-email") || "" } : null;
  } catch (error) {
    if (strict) throw error;
    return null;
  }
}

// Product onboarding gate: only new built-in wallets must complete verified
// email recovery before using Anyway's send/swap flows. Never block claim,
// restore, export, external wallets or pre-existing browser wallets.
export async function requireEmailBackup(wallet: string, kind: string) {
  if (kind !== "browser") return;
  const saved = await idbGet("current");
  if (saved?.publicKey !== wallet || !saved.emailBackupRequired) return;
  const result = await fetch("/api/wallet-link", {
    method: "POST", cache: "no-store", headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "backup-status", publicKey: wallet }),
    signal: AbortSignal.timeout(10000),
  }).then(r => r.ok ? r.json() : null).catch(() => null);
  if (result?.hasBackup !== true || result.version !== 2)
    throw new Error("Complete your email backup in Settings > Security before sending or swapping.");
}
async function pinDigest(pin: string, saltB64: string) {
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: unb64(saltB64), iterations: 210000 },
    material, 256,
  );
  return b64(bits);
}

export async function setBrowserWalletPin(pin: string, currentPin = "") {
  if (!/^\d{6}$/.test(pin) || /^(\d)\1{5}$|^012345$|^123456$|^654321$/.test(pin)) {
    throw new Error("Use a 6-number PIN that is not easy to guess.");
  }
  const saved = await idbGet("current");
  if (!saved) throw new Error("No wallet saved on this device.");
  if (saved.pinHash) {
    await verifyBrowserWalletPin(currentPin);
  }
  const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
  await idbSet("current", {
    ...saved, pinSalt: salt, pinHash: await pinDigest(pin, salt),
    pinAttempts: 0, pinLockedUntil: 0,
  });
}

async function verifyBrowserWalletPin(pin: string) {
  const saved = await idbGet("current");
  if (!saved?.pinHash) throw new Error("No PIN is set for this wallet yet.");
  if (saved.pinLockedUntil && Date.now() < saved.pinLockedUntil) {
    const minutes = Math.ceil((saved.pinLockedUntil - Date.now()) / 60000);
    throw new Error(`Too many wrong PINs. Wait ${minutes} minute${minutes === 1 ? "" : "s"}, then try again. Nothing was sent.`);
  }
  if (await pinDigest(pin, saved.pinSalt) !== saved.pinHash) {
    const attempts = (saved.pinAttempts || 0) + 1;
    const lockedUntil = attempts >= 5 ? Date.now() + 5 * 60000 : 0;
    await idbSet("current", { ...saved, pinAttempts: lockedUntil ? 0 : attempts, pinLockedUntil: lockedUntil });
    throw new Error(lockedUntil
      ? "Too many wrong PINs. Approvals are locked for 5 minutes. Nothing was sent."
      : "PIN is not right. Nothing was sent.");
  }
  if (saved.pinAttempts || saved.pinLockedUntil) {
    await idbSet("current", { ...saved, pinAttempts: 0, pinLockedUntil: 0 });
  }
}

// Approval gate for every Anyway browser-wallet signature and private-key
// reveal. Passkey wallets approve with biometrics/device PIN (WebAuthn user
// verification, challenge bound to the transaction hash when signing).
// Wallets without a passkey approve with a 6-digit PIN set on first use.
// This is a device gate, not a smart-contract wallet: email sign-in links
// identity only and can never approve or restore spending by itself.
export async function approveBrowserWallet(options: {
  title: string;
  detail: string;
  challenge?: Uint8Array;
}) {
  const saved = await idbGet("current");
  if (!saved) throw new Error("No wallet saved on this device. Create one here or connect another wallet.");
  if(saved.passkeyId && !navigator.credentials?.get && !saved.pinHash)throw new Error("Passkey approval is unavailable in this browser.");
  if (saved.passkeyId && navigator.credentials?.get) {
    try {
      const credential=await navigator.credentials.get({
        publicKey: {
          challenge: options.challenge ? new Uint8Array(options.challenge) : crypto.getRandomValues(new Uint8Array(32)),
          allowCredentials: [{ type: "public-key", id: unb64(saved.passkeyId.replace(/-/g, "+").replace(/_/g, "/")) }],
          userVerification: "required",
          timeout: 60000,
        },
      });
      if(!credential || credential.id!==saved.passkeyId)throw new Error("Passkey verification did not complete.");
      return "passkey" as const;
    } catch {
      if (!saved.pinHash) throw new Error("Passkey approval was cancelled or failed. Nothing was sent.");
      // PIN fallback only when the person set one before.
    }
  }
  const { askWalletPin } = await import("@/app/approval-gate");
  if (!saved.pinHash) {
    const pin = await askWalletPin({
      title: "Set a PIN to approve",
      detail: `${options.detail} No passkey is set on this wallet, so create a PIN first. You will use it to approve sends, swaps and private-key reveal on this device.`,
      mode: "set",
    });
    await setBrowserWalletPin(pin);
    return "pin" as const;
  }
  const pin = await askWalletPin({ title: options.title, detail: options.detail, mode: "enter" });
  await verifyBrowserWalletPin(pin);
  return "pin" as const;
}

export async function unlockBrowserWallet(options?: { title: string; detail: string; challenge?: Uint8Array }) {
  const saved = await idbGet("current");
  if (!saved) throw new Error("No wallet saved on this device. Create one here or connect another wallet.");
  await approveBrowserWallet(options || {
    title: "Approve with your wallet",
    detail: "Confirm it is you before this wallet signs.",
  });
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: unb64(saved.iv) },
    saved.deviceKey,
    unb64(saved.cipher),
  );
  return StellarSdk.Keypair.fromSecret(new TextDecoder().decode(plain));
}

export async function importBrowserWallet(secret: string, contact: string, replaceExisting=false) {
  const keys = StellarSdk.Keypair.fromSecret(secret.trim());
  const existing=await idbGet("current");
  if(existing?.publicKey===keys.publicKey())return {publicKey:keys.publicKey(),passkey:Boolean(existing.passkeyId)};
  if(existing && !replaceExisting)throw new Error("A different wallet is saved here. Back it up before replacing it.");
  let passkeyId = "";
  if (window.PublicKeyCredential && navigator.credentials?.create) {
    try {
      const credential: any = await navigator.credentials.create({
        publicKey: {
          challenge: crypto.getRandomValues(new Uint8Array(32)),
          rp: { name: "Anyway", id: window.location.hostname },
          user: { id: crypto.getRandomValues(new Uint8Array(16)), name: contact || "Anyway wallet", displayName: contact || "Anyway wallet" },
          pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
          authenticatorSelection: { residentKey: "preferred", userVerification: "required" },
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
  const keys = await unlockBrowserWallet({
    title: "Reveal private key?",
    detail: "Anyone with this key can take the money. Confirm it is you first.",
  });
  return keys.secret();
}

export async function setBrowserWalletEmail(email: string) {
  const clean = email.trim().toLowerCase();
  if (!clean.includes("@")) return;
  localStorage.setItem("sa-wallet-email", clean);
  try {
    const saved = await idbGet("current");
    if (saved?.publicKey) await idbSet("current", { ...saved, email: clean });
  } catch {}
}

export async function checkBrowserWalletPin(pin: string) {
  await verifyBrowserWalletPin(pin);
  return true;
}

// Signs a plain message after the passkey/PIN gate. Used to prove wallet
// ownership when saving the encrypted backup from settings.
export async function signBrowserWalletMessage(message: string, detail: string) {
  const keys = await unlockBrowserWallet({ title: "Approve backup save", detail });
  const signature = keys.sign(Buffer.from(message));
  return { publicKey: keys.publicKey(), signature: b64(new Uint8Array(signature)) };
}
