import fs from "fs";
import path from "path";
import crypto from "crypto";
import { database } from "./database";
import { vaultSecret } from "./server-secret";
import { hashValue } from "@/lib/vault";

// Email sign-in link: which wallet address belongs to which confirmed email.
// This is an identity record only. It never stores a secret key, and email
// alone can never move money or restore a lost device wallet. Backup stays
// in wallet settings (More > Private key), deferred until after claim.

export const normalizeEmail = (value: unknown) => String(value || "").trim().toLowerCase();
export const isEmailAddress = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
export const isWalletAddress = (value: unknown) => /^G[A-Z2-7]{55}$/.test(String(value || ""));

type LinkRow = { email: string; publicKey: string; createdAt: string; updatedAt: string };
export type BackupRow = {
  email: string; publicKey: string; ciphertext: string; salt: string; iv: string;
  iterations: number; updatedAt: string;
};
type CodeRow = { email: string; codeHash: string; pendingPublicKey: string; expiresAt: string; attempts: number };

const DATA = path.join(process.cwd(), "data");
const FILE = path.join(DATA, "wallet-links.json");
const memory: { links: LinkRow[]; codes: CodeRow[]; backups: BackupRow[] } =
  (globalThis as any).__anywayWalletLinks || ((globalThis as any).__anywayWalletLinks = { links: [], codes: [], backups: [] });

function loadLocal() {
  try {
    const saved = JSON.parse(fs.readFileSync(FILE, "utf8"));
    for (const link of saved.links || []) if (!memory.links.some((row) => row.email === link.email)) memory.links.push(link);
    for (const code of saved.codes || []) if (!memory.codes.some((row) => row.email === code.email)) memory.codes.push(code);
    for (const backup of saved.backups || []) if (!(memory.backups || []).some((row) => row.email === backup.email)) (memory.backups ||= []).push(backup);
  } catch {}
  return memory;
}
function saveLocal() {
  try {
    fs.mkdirSync(DATA, { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(memory, null, 2));
  } catch {}
}

let schemaReady: Promise<void> | null = null;
const db = (): any => database();
async function ensureSchema(sql: any) {
  if(process.env.VERCEL==="1"||process.env.NODE_ENV==="production")return;
  if (!schemaReady) {
    schemaReady = (async () => {
      await sql`create table if not exists wallet_email_links (
        email text primary key,
        public_key text not null,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now()
      )`;
      await sql`create index if not exists wallet_email_links_key_idx on wallet_email_links (public_key)`;
      await sql`create table if not exists wallet_backups (
        email text primary key,
        public_key text not null,
        ciphertext text not null,
        salt text not null,
        iv text not null,
        iterations integer not null default 600000,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now()
      )`;
      await sql`create table if not exists wallet_signin_codes (
        email text primary key,
        code_hash text not null,
        pending_public_key text not null default '',
        expires_at timestamptz not null,
        attempts integer not null default 0
      )`;
    })();
  }
  try { await schemaReady; } catch (error) { schemaReady = null; throw error; }
}

function codeHash(email: string, code: string) {
  const pepper = vaultSecret();
  return hashValue(`${email}:${code}:${pepper}`);
}

export async function linkWalletEmail(emailInput: string, publicKey: string): Promise<LinkRow | null> {
  const email = normalizeEmail(emailInput);
  if (!isEmailAddress(email) || !isWalletAddress(publicKey)) return null;
  const now = new Date().toISOString();
  const sql = db();
  if (sql) {
    await ensureSchema(sql);
    const rows = await sql`insert into wallet_email_links (email, public_key, created_at, updated_at)
      values (${email}, ${publicKey}, ${now}, ${now})
      on conflict (email) do update set updated_at = now()
      where wallet_email_links.public_key = excluded.public_key
      returning email, public_key, created_at, updated_at`;
    const row = rows[0];
    if(!row)return null;
    return { email: row.email, publicKey: row.public_key, createdAt: new Date(row.created_at).toISOString(), updatedAt: new Date(row.updated_at).toISOString() };
  }
  const local = loadLocal();
  const existing = local.links.find((row) => row.email === email);
  if (existing) { if(existing.publicKey!==publicKey)return null; existing.updatedAt = now; saveLocal(); return existing; }
  const row = { email, publicKey, createdAt: now, updatedAt: now };
  local.links.push(row); saveLocal(); return row;
}

export async function walletLinkForEmail(emailInput: string): Promise<LinkRow | null> {
  const email = normalizeEmail(emailInput);
  if (!isEmailAddress(email)) return null;
  const sql = db();
  if (sql) {
    await ensureSchema(sql);
    const rows = await sql`select * from wallet_email_links where email = ${email} limit 1`;
    if (!rows.length) return null;
    const row = rows[0];
    return { email: row.email, publicKey: row.public_key, createdAt: new Date(row.created_at).toISOString(), updatedAt: new Date(row.updated_at).toISOString() };
  }
  return loadLocal().links.find((row) => row.email === email) || null;
}

export async function walletLinkForKey(publicKey: string): Promise<LinkRow | null> {
  if (!isWalletAddress(publicKey)) return null;
  const sql = db();
  if (sql) {
    await ensureSchema(sql);
    const rows = await sql`select * from wallet_email_links where public_key = ${publicKey} order by updated_at desc limit 1`;
    if (!rows.length) return null;
    const row = rows[0];
    return { email: row.email, publicKey: row.public_key, createdAt: new Date(row.created_at).toISOString(), updatedAt: new Date(row.updated_at).toISOString() };
  }
  return loadLocal().links.filter((row) => row.publicKey === publicKey).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] || null;
}

export async function createSigninCode(emailInput: string, pendingPublicKey = "") {
  const email = normalizeEmail(emailInput);
  const code = String(crypto.randomInt(100000, 1000000));
  const row: CodeRow = {
    email,
    codeHash: codeHash(email, code),
    pendingPublicKey: isWalletAddress(pendingPublicKey) ? pendingPublicKey : "",
    expiresAt: new Date(Date.now() + 10 * 60000).toISOString(),
    attempts: 0,
  };
  const sql = db();
  if (sql) {
    await ensureSchema(sql);
    await sql`insert into wallet_signin_codes (email, code_hash, pending_public_key, expires_at, attempts)
      values (${row.email}, ${row.codeHash}, ${row.pendingPublicKey}, ${row.expiresAt}, 0)
      on conflict (email) do update set code_hash = excluded.code_hash,
        pending_public_key = excluded.pending_public_key, expires_at = excluded.expires_at, attempts = 0`;
  } else {
    const local = loadLocal();
    local.codes = local.codes.filter((item) => item.email !== email);
    local.codes.push(row); saveLocal();
  }
  return code;
}

export async function verifySigninCode(emailInput: string, codeInput: string) {
  const email = normalizeEmail(emailInput);
  const code = String(codeInput || "").replace(/\D/g, "");
  const sql = db();
  let row: CodeRow | null = null;
  if (sql) {
    await ensureSchema(sql);
    const rows = await sql`select * from wallet_signin_codes where email = ${email} limit 1`;
    if (rows.length) row = { email: rows[0].email, codeHash: rows[0].code_hash, pendingPublicKey: rows[0].pending_public_key || "", expiresAt: new Date(rows[0].expires_at).toISOString(), attempts: rows[0].attempts || 0 };
  } else {
    row = loadLocal().codes.find((item) => item.email === email) || null;
  }
  if (!row || Date.now() > new Date(row.expiresAt).getTime()) return { ok: false as const, error: "Code expired. Ask for a new code." };
  if (row.attempts >= 5) return { ok: false as const, error: "Too many code tries. Ask for a new code." };
  if (codeHash(email, code) !== row.codeHash) {
    row.attempts += 1;
    if (sql) await sql`update wallet_signin_codes set attempts = attempts+1 where email = ${email} and code_hash = ${row.codeHash} and attempts<5`;
    else saveLocal();
    return { ok: false as const, error: "That code is not right. Check the email and try again." };
  }
  if (sql) {
    const consumed=await sql`delete from wallet_signin_codes where email=${email} and code_hash=${row.codeHash} and expires_at>now() and attempts<5 returning email`;
    if(!consumed.length)return {ok:false as const,error:"Code already used or expired. Ask for a new code."};
  }
  else { memory.codes = memory.codes.filter((item) => item.email !== email); saveLocal(); }
  let link = await walletLinkForEmail(email);
  if (!link && row.pendingPublicKey) link = await linkWalletEmail(email, row.pendingPublicKey) || await walletLinkForEmail(email);
  return { ok: true as const, email, link };
}

// Encrypted backup: ciphertext only. The PIN that opens it never reaches
// the server, and the blob is only handed back after an email code check.
export async function saveEncryptedBackup(input: {
  email: string; publicKey: string; ciphertext: string; salt: string; iv: string; iterations: number;
}) {
  const email = normalizeEmail(input.email);
  if (!isEmailAddress(email) || !isWalletAddress(input.publicKey)) throw new Error("Backup needs a valid email and wallet.");
  if (!input.ciphertext || input.ciphertext.length > 4000 || !input.salt || !input.iv) throw new Error("Backup data is not valid.");
  const row: BackupRow = {
    email, publicKey: input.publicKey, ciphertext: input.ciphertext,
    salt: input.salt, iv: input.iv, iterations: Math.min(Math.max(input.iterations || 600000, 100000), 2000000),
    updatedAt: new Date().toISOString(),
  };
  const sql = db();
  if (sql) {
    await ensureSchema(sql);
    const written=await sql`insert into wallet_backups (email, public_key, ciphertext, salt, iv, iterations, updated_at)
      values (${row.email}, ${row.publicKey}, ${row.ciphertext}, ${row.salt}, ${row.iv}, ${row.iterations}, ${row.updatedAt})
      on conflict (email) do update set public_key = excluded.public_key, ciphertext = excluded.ciphertext,
        salt = excluded.salt, iv = excluded.iv, iterations = excluded.iterations, updated_at = now()
      where wallet_backups.public_key=excluded.public_key returning email`;
    if(!written.length)throw Error("An existing backup belongs to another wallet. Restore it before changing your backup.");
  } else {
    const local = loadLocal();
    if(local.backups?.some(b=>b.email===email&&b.publicKey!==input.publicKey))throw Error("An existing backup belongs to another wallet.");
    local.backups = (local.backups || []).filter((item) => item.email !== email);
    local.backups.push(row); saveLocal();
  }
  return row;
}

export async function encryptedBackupForEmail(emailInput: string): Promise<BackupRow | null> {
  const email = normalizeEmail(emailInput);
  const sql = db();
  if (sql) {
    await ensureSchema(sql);
    const rows = await sql`select * from wallet_backups where email = ${email} limit 1`;
    if (!rows.length) return null;
    const row = rows[0];
    return { email: row.email, publicKey: row.public_key, ciphertext: row.ciphertext, salt: row.salt, iv: row.iv, iterations: row.iterations, updatedAt: new Date(row.updated_at).toISOString() };
  }
  return (loadLocal().backups || []).find((item) => item.email === email) || null;
}

export async function encryptedBackupStatus(publicKey: string) {
  const link = await walletLinkForKey(publicKey);
  if (!link) return { hasBackup: false, email: "", updatedAt: "" };
  const backup = await encryptedBackupForEmail(link.email);
  return { hasBackup: Boolean(backup && backup.publicKey===publicKey), version: backup?.ciphertext.startsWith("v2:") ? 2 : backup ? 1 : 0, email: link.email.replace(/^(.).*(@.*)$/,"$1***$2"), updatedAt: backup?.updatedAt || "" };
}
