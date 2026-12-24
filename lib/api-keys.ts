import crypto from "crypto";
import fs from "fs";
import path from "path";
import { neon } from "@neondatabase/serverless";
import { hashValue } from "./vault";

// Developer API keys, hashed at rest, stored in Neon when DATABASE_URL is
// set and in a local file otherwise. The secret is shown once at creation.
export type ApiKey = {
  id: string; owner: string; name: string; prefix: string; hash: string;
  createdAt: string; revokedAt: string | null; lastUsedAt?: string | null;
};

const FILE = path.join(process.cwd(), "data", "api-keys.json");
function loadLocal(): ApiKey[] {
  try { return JSON.parse(fs.readFileSync(FILE, "utf8")); } catch { return []; }
}
const memory: ApiKey[] = (globalThis as any).__anywayKeys || ((globalThis as any).__anywayKeys = loadLocal());
function saveLocal() {
  try {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(memory, null, 2));
  } catch {}
}

let sqlClient: any = null;
let schemaReady: Promise<void> | null = null;
function db() {
  if (!process.env.DATABASE_URL) return null;
  if (!sqlClient) sqlClient = neon(process.env.DATABASE_URL);
  return sqlClient;
}
async function ensure(sql: any) {
  if (!schemaReady) {
    schemaReady = (async () => {
      await sql`create table if not exists api_keys (
        id text primary key,
        owner text not null,
        name text not null,
        prefix text not null,
        hash text not null unique,
        created_at timestamptz not null default now(),
        revoked_at timestamptz,
        last_used_at timestamptz
      )`;
      await sql`create index if not exists api_keys_owner_idx on api_keys (owner)`;
    })();
  }
  await schemaReady;
}

const fromRow = (row: any): ApiKey => ({
  id: row.id, owner: row.owner, name: row.name, prefix: row.prefix, hash: row.hash,
  createdAt: new Date(row.created_at).toISOString(),
  revokedAt: row.revoked_at ? new Date(row.revoked_at).toISOString() : null,
  lastUsedAt: row.last_used_at ? new Date(row.last_used_at).toISOString() : null,
});

export const publicKey = (key: ApiKey) => {
  const { hash, ...rest } = key;
  return rest;
};

export async function listKeys(owner: string) {
  const sql = db();
  if (!sql) return memory.filter((k) => k.owner === owner).map(publicKey);
  await ensure(sql);
  const rows = await sql`select * from api_keys where owner = ${owner} order by created_at desc`;
  return rows.map((row: any) => publicKey(fromRow(row)));
}

export async function createKey(owner: string, name: string) {
  const secret = `anyway_${crypto.randomBytes(24).toString("base64url")}`;
  const row: ApiKey = {
    id: crypto.randomUUID(), owner,
    name: String(name || "Default key").slice(0, 60) || "Default key",
    prefix: secret.slice(0, 15), hash: hashValue(secret),
    createdAt: new Date().toISOString(), revokedAt: null, lastUsedAt: null,
  };
  const sql = db();
  if (!sql) {
    memory.unshift(row);
    saveLocal();
  } else {
    await ensure(sql);
    await sql`insert into api_keys (id, owner, name, prefix, hash) values (${row.id}, ${row.owner}, ${row.name}, ${row.prefix}, ${row.hash})`;
  }
  return { key: publicKey(row), secret };
}

export async function revokeKey(owner: string, id: string) {
  const sql = db();
  if (!sql) {
    const row = memory.find((k) => k.id === id && k.owner === owner);
    if (!row) return false;
    row.revokedAt = new Date().toISOString();
    saveLocal();
    return true;
  }
  await ensure(sql);
  const rows = await sql`update api_keys set revoked_at = now() where id = ${id} and owner = ${owner} and revoked_at is null returning id`;
  return rows.length > 0;
}

// Returns the key owner when the presented secret is a live key, else null.
export async function authenticateKey(secret: string | null | undefined): Promise<string | null> {
  if (!secret) return null;
  const hash = hashValue(secret.trim());
  const sql = db();
  if (!sql) {
    const row = memory.find((k) => k.hash === hash && !k.revokedAt);
    if (!row) return null;
    row.lastUsedAt = new Date().toISOString();
    saveLocal();
    return row.owner;
  }
  await ensure(sql);
  const rows = await sql`update api_keys set last_used_at = now() where hash = ${hash} and revoked_at is null returning owner`;
  return rows.length ? rows[0].owner : null;
}

export function presentedKey(req: { headers: { get(name: string): string | null } }) {
  const header = req.headers.get("x-api-key");
  if (header) return header;
  const auth = req.headers.get("authorization") || "";
  return auth.toLowerCase().startsWith("bearer ") ? auth.slice(7) : null;
}
