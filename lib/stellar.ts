import * as StellarSdk from "@stellar/stellar-sdk";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { neon } from "@neondatabase/serverless";
import { baseUrl } from "./site-url";

export const HORIZON = "https://horizon-testnet.stellar.org";
export const server = new StellarSdk.Horizon.Server(HORIZON);
export const NETWORK = StellarSdk.Networks.TESTNET;

const DATA = path.join(process.cwd(), "data");
const KEYS_FILE = path.join(DATA, "test-issuer.json");
const STORE_FILE = path.join(DATA, "store.json");

export type Send = {
  id: string; amount: string; asset: string; issuer: string;
  destination: string; contact: string; note: string;
  route: "direct" | "claimable";
  status: "waiting" | "claimed" | "returned" | "cancelled" | "landed";
  createdAt: string; expiresAt: string;
  createTx?: string; claimTx?: string; balanceId?: string; claimPublic?: string;
  network?: string; sender?: string;
  emailStatus?: string; emailId?: string; emailSentAt?: string; emailProvider?: string; emailFallback?: boolean; emailError?: string;
  reminderId?: string; reminderAt?: string;
  escrowSecretEnc?: string; claimTokenHash?: string;
  owner?: string; viaApi?: boolean;
  otpHash?: string; otpExpiresAt?: string; otpVerifiedAt?: string;
  audit?: string;
};
export type WebhookLog = { id: string; event: string; sendId: string; signature: string; delivered: boolean; at: string; attempts?: number; target?: string };

function readJson(file: string, fallback: any) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return fallback; }
}
function writeJson(file: string, value: any) {
  fs.mkdirSync(DATA, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2));
}
const memoryStore = (globalThis as any).__sendAnywayStore || ((globalThis as any).__sendAnywayStore = { sends: [], webhooks: [] });

function loadLocalStore(): { sends: Send[]; webhooks: WebhookLog[] } {
  const fromFile = readJson(STORE_FILE, { sends: [], webhooks: [] });
  const seen = new Set(memoryStore.sends.map((s: Send) => s.id));
  for (const send of fromFile.sends) if (!seen.has(send.id)) memoryStore.sends.push(send);
  if (memoryStore.webhooks.length === 0) memoryStore.webhooks = fromFile.webhooks;
  return memoryStore;
}
function saveLocalStore(store: { sends: Send[]; webhooks: WebhookLog[] }) {
  (globalThis as any).__sendAnywayStore = store;
  try { writeJson(STORE_FILE, store); } catch {}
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
      await sql`create table if not exists sends (id text primary key, amount text not null, asset text not null, issuer text not null, destination text not null, contact text not null, note text not null default '', route text not null, status text not null, created_at timestamptz not null, expires_at timestamptz not null, create_tx text, claim_tx text, balance_id text, claim_public text, network text not null default 'testnet', sender text, updated_at timestamptz not null default now())`;
      await sql`create table if not exists webhooks (id text primary key, event text not null, send_id text not null references sends(id) on delete cascade, signature text not null, delivered boolean not null default false, at timestamptz not null)`;
      await sql`alter table sends add column if not exists email_status text`;
      await sql`alter table sends add column if not exists email_id text`;
      await sql`alter table sends add column if not exists email_sent_at timestamptz`;
      await sql`alter table sends add column if not exists email_provider text`;
      await sql`alter table sends add column if not exists email_fallback boolean not null default false`;
      await sql`alter table sends add column if not exists email_error text`;
      await sql`alter table sends add column if not exists reminder_id text`;
      await sql`alter table sends add column if not exists reminder_at timestamptz`;
      await sql`alter table sends add column if not exists escrow_secret_enc text`;
      await sql`alter table sends add column if not exists claim_token_hash text`;
      await sql`alter table sends add column if not exists otp_hash text`;
      await sql`alter table sends add column if not exists otp_expires_at timestamptz`;
      await sql`alter table sends add column if not exists otp_verified_at timestamptz`;
      await sql`alter table sends add column if not exists audit text`;
      await sql`alter table sends add column if not exists owner text`;
      await sql`alter table sends add column if not exists via_api boolean not null default false`;
      await sql`alter table webhooks add column if not exists attempts integer not null default 1`;
      await sql`alter table webhooks add column if not exists target text`;
      await sql`create index if not exists sends_owner_idx on sends (owner)`;
      await sql`create index if not exists sends_sender_idx on sends (sender)`;
      await sql`create table if not exists receivers (contact text primary key, destination text, first_seen_at timestamptz not null default now(), last_seen_at timestamptz not null default now(), send_count integer not null default 0)`;
      await sql`create index if not exists sends_created_at_idx on sends (created_at desc)`;
      await sql`create index if not exists sends_status_idx on sends (status)`;
      await sql`create index if not exists webhooks_at_idx on webhooks (at desc)`;
    })();
  }
  await schemaReady;
}

export async function loadStore(): Promise<{ sends: Send[]; webhooks: WebhookLog[] }> {
  const sql = db();
  if (!sql) return loadLocalStore();
  await ensureSchema(sql);
  const sendRows = await sql`select * from sends order by created_at desc limit 500`;
  const hookRows = await sql`select * from webhooks order by at desc limit 100`;
  return {
    sends: sendRows.map((row: any) => ({
      id: row.id, amount: row.amount, asset: row.asset, issuer: row.issuer,
      destination: row.destination, contact: row.contact, note: row.note,
      route: row.route, status: row.status,
      createdAt: new Date(row.created_at).toISOString(), expiresAt: new Date(row.expires_at).toISOString(),
      createTx: row.create_tx || undefined, claimTx: row.claim_tx || undefined,
      balanceId: row.balance_id || undefined, claimPublic: row.claim_public || undefined,
      network: row.network, sender: row.sender || undefined,
      emailStatus: row.email_status || undefined, emailId: row.email_id || undefined,
      emailSentAt: row.email_sent_at ? new Date(row.email_sent_at).toISOString() : undefined,
      emailProvider: row.email_provider || undefined, emailFallback: Boolean(row.email_fallback),
      emailError: row.email_error || undefined,
      reminderId: row.reminder_id || undefined,
      reminderAt: row.reminder_at ? new Date(row.reminder_at).toISOString() : undefined,
      escrowSecretEnc: row.escrow_secret_enc || undefined, claimTokenHash: row.claim_token_hash || undefined,
      otpHash: row.otp_hash || undefined, otpExpiresAt: row.otp_expires_at ? new Date(row.otp_expires_at).toISOString() : undefined,
      otpVerifiedAt: row.otp_verified_at ? new Date(row.otp_verified_at).toISOString() : undefined, audit: row.audit || undefined,
      owner: row.owner || row.sender || undefined, viaApi: Boolean(row.via_api),
    })),
    webhooks: hookRows.map((row: any) => ({
      id: row.id, event: row.event, sendId: row.send_id, signature: row.signature,
      delivered: row.delivered, at: new Date(row.at).toISOString(),
      attempts: row.attempts || 1, target: row.target || undefined,
    })),
  };
}

export async function saveStore(store: { sends: Send[]; webhooks: WebhookLog[] }) {
  const sql = db();
  if (!sql) { saveLocalStore(store); return; }
  await ensureSchema(sql);
  for (const send of store.sends) {
    await sql`insert into sends (id, amount, asset, issuer, destination, contact, note, route, status, created_at, expires_at, create_tx, claim_tx, balance_id, claim_public, network, sender, email_status, email_id, email_sent_at, email_provider, email_fallback, email_error, reminder_id, reminder_at, escrow_secret_enc, claim_token_hash, otp_hash, otp_expires_at, otp_verified_at, audit, owner, via_api, updated_at)
      values (${send.id}, ${send.amount}, ${send.asset}, ${send.issuer}, ${send.destination}, ${send.contact}, ${send.note || ""}, ${send.route}, ${send.status}, ${send.createdAt}, ${send.expiresAt}, ${send.createTx || null}, ${send.claimTx || null}, ${send.balanceId || null}, ${send.claimPublic || null}, ${send.network || "testnet"}, ${send.sender || null}, ${send.emailStatus || null}, ${send.emailId || null}, ${send.emailSentAt || null}, ${send.emailProvider || null}, ${Boolean(send.emailFallback)}, ${send.emailError || null}, ${send.reminderId || null}, ${send.reminderAt || null}, ${send.escrowSecretEnc || null}, ${send.claimTokenHash || null}, ${send.otpHash || null}, ${send.otpExpiresAt || null}, ${send.otpVerifiedAt || null}, ${send.audit || null}, ${send.owner || send.sender || null}, ${Boolean(send.viaApi)}, now())
      on conflict (id) do update set status = excluded.status, destination = excluded.destination, claim_tx = excluded.claim_tx, balance_id = excluded.balance_id, email_status = excluded.email_status, email_id = excluded.email_id, email_sent_at = excluded.email_sent_at, email_provider = excluded.email_provider, email_fallback = excluded.email_fallback, email_error = excluded.email_error, reminder_id = excluded.reminder_id, reminder_at = excluded.reminder_at, escrow_secret_enc = excluded.escrow_secret_enc, claim_token_hash = excluded.claim_token_hash, otp_hash = excluded.otp_hash, otp_expires_at = excluded.otp_expires_at, otp_verified_at = excluded.otp_verified_at, audit = excluded.audit, contact = excluded.contact, owner = excluded.owner, via_api = excluded.via_api, updated_at = now()`;
    await sql`insert into receivers (contact, destination, send_count) values (${send.contact}, ${send.destination}, 1)
      on conflict (contact) do update set destination = excluded.destination, last_seen_at = now()`;
  }
  for (const hook of store.webhooks) {
    await sql`insert into webhooks (id, event, send_id, signature, delivered, at, attempts, target)
      values (${hook.id}, ${hook.event}, ${hook.sendId}, ${hook.signature}, ${hook.delivered}, ${hook.at}, ${hook.attempts || 1}, ${hook.target || null})
      on conflict (id) do update set delivered = excluded.delivered, attempts = excluded.attempts, target = excluded.target`;
  }
  saveLocalStore(store);
}

async function friendbot(publicKey: string) {
  try { await server.loadAccount(publicKey); return; } catch {}
  const res = await fetch(`https://friendbot.stellar.org?addr=${encodeURIComponent(publicKey)}`);
  if (!res.ok && res.status !== 400) throw new Error(`Friendbot failed for ${publicKey}: ${res.status}`);
}

async function seedTestMarket(issuer: StellarSdk.Keypair, asset: StellarSdk.Asset) {
  const offers: any = await server.offers().forAccount(issuer.publicKey()).limit(10).call();
  const records = offers.records || [];
  const sellsUsdc = records.some((o: any) => o.selling?.asset_code === "USDC" && o.buying?.asset_type === "native");
  const sellsXlm = records.some((o: any) => o.selling?.asset_type === "native" && o.buying?.asset_code === "USDC");
  if (sellsUsdc && sellsXlm) return;
  const account = await server.loadAccount(issuer.publicKey());
  const builder = new StellarSdk.TransactionBuilder(account, { fee: StellarSdk.BASE_FEE, networkPassphrase: NETWORK });
  if (!sellsUsdc) builder.addOperation(StellarSdk.Operation.manageSellOffer({ selling: asset, buying: StellarSdk.Asset.native(), amount: "5000", price: "8.7" }));
  if (!sellsXlm) builder.addOperation(StellarSdk.Operation.manageSellOffer({ selling: StellarSdk.Asset.native(), buying: asset, amount: "5000", price: "0.115" }));
  const tx = builder.setTimeout(120).build();
  tx.sign(issuer);
  await server.submitTransaction(tx);
}

let issuerCache: any = null;
export async function testIssuer() {
  if (issuerCache) return issuerCache;
  const envSecret = process.env.TEST_ISSUER_SECRET;
  let saved = envSecret ? { issuerSecret: envSecret, ready: true } : readJson(KEYS_FILE, null);
  if (!saved?.issuerSecret) {
    saved = { issuerSecret: StellarSdk.Keypair.random().secret(), ready: false };
    writeJson(KEYS_FILE, saved);
  }
  const issuer = StellarSdk.Keypair.fromSecret(saved.issuerSecret);
  const asset = new StellarSdk.Asset("USDC", issuer.publicKey());
  // Env secret may point at an account that was never created on testnet.
  await friendbot(issuer.publicKey());
  if (!saved.ready) {
    saved.ready = true;
    try { writeJson(KEYS_FILE, saved); } catch {}
  }
  await seedTestMarket(issuer, asset).catch(() => {});
  issuerCache = { issuer, asset };
  return issuerCache;
}

export async function fundTestWallet(destination: string) {
  const { issuer, asset } = await testIssuer();
  const account = await server.loadAccount(issuer.publicKey());
  const tx = new StellarSdk.TransactionBuilder(account, { fee: StellarSdk.BASE_FEE, networkPassphrase: NETWORK })
    .addOperation(StellarSdk.Operation.payment({ destination, asset, amount: "100" }))
    .setTimeout(120)
    .build();
  tx.sign(issuer);
  return server.submitTransaction(tx);
}

export const CIRCLE_USDC_ISSUER = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";

export function horizonFor(network?: string) {
  return new StellarSdk.Horizon.Server(
    network === "mainnet" ? "https://horizon.stellar.org" : "https://horizon-testnet.stellar.org",
  );
}

export async function checkDestination(destination: string, assetCode: string = "USDC", network: string = "testnet") {
  const mainnet = network === "mainnet";
  const issuer = mainnet ? CIRCLE_USDC_ISSUER : (await testIssuer()).asset.getIssuer();
  const horizon = horizonFor(network);
  try {
    const account: any = await horizon.loadAccount(destination);
    const trust = account.balances.find((b: any) => b.asset_code === "USDC" && b.asset_issuer === issuer);
    const xlm = account.balances.find((b: any) => b.asset_type === "native");
    const reserve = 1 + 0.5 * (account.subentry_count || 0);
    return {
      destination, network: mainnet ? "mainnet" : "testnet", accountExists: true,
      hasTrustline: assetCode === "XLM" ? true : Boolean(trust),
      usdcBalance: trust?.balance || "0", xlmBalance: xlm?.balance || "0",
      reserveXlm: reserve.toFixed(1), issuer,
    };
  } catch (e: any) {
    if (e?.response?.status === 404) {
      return { destination, network: mainnet ? "mainnet" : "testnet", accountExists: false, hasTrustline: assetCode === "XLM", usdcBalance: "0", xlmBalance: "0", reserveXlm: "1.5", issuer };
    }
    throw e;
  }
}

// Sponsor keys: test issuer on testnet, funded SPONSOR_SECRET wallet on mainnet.
export async function sponsorKeysFor(network?: string) {
  if (network !== "mainnet") return (await testIssuer()).issuer;
  if (!process.env.SPONSOR_SECRET) return null;
  try { return StellarSdk.Keypair.fromSecret(process.env.SPONSOR_SECRET); } catch { return null; }
}

// Make a server-held escrow account exist and hold the asset, sponsored, so
// claim and cancel work first try even when the escrow was never created.
// Both keys are server-side here, so no user approval is needed.
export async function ensureEscrowReady(send: Send, escrow: StellarSdk.Keypair) {
  const mainnet = send.network === "mainnet";
  const passphrase = mainnet ? StellarSdk.Networks.PUBLIC : StellarSdk.Networks.TESTNET;
  const horizon = horizonFor(send.network);
  const asset = String(send.asset).startsWith("XLM") ? StellarSdk.Asset.native() : new StellarSdk.Asset("USDC", send.issuer);
  let account: any = null;
  try { account = await horizon.loadAccount(escrow.publicKey()); } catch {}
  const hasTrust = asset.isNative() || Boolean(account?.balances?.some(
    (b: any) => b.asset_code === "USDC" && b.asset_issuer === send.issuer,
  ));
  if (account && hasTrust) return;
  const sponsor = await sponsorKeysFor(send.network);
  if (!sponsor) {
    throw new Error("Live setup cover is not funded yet, so this claim cannot be prepared. The money is still waiting safely. Fund the sponsor wallet, then claim again.");
  }
  let sponsorAccount: any;
  try {
    sponsorAccount = await horizon.loadAccount(sponsor.publicKey());
  } catch {
    throw new Error(mainnet
      ? "The live sponsor wallet does not exist on Stellar yet. Fund it with XLM first, then claim again. The money is still waiting safely."
      : "Practice setup cover is not ready. Try again in a moment.");
  }
  const source = account ? await horizon.loadAccount(escrow.publicKey()) : sponsorAccount;
  const builder = new StellarSdk.TransactionBuilder(source, { fee: StellarSdk.BASE_FEE, networkPassphrase: passphrase })
    .addOperation(StellarSdk.Operation.beginSponsoringFutureReserves({
      sponsoredId: escrow.publicKey(), source: sponsor.publicKey(),
    }));
  if (!account) builder.addOperation(StellarSdk.Operation.createAccount({ destination: escrow.publicKey(), startingBalance: "0" }));
  if (!asset.isNative()) builder.addOperation(StellarSdk.Operation.changeTrust({ asset, source: escrow.publicKey() }));
  const tx = builder
    .addOperation(StellarSdk.Operation.endSponsoringFutureReserves({ source: escrow.publicKey() }))
    .setTimeout(120)
    .build();
  tx.sign(sponsor);
  tx.sign(escrow);
  await horizon.submitTransaction(tx);
}

// Submit fee-bumped by the sponsor first, never inner-first. Submitting
// the inner transaction first burns its fee and sequence even when the
// operation fails (an XLM escrow holding exactly the send amount cannot
// pay amount plus fee), so the fee bump then fails on sequence and every
// retry hits a claimable balance that no longer exists.
export async function submitWithSponsor(send: Send, tx: StellarSdk.Transaction) {
  const horizon = horizonFor(send.network);
  const sponsor = await sponsorKeysFor(send.network);
  if (!sponsor) {
    const result: any = await horizon.submitTransaction(tx);
    return result.hash as string;
  }
  const passphrase = send.network === "mainnet" ? StellarSdk.Networks.PUBLIC : StellarSdk.Networks.TESTNET;
  const bump = StellarSdk.TransactionBuilder.buildFeeBumpTransaction(sponsor, "100000", tx, passphrase);
  bump.sign(sponsor);
  const result: any = await horizon.submitTransaction(bump);
  return result.hash as string;
}

// Plain words for a Stellar failure, never raw result codes to the user.
export function plainStellarError(e: any, fallback: string) {
  const codes = JSON.stringify(e?.response?.data?.extras?.result_codes || "");
  if (/op_does_not_exist/.test(codes)) return "That waiting money could not be found on Stellar anymore. It may already have been claimed or returned. The sender can check Activity.";
  if (/op_cannot_claim/.test(codes)) return "This money cannot be claimed yet, or the claim time has passed. The money is still waiting safely.";
  if (/op_no_trust|op_no_destination/.test(codes)) return "That wallet cannot receive this money yet. Tap Make ready to receive dollars first, then claim again. The money is still waiting safely.";
  if (/underfunded|insufficient/.test(codes)) return "There is not enough balance to finish this right now. The money is still waiting safely. Try again in a moment.";
  if (/tx_bad_seq/.test(codes)) return "Stellar was busy with another step for this money. Wait a few seconds, then try again. The money is still waiting safely.";
  return e?.message && !/result_codes|tx_failed|op_/.test(e.message) ? e.message : fallback;
}

// Release waiting money from its escrow account to a destination. Safe to
// retry: a balance already claimed into escrow is paid out, not claimed
// again, and fee dust burned by an older failed try is topped back up by
// the sponsor so the receiver still gets the full amount.
export async function releaseEscrow(send: Send, escrow: StellarSdk.Keypair, destination: string) {
  const passphrase = send.network === "mainnet" ? StellarSdk.Networks.PUBLIC : StellarSdk.Networks.TESTNET;
  const horizon = horizonFor(send.network);
  const asset = String(send.asset).startsWith("XLM") ? StellarSdk.Asset.native() : new StellarSdk.Asset("USDC", send.issuer);
  await ensureEscrowReady(send, escrow);
  const heldOf = (account: any) => Number(account.balances.find((b: any) =>
    asset.isNative() ? b.asset_type === "native" : b.asset_code === "USDC" && b.asset_issuer === send.issuer)?.balance || 0);
  let account: any = await horizon.loadAccount(escrow.publicKey());
  if (heldOf(account) < Number(send.amount) && send.balanceId) {
    let waiting = true;
    try { await horizon.claimableBalances().claimableBalance(send.balanceId).call(); }
    catch (e: any) { if (e?.response?.status === 404) waiting = false; }
    if (waiting) {
      const claimTx = new StellarSdk.TransactionBuilder(account, { fee: StellarSdk.BASE_FEE, networkPassphrase: passphrase })
        .addOperation(StellarSdk.Operation.claimClaimableBalance({ balanceId: send.balanceId }))
        .setTimeout(120).build();
      claimTx.sign(escrow);
      await submitWithSponsor(send, claimTx);
      account = await horizon.loadAccount(escrow.publicKey());
    }
  }
  const held = heldOf(account);
  if (held < Number(send.amount)) {
    const short = Number(send.amount) - held;
    const sponsor = asset.isNative() && held > 0 && short <= 0.01 ? await sponsorKeysFor(send.network) : null;
    if (!sponsor) {
      throw new Error("The waiting money could not be gathered for this claim. The money is still waiting safely. Try again, or ask the sender to check Activity.");
    }
    const sponsorAccount = await horizon.loadAccount(sponsor.publicKey());
    const topUp = new StellarSdk.TransactionBuilder(sponsorAccount, { fee: StellarSdk.BASE_FEE, networkPassphrase: passphrase })
      .addOperation(StellarSdk.Operation.payment({ destination: escrow.publicKey(), asset, amount: (short + 0.001).toFixed(7) }))
      .setTimeout(120).build();
    topUp.sign(sponsor);
    await horizon.submitTransaction(topUp);
    account = await horizon.loadAccount(escrow.publicKey());
  }
  const payTx = new StellarSdk.TransactionBuilder(account, { fee: StellarSdk.BASE_FEE, networkPassphrase: passphrase })
    .addOperation(StellarSdk.Operation.payment({ destination, asset, amount: String(send.amount) }))
    .setTimeout(120).build();
  payTx.sign(escrow);
  return submitWithSponsor(send, payTx);
}

// Verify a recorded send really happened on Stellar as described, so nobody
// can invent sends, claims or returns through the API.
export async function verifyTxOnChain(send: any, hash: string, kinds: string[]) {
  if (!/^[0-9a-f]{64}$/i.test(hash || "")) return false;
  const horizon = horizonFor(send.network);
  try {
    const tx: any = await horizon.transactions().transaction(hash).call();
    if (!tx.successful) return false;
    const ops: any = await horizon.operations().forTransaction(hash).limit(20).call();
    return (ops.records || []).some((op: any) => kinds.includes(op.type));
  } catch {
    return false;
  }
}

export async function verifyCreateTx(send: any) {
  if (!send?.createTx || !send?.sender) return false;
  const horizon = horizonFor(send.network);
  try {
    const tx: any = await horizon.transactions().transaction(send.createTx).call();
    if (!tx.successful || tx.source_account !== send.sender) return false;
    const ops: any = await horizon.operations().forTransaction(send.createTx).limit(20).call();
    return (ops.records || []).some((op: any) => {
      if (send.route === "direct") {
        return op.type === "payment" && op.to === send.destination
          && Number(op.amount) === Number(send.amount);
      }
      return op.type === "create_claimable_balance"
        && Number(op.amount) === Number(send.amount)
        && (op.claimants || []).some((c: any) => c.destination === send.destination);
    });
  } catch {
    return false;
  }
}

export function webhookSignature(secret: string, payload: string) {
  return crypto.createHmac("sha256", secret).update(payload).digest("hex");
}

export async function fireWebhook(event: string, send: Send) {
  const payload = JSON.stringify({
    event, sendId: send.id, status: send.status, amount: send.amount,
    asset: String(send.asset || "").replace(/ \(.*\)$/, ""),
    network: send.network || "testnet",
    createTx: send.createTx || null, claimTx: send.claimTx || null,
    expiresAt: send.expiresAt, at: new Date().toISOString(),
  });
  // Developer sends go to the developer's own webhook URL, signed with their
  // own secret. Wallet sends go to Anyway's internal receiver.
  let target = "";
  let secret = process.env.WEBHOOK_SECRET || "send-anyway-local-webhook-secret";
  if (send.viaApi && send.owner) {
    const { devSecrets } = await import("./dev-config");
    const dev = await devSecrets(send.owner).catch(() => null);
    if (dev?.webhookUrl) {
      target = dev.webhookUrl;
      if (dev.webhookSecret) secret = dev.webhookSecret;
    }
  }
  if (!target) {
    const base = baseUrl("http://localhost:3210");
    target = `${base}/api/webhook-receiver`;
  }
  const signature = webhookSignature(secret, payload);
  let delivered = false;
  let attempts = 0;
  for (const wait of [0, 600, 1800]) {
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
    attempts += 1;
    try {
      const res = await fetch(target, {
        method: "POST",
        headers: { "content-type": "application/json", "x-anyway-signature": signature },
        body: payload,
        signal: AbortSignal.timeout(8000),
      });
      delivered = res.ok;
    } catch { delivered = false; }
    if (delivered) break;
  }
  let targetHost = "";
  try { targetHost = new URL(target).host; } catch {}
  const store = await loadStore();
  store.webhooks.unshift({
    id: crypto.randomUUID(), event, sendId: send.id,
    signature: signature.slice(0, 16) + "...", delivered,
    at: new Date().toISOString(), attempts, target: targetHost,
  });
  await saveStore(store);
  return delivered;
}
