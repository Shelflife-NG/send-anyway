import fs from "fs";
import path from "path";
import { neon } from "@neondatabase/serverless";
import { encryptSecret, decryptSecret } from "./vault";

// Each developer saves their own provider config here, keyed by wallet address.
// Secrets are AES-GCM encrypted at rest and never returned to the browser.
// Anyway's own product config stays in server env, fully separate.
export type DevConfig = {
  owner: string;
  emailFrom: string;
  webhookUrl: string;
  resendKeyEnc?: string;
  walletConnectIdEnc?: string;
  webhookSecretEnc?: string;
  updatedAt?: string;
};

const FILE = path.join(process.cwd(), "data", "dev-config.json");
function loadLocal(): Record<string, DevConfig> {
  try { return JSON.parse(fs.readFileSync(FILE, "utf8")); } catch { return {}; }
}
const memory: Record<string, DevConfig> =
  (globalThis as any).__anywayDevConfig || ((globalThis as any).__anywayDevConfig = loadLocal());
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
      await sql`create table if not exists dev_config (
        owner text primary key,
        email_from text not null default '',
        webhook_url text not null default '',
        resend_key_enc text,
        walletconnect_id_enc text,
        webhook_secret_enc text,
        updated_at timestamptz not null default now()
      )`;
    })();
  }
  await schemaReady;
}

export async function getDevConfig(owner: string): Promise<DevConfig | null> {
  const sql = db();
  if (!sql) return memory[owner] || null;
  await ensure(sql);
  const rows = await sql`select * from dev_config where owner = ${owner}`;
  if (!rows.length) return null;
  const row = rows[0];
  return {
    owner: row.owner,
    emailFrom: row.email_from || "",
    webhookUrl: row.webhook_url || "",
    resendKeyEnc: row.resend_key_enc || undefined,
    walletConnectIdEnc: row.walletconnect_id_enc || undefined,
    webhookSecretEnc: row.webhook_secret_enc || undefined,
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : undefined,
  };
}

export async function saveDevConfig(owner: string, input: {
  emailFrom?: string; webhookUrl?: string;
  resendKey?: string; walletConnectProjectId?: string; webhookSecret?: string;
}): Promise<DevConfig> {
  const current = (await getDevConfig(owner)) || { owner, emailFrom: "", webhookUrl: "" };
  const next: DevConfig = {
    owner,
    emailFrom: input.emailFrom !== undefined ? input.emailFrom.trim().slice(0, 160) : current.emailFrom,
    webhookUrl: input.webhookUrl !== undefined ? input.webhookUrl.trim().slice(0, 300) : current.webhookUrl,
    // Empty string means "keep the saved secret", so the form never needs it back.
    resendKeyEnc: input.resendKey ? encryptSecret(input.resendKey.trim()) : current.resendKeyEnc,
    walletConnectIdEnc: input.walletConnectProjectId ? encryptSecret(input.walletConnectProjectId.trim()) : current.walletConnectIdEnc,
    webhookSecretEnc: input.webhookSecret ? encryptSecret(input.webhookSecret.trim()) : current.webhookSecretEnc,
    updatedAt: new Date().toISOString(),
  };
  const sql = db();
  if (!sql) {
    memory[owner] = next;
    saveLocal();
    return next;
  }
  await ensure(sql);
  await sql`insert into dev_config (owner, email_from, webhook_url, resend_key_enc, walletconnect_id_enc, webhook_secret_enc, updated_at)
    values (${next.owner}, ${next.emailFrom}, ${next.webhookUrl}, ${next.resendKeyEnc || null}, ${next.walletConnectIdEnc || null}, ${next.webhookSecretEnc || null}, now())
    on conflict (owner) do update set email_from = excluded.email_from, webhook_url = excluded.webhook_url,
      resend_key_enc = excluded.resend_key_enc, walletconnect_id_enc = excluded.walletconnect_id_enc,
      webhook_secret_enc = excluded.webhook_secret_enc, updated_at = now()`;
  return next;
}

// Browser-safe view: status only, never the secret values.
export function publicDevConfig(config: DevConfig | null) {
  return {
    emailFrom: config?.emailFrom || "",
    webhookUrl: config?.webhookUrl || "",
    hasResendKey: Boolean(config?.resendKeyEnc),
    hasWalletConnectProjectId: Boolean(config?.walletConnectIdEnc),
    hasWebhookSecret: Boolean(config?.webhookSecretEnc),
    updatedAt: config?.updatedAt || null,
  };
}

// Server-only: decrypted config for sending a developer's own claim emails/webhooks.
export async function devSecrets(owner: string) {
  const config = await getDevConfig(owner);
  if (!config) return null;
  const open = (value?: string) => { try { return value ? decryptSecret(value) : ""; } catch { return ""; } };
  return {
    emailFrom: config.emailFrom,
    webhookUrl: config.webhookUrl,
    resendKey: open(config.resendKeyEnc),
    walletConnectProjectId: open(config.walletConnectIdEnc),
    webhookSecret: open(config.webhookSecretEnc),
  };
}
