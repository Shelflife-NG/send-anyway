import fs from "fs";
import path from "path";
import { neon } from "@neondatabase/serverless";
import { normalizeEmail, isEmailAddress, isWalletAddress } from "@/lib/wallet-link";

// User tracking for people who create or link an Anyway wallet: email,
// wallet address, promo consent, and onboarding survey answers. Promo email
// is opt-in only: consent is stored exactly as the checkbox was left, with
// the time and source, and undefined never overwrites an earlier choice.
export type UserRow = {
  email: string;
  publicKey: string;
  emailVerified: boolean;
  consentPromo: boolean;
  consentAt: string;
  consentSource: string;
  survey: Record<string, string>;
  createdAt: string;
  updatedAt: string;
  lastSeenAt: string;
};

export const SURVEY_ANSWERS: Record<string, string[]> = {
  useCase: ["family-friends", "receive-payments", "business-payroll", "developer-api", "just-testing"],
  frequency: ["weekly", "monthly", "sometimes", "first-time"],
  receiverRegion: ["nigeria", "africa", "outside-africa", "everywhere"],
};

const DATA = path.join(process.cwd(), "data");
const FILE = path.join(DATA, "users.json");
const memory: UserRow[] = (globalThis as any).__anywayUsers || ((globalThis as any).__anywayUsers = []);

function loadLocal() {
  try {
    const saved = JSON.parse(fs.readFileSync(FILE, "utf8"));
    for (const row of saved || []) if (!memory.some((item) => item.email === row.email)) memory.push(row);
  } catch {}
  return memory;
}
function saveLocal() {
  try {
    fs.mkdirSync(DATA, { recursive: true });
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
async function ensureSchema(sql: any) {
  if (!schemaReady) {
    schemaReady = (async () => {
      await sql`create table if not exists users (
        email text primary key,
        public_key text not null default '',
        email_verified boolean not null default false,
        consent_promo boolean not null default false,
        consent_at timestamptz,
        consent_source text not null default '',
        survey jsonb not null default '{}'::jsonb,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        last_seen_at timestamptz not null default now()
      )`;
      await sql`create index if not exists users_public_key_idx on users (public_key)`;
      await sql`create index if not exists users_consent_idx on users (consent_promo) where consent_promo`;
    })();
  }
  await schemaReady;
}

function cleanSurvey(input: any): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, allowed] of Object.entries(SURVEY_ANSWERS)) {
    const value = String(input?.[key] || "");
    if (allowed.includes(value)) out[key] = value;
  }
  return out;
}

export async function upsertUser(input: {
  email: string;
  publicKey?: string;
  emailVerified?: boolean;
  consentPromo?: boolean;
  consentSource?: string;
  survey?: Record<string, string>;
}): Promise<UserRow | null> {
  const email = normalizeEmail(input.email);
  if (!isEmailAddress(email)) return null;
  const publicKey = isWalletAddress(input.publicKey) ? String(input.publicKey) : "";
  const survey = cleanSurvey(input.survey || {});
  const now = new Date().toISOString();
  const hasConsent = typeof input.consentPromo === "boolean";
  const sql = db();
  if (sql) {
    await ensureSchema(sql);
    const rows = await sql`insert into users
      (email, public_key, email_verified, consent_promo, consent_at, consent_source, survey, created_at, updated_at, last_seen_at)
      values (${email}, ${publicKey}, ${Boolean(input.emailVerified)}, ${hasConsent ? input.consentPromo : false},
        ${hasConsent ? now : null}, ${hasConsent ? String(input.consentSource || "").slice(0, 60) : ""},
        ${JSON.stringify(survey)}::jsonb, ${now}, ${now}, ${now})
      on conflict (email) do update set
        public_key = case when excluded.public_key <> '' then excluded.public_key else users.public_key end,
        email_verified = users.email_verified or excluded.email_verified,
        consent_promo = case when ${hasConsent} then excluded.consent_promo else users.consent_promo end,
        consent_at = case when ${hasConsent} then excluded.consent_at else users.consent_at end,
        consent_source = case when ${hasConsent} then excluded.consent_source else users.consent_source end,
        survey = users.survey || excluded.survey,
        updated_at = now(), last_seen_at = now()
      returning *`;
    const row = rows[0];
    return {
      email: row.email, publicKey: row.public_key, emailVerified: Boolean(row.email_verified),
      consentPromo: Boolean(row.consent_promo),
      consentAt: row.consent_at ? new Date(row.consent_at).toISOString() : "",
      consentSource: row.consent_source || "", survey: row.survey || {},
      createdAt: new Date(row.created_at).toISOString(),
      updatedAt: new Date(row.updated_at).toISOString(),
      lastSeenAt: new Date(row.last_seen_at).toISOString(),
    };
  }
  const local = loadLocal();
  let row = local.find((item) => item.email === email);
  if (!row) {
    row = {
      email, publicKey, emailVerified: Boolean(input.emailVerified),
      consentPromo: hasConsent ? Boolean(input.consentPromo) : false,
      consentAt: hasConsent ? now : "", consentSource: hasConsent ? String(input.consentSource || "").slice(0, 60) : "",
      survey, createdAt: now, updatedAt: now, lastSeenAt: now,
    };
    local.push(row);
  } else {
    if (publicKey) row.publicKey = publicKey;
    row.emailVerified = row.emailVerified || Boolean(input.emailVerified);
    if (hasConsent) {
      row.consentPromo = Boolean(input.consentPromo);
      row.consentAt = now;
      row.consentSource = String(input.consentSource || "").slice(0, 60);
    }
    row.survey = { ...row.survey, ...survey };
    row.updatedAt = now; row.lastSeenAt = now;
  }
  saveLocal();
  return row;
}
