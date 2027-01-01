import { sameStellarAmount,parseStellarAmount,formatStroops } from "./stellar-amount.mjs";
import { operationRecipient } from "./stellar-recipient.mjs";
import { managedEscrowAddress } from "./managed-email";
import * as StellarSdk from "@stellar/stellar-sdk";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { database } from "./database";
import { baseUrl } from "./site-url";
import { deliverDeveloperWebhook } from "./webhook-target";
import { receiverTotals } from "./transfer-rules.mjs";
import { encodeCursor, pageRows } from "./paging.mjs";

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
  activationDeposit?:string; claimFeeAllowance?:string; activationBalanceId?:string;
  activationRefund?:string; activationUsed?:string; claimSettlementFee?:string;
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

let schemaReady: Promise<void> | null = null;
const db = (): any => database();
async function ensureSchema(sql: any) {
  if(process.env.VERCEL==="1"||process.env.NODE_ENV==="production")return;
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
      await sql`alter table sends add column if not exists activation_deposit text`;
      await sql`alter table sends add column if not exists claim_fee_allowance text`;
      await sql`alter table sends add column if not exists activation_balance_id text`;
      await sql`alter table sends add column if not exists activation_refund text`;
      await sql`alter table sends add column if not exists activation_used text`;
      await sql`alter table sends add column if not exists claim_settlement_fee text`;
      await sql`alter table webhooks add column if not exists attempts integer not null default 1`;
      await sql`alter table webhooks add column if not exists target text`;
      await sql`create index if not exists sends_owner_idx on sends (owner)`;
      await sql`create index if not exists sends_sender_idx on sends (sender)`;
      await sql`create table if not exists receivers (contact text primary key, destination text, first_seen_at timestamptz not null default now(), last_seen_at timestamptz not null default now(), send_count integer not null default 0)`;
      await sql`create index if not exists sends_created_at_idx on sends (created_at desc)`;
      await sql`create index if not exists sends_owner_page_idx on sends (owner,network,created_at desc,id desc)`;
      await sql`create index if not exists sends_sender_page_idx on sends (sender,network,created_at desc,id desc)`;
      await sql`create index if not exists sends_tx_idx on sends (network,create_tx)`;
      await sql`create index if not exists sends_status_idx on sends (status)`;
      await sql`create index if not exists webhooks_at_idx on webhooks (at desc)`;
    })();
  }
  try { await schemaReady; } catch (error) { schemaReady = null; throw error; }
}

function sendFromRow(row: any): Send { return {
      id: row.id, amount: row.amount, asset: row.asset, issuer: row.issuer,
      destination: row.destination, contact: row.contact, note: row.note,
      route: row.route, status: row.status,
      createdAt: new Date(row.created_at).toISOString(), expiresAt: new Date(row.expires_at).toISOString(),
      createTx: row.create_tx || undefined, claimTx: row.claim_tx || undefined,
      balanceId: row.balance_id || undefined, claimPublic: row.claim_public || undefined,
      activationDeposit:row.activation_deposit||undefined,claimFeeAllowance:row.claim_fee_allowance||undefined,activationBalanceId:row.activation_balance_id||undefined,
      activationRefund:row.activation_refund||undefined,activationUsed:row.activation_used||undefined,claimSettlementFee:row.claim_settlement_fee||undefined,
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
    }; }

export async function loadStore(): Promise<{ sends: Send[]; webhooks: WebhookLog[] }> {
  const sql = db();
  if (!sql) return loadLocalStore();
  await ensureSchema(sql);
  const sendRows = await sql`select * from sends order by created_at desc limit 500`;
  const hookRows = await sql`select * from webhooks order by at desc limit 100`;
  return {
    sends: sendRows.map(sendFromRow),
    webhooks: hookRows.map((row: any) => ({
      id: row.id, event: row.event, sendId: row.send_id, signature: row.signature,
      delivered: row.delivered, at: new Date(row.at).toISOString(),
      attempts: row.attempts || 1, target: row.target || undefined,
    })),
  };
}

/** A scoped read, not the global write/reconciliation snapshot. */
export async function readSendPage({owner,sender,network,limit,cursor,statuses=[]}: {owner:string|null;sender:string;network:string|null;limit:number;cursor:{at:string;id:string}|null;statuses?:string[]}) {
  if (!owner&&!sender) return {sends:[],webhooks:[],nextCursor:null};
  const sql=db();
  if(!sql){
    const store=loadLocalStore();
    const scoped=store.sends.filter(s=>(owner?(s.owner||s.sender)===owner||s.sender===owner:s.sender===sender)&&(!network||s.network===network)&&(!statuses.length||statuses.includes(s.status)));
    const {items,nextCursor}=pageRows(scoped,limit,cursor);
    const ids=new Set(items.map((s:Send)=>s.id));
    return {sends:items,webhooks:store.webhooks.filter(h=>ids.has(h.sendId)).slice(0,50),nextCursor};
  }
  await ensureSchema(sql);
  const rows=await sql`select * from sends where
    ((${owner}::text is not null and (owner=${owner} or sender=${owner})) or (${owner}::text is null and sender=${sender}))
    and (${network}::text is null or network=${network})
    and (${statuses.length===0} or status=any(${statuses}::text[]))
    and (${cursor?.at||null}::timestamptz is null or (created_at,id)<(${cursor?.at||null}::timestamptz,${cursor?.id||""}))
    order by created_at desc,id desc limit ${limit+1}`;
  const sends=rows.slice(0,limit).map(sendFromRow);
  const ids=sends.map((s:Send)=>s.id);
  const hooks=ids.length?await sql`select * from webhooks where send_id=any(${ids}::text[]) order by at desc limit 50`:[];
  return {sends,webhooks:hooks.map((r:any)=>({id:r.id,event:r.event,sendId:r.send_id,signature:r.signature,delivered:r.delivered,at:new Date(r.at).toISOString(),attempts:r.attempts||1,target:r.target||undefined})),nextCursor:rows.length>limit?encodeCursor(sends.at(-1)):null};
}

/** Group the complete scoped history in the database before paging receivers.
 * Never aggregate unlike assets or expose receiver contact data without owner proof. */
export async function readReceivers(owner:string,network:string,offset:number,limit:number){
  const sql=db();
  if(!sql){
    const all=receiverTotals(loadLocalStore().sends.filter(s=>(s.owner===owner||s.sender===owner)&&s.network===network));
    return {receivers:all.slice(offset,offset+limit),nextOffset:all.length>offset+limit?offset+limit:null};
  }
  await ensureSchema(sql);
  const rows=await sql`select contact, count(*)::int as count, count(*) filter(where status='waiting')::int as waiting,
    max(created_at) as last,
    coalesce(sum(case when asset='USDC' and amount ~ '^[0-9]+(\\.[0-9]+)?$' then amount::numeric else 0 end),0)::text as usdc,
    coalesce(sum(case when asset='XLM' and amount ~ '^[0-9]+(\\.[0-9]+)?$' then amount::numeric else 0 end),0)::text as xlm
    from sends where (owner=${owner} or sender=${owner}) and network=${network}
    group by contact order by max(created_at) desc,contact asc offset ${offset} limit ${limit+1}`;
  return {receivers:rows.slice(0,limit).map((r:any)=>({key:r.contact,contact:r.contact,count:r.count,waiting:r.waiting,last:new Date(r.last).toISOString(),totals:{...(!/^0(?:\.0+)?$/.test(r.usdc)?{USDC:r.usdc}:{}),...(!/^0(?:\.0+)?$/.test(r.xlm)?{XLM:r.xlm}:{})}})),nextOffset:rows.length>limit?offset+limit:null};
}

export async function saveStore(store: { sends: Send[]; webhooks: WebhookLog[] }) {
  const sql = db();
  if (!sql) { const saved=loadLocalStore();for(const send of store.sends){const i=saved.sends.findIndex(s=>s.id===send.id);if(i>=0)saved.sends[i]=send;else saved.sends.unshift(send);}for(const hook of store.webhooks){const i=saved.webhooks.findIndex(h=>h.id===hook.id);if(i>=0)saved.webhooks[i]=hook;else saved.webhooks.unshift(hook);}saveLocalStore(saved);return; }
  await ensureSchema(sql);
  for (const send of store.sends) {
    await sql`insert into sends (id, amount, asset, issuer, destination, contact, note, route, status, created_at, expires_at, create_tx, claim_tx, balance_id, claim_public, network, sender, email_status, email_id, email_sent_at, email_provider, email_fallback, email_error, reminder_id, reminder_at, escrow_secret_enc, claim_token_hash, otp_hash, otp_expires_at, otp_verified_at, audit, owner, via_api, activation_deposit, claim_fee_allowance, activation_balance_id, activation_refund, activation_used, claim_settlement_fee, updated_at)
      values (${send.id}, ${send.amount}, ${send.asset}, ${send.issuer}, ${send.destination}, ${send.contact}, ${send.note || ""}, ${send.route}, ${send.status}, ${send.createdAt}, ${send.expiresAt}, ${send.createTx || null}, ${send.claimTx || null}, ${send.balanceId || null}, ${send.claimPublic || null}, ${send.network || "testnet"}, ${send.sender || null}, ${send.emailStatus || null}, ${send.emailId || null}, ${send.emailSentAt || null}, ${send.emailProvider || null}, ${Boolean(send.emailFallback)}, ${send.emailError || null}, ${send.reminderId || null}, ${send.reminderAt || null}, ${send.escrowSecretEnc || null}, ${send.claimTokenHash || null}, ${send.otpHash || null}, ${send.otpExpiresAt || null}, ${send.otpVerifiedAt || null}, ${send.audit || null}, ${send.owner || send.sender || null}, ${Boolean(send.viaApi)}, ${send.activationDeposit||null}, ${send.claimFeeAllowance||null}, ${send.activationBalanceId||null}, ${send.activationRefund||null}, ${send.activationUsed||null}, ${send.claimSettlementFee||null}, now())
      on conflict (id) do update set status = excluded.status, destination = excluded.destination, claim_tx = excluded.claim_tx, balance_id = excluded.balance_id, email_status = excluded.email_status, email_id = excluded.email_id, email_sent_at = excluded.email_sent_at, email_provider = excluded.email_provider, email_fallback = excluded.email_fallback, email_error = excluded.email_error, reminder_id = excluded.reminder_id, reminder_at = excluded.reminder_at, escrow_secret_enc = excluded.escrow_secret_enc, claim_token_hash = excluded.claim_token_hash, otp_hash = excluded.otp_hash, otp_expires_at = excluded.otp_expires_at, otp_verified_at = excluded.otp_verified_at, audit = excluded.audit, contact = excluded.contact, owner = excluded.owner, via_api = excluded.via_api, activation_refund=coalesce(excluded.activation_refund,sends.activation_refund), activation_used=coalesce(excluded.activation_used,sends.activation_used), claim_settlement_fee=coalesce(excluded.claim_settlement_fee,sends.claim_settlement_fee), updated_at = now() where sends.status='waiting' or sends.status=excluded.status`;
    await sql`insert into receivers (contact, destination, send_count) values (${send.contact}, ${send.destination}, 1)
      on conflict (contact) do update set destination = excluded.destination, last_seen_at = now()`;
  }
  for (const hook of store.webhooks) {
    await sql`insert into webhooks (id, event, send_id, signature, delivered, at, attempts, target)
      values (${hook.id}, ${hook.event}, ${hook.sendId}, ${hook.signature}, ${hook.delivered}, ${hook.at}, ${hook.attempts || 1}, ${hook.target || null})
      on conflict (id) do update set delivered = excluded.delivered, attempts = excluded.attempts, target = excluded.target`;
  }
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

export function testAssetIssuer() {
  const envSecret=process.env.TEST_ISSUER_SECRET;
  if (envSecret) return StellarSdk.Keypair.fromSecret(envSecret).publicKey();
  let saved=readJson(KEYS_FILE,null);
  if(!saved?.issuerSecret){
    if(process.env.VERCEL==="1") throw new Error("Test issuer is not configured.");
    saved={issuerSecret:StellarSdk.Keypair.random().secret(),ready:false};
    writeJson(KEYS_FILE,saved);
  }
  return StellarSdk.Keypair.fromSecret(saved.issuerSecret).publicKey();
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
  const qa=process.env.ANYWAY_LOCAL_QA_HORIZON;
  if(network!=="mainnet" && process.env.ANYWAY_LOCAL_QA==="1" && process.env.VERCEL!=="1" && !process.env.DATABASE_URL && qa && /^http:\/\/127\.0\.0\.1:\d+$/.test(qa))return new StellarSdk.Horizon.Server(qa,{allowHttp:true});
  return new StellarSdk.Horizon.Server(
    network === "mainnet" ? "https://horizon.stellar.org" : "https://horizon-testnet.stellar.org",
  );
}

export async function checkDestination(destination: string, assetCode: string = "USDC", network: string = "testnet") {
  const mainnet = network === "mainnet";
  const issuer = mainnet ? CIRCLE_USDC_ISSUER : testAssetIssuer();
  const horizon = horizonFor(network);
  try {
    const account: any = await horizon.loadAccount(destination);
    const trust = account.balances.find((b: any) => b.asset_code === "USDC" && b.asset_issuer === issuer);
    const xlm = account.balances.find((b: any) => b.asset_type === "native");
    const reserve = 0.5 * (2 + (account.subentry_count || 0) + (account.num_sponsoring || 0) - (account.num_sponsored || 0));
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
  if (process.env.ENABLE_MAINNET_SPONSORSHIP!=="1" || !process.env.SPONSOR_SECRET) return null;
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
      : "Testnet setup cover is not ready. Try again in a moment.");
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
export async function submitWithSponsor(send: Send, tx: StellarSdk.Transaction, beforeSubmit?: (hash: string)=>Promise<void>) {
  const horizon = horizonFor(send.network);
  const sponsor = await sponsorKeysFor(send.network);
  if (!sponsor) {
    await beforeSubmit?.(Buffer.from(tx.hash()).toString("hex"));
    const result: any = await horizon.submitTransaction(tx);
    return result.hash as string;
  }
  const passphrase = send.network === "mainnet" ? StellarSdk.Networks.PUBLIC : StellarSdk.Networks.TESTNET;
  const bump = StellarSdk.TransactionBuilder.buildFeeBumpTransaction(sponsor, "100000", tx, passphrase);
  bump.sign(sponsor);
  await beforeSubmit?.(Buffer.from(bump.hash()).toString("hex"));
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

// Atomic release of waiting money from its escrow account to a destination.
// Never infer the state of an old claim from a wallet balance.
export async function releaseEscrow(send: Send, escrow: StellarSdk.Keypair, destination: string, beforeSubmit?: (hash: string)=>Promise<void>) {
  const passphrase = send.network === "mainnet" ? StellarSdk.Networks.PUBLIC : StellarSdk.Networks.TESTNET;
  const horizon = horizonFor(send.network);
  const asset = String(send.asset).startsWith("XLM") ? StellarSdk.Asset.native() : new StellarSdk.Asset("USDC", send.issuer);
  if (!send.balanceId || !Number.isFinite(Date.parse(send.expiresAt)) || Date.now() >= Date.parse(send.expiresAt)) throw new Error("This claim window is closed.");
  // Atomic operations: a failure cannot leave funds swept into escrow, and
  // the same claimable balance cannot fund a second payout.
  // Older two-stage claims whose balance already disappeared require chain
  // reconciliation rather than blindly spending an escrow account balance.
  try { await horizon.claimableBalances().claimableBalance(send.balanceId).call(); }
  catch { throw new Error("The waiting balance could not be verified. Do not retry a new payment. Contact support with the transaction ID."); }
  await ensureEscrowReady(send, escrow);
  const account = await horizon.loadAccount(escrow.publicKey());
  const tx = new StellarSdk.TransactionBuilder(account, { fee: StellarSdk.BASE_FEE, networkPassphrase: passphrase })
    .addOperation(StellarSdk.Operation.claimClaimableBalance({ balanceId: send.balanceId }))
    .addOperation(StellarSdk.Operation.payment({ destination, asset, amount: String(send.amount) }))
    .setTimeout(Math.max(1, Math.min(120, Math.floor((Date.parse(send.expiresAt)-Date.now())/1000)))).build();
  tx.sign(escrow);
  return submitWithSponsor(send, tx, beforeSubmit);
}

// Verify a recorded send really happened on Stellar as described, so nobody
// can invent sends, claims or returns through the API.
export type ReceiptAccounting = { sendNetworkFee?: string; settlementNetworkFee?: string; settledAt?: string; activationDeposit?: string; activationUsed?: string; activationRefund?: string };

export function confirmedNetworkFee(transaction: { fee_charged?: string | number }) {
  const value = String(transaction.fee_charged ?? "");
  return /^\d+$/.test(value) ? formatStroops(BigInt(value)) : undefined;
}

export async function verifyTxOnChain(send:any,hash:string,action:"claimed"|"returned",destination:string,accounting?: ReceiptAccounting){
 if(!/^[a-f0-9]{64}$/i.test(hash)||!send.balanceId)return false;
 try{
 const horizon=horizonFor(send.network);
 const tx:any=await horizon.transactions().transaction(hash).call();
 if(!tx.successful)return false;
 const confirmed = () => {
   if (accounting) { accounting.settlementNetworkFee=confirmedNetworkFee(tx); accounting.settledAt=tx.created_at; }
   return true;
 };
 const ops:any=await horizon.operations().forTransaction(hash).limit(50).call();
 const records=ops.records||[];
 const claimant=action==="returned"?send.sender:send.destination;
 if(!records.some((op:any)=>op.type==="claim_claimable_balance"&&op.balance_id===send.balanceId&&op.claimant===claimant))return false;
 if(send.activationDeposit){
   if(!send.activationBalanceId||!records.some((op:any)=>op.type==="claim_claimable_balance"&&op.balance_id===send.activationBalanceId&&op.claimant===claimant))return false;
   if(action==="returned"){send.activationRefund=send.activationDeposit;send.activationUsed="0";return confirmed();}
   if(send.asset!=="USDC"||records.length<4||records.length>6||tx.source_account!==claimant)return false;
   const claimed=(op:any,id:string)=>op?.type==="claim_claimable_balance"&&op.balance_id===id&&op.claimant===claimant;
   if(!claimed(records[0],send.balanceId)||!claimed(records[1],send.activationBalanceId))return false;
   const refund=records.at(-1),payment=records.at(-2);
   if(payment?.type!=="payment"||payment.from!==claimant||payment.to!==destination||payment.asset_code!=="USDC"||payment.asset_issuer!==send.issuer||!sameStellarAmount(payment.amount,send.amount))return false;
   if(refund?.type!=="payment"||refund.from!==claimant||refund.to!==send.sender||refund.asset_type!=="native")return false;
   const refundUnits=parseStellarAmount(refund.amount),deposit=parseStellarAmount(send.activationDeposit),allowance=parseStellarAmount(send.claimFeeAllowance);
   if(refundUnits===null||refundUnits<=0n||deposit===null||allowance===null||!/^\d+$/.test(String(tx.fee_charged)))return false;
   const fee=BigInt(tx.fee_charged);
   if(fee!==BigInt(records.length)*100n||fee>allowance)return false;
   const setup=records.slice(2,-2);let used=0n;
   if(setup.length){
      const trust=setup.at(-1);
      if(trust?.type!=="change_trust"||trust.source_account!==destination||trust.asset_code!=="USDC"||trust.asset_issuer!==send.issuer)return false;
      if(setup.length===2){
        const fund=setup[0];
        if(fund.type==="create_account"&&fund.funder===claimant&&fund.account===destination&&fund.source_account===claimant)used=parseStellarAmount(fund.starting_balance)??-1n;
        else if(fund.type==="payment"&&fund.from===claimant&&fund.to===destination&&fund.asset_type==="native")used=parseStellarAmount(fund.amount)??-1n;
        else return false;
      }else if(setup.length!==1)return false;
   }
   if(used<0n||used>deposit-allowance||used+refundUnits+fee!==deposit)return false;
   send.activationRefund=formatStroops(refundUnits);send.activationUsed=formatStroops(used);send.claimSettlementFee=formatStroops(fee);
   return confirmed();
 }
 if(action==="returned")return confirmed();
 if(destination===claimant)return !send.escrowSecretEnc && confirmed();
 const paymentMatches=records.some((op:any)=>
   (op.type==="payment"&&op.from===claimant&&op.to===destination&&sameStellarAmount(op.amount,send.amount)&&(send.asset==="XLM"?op.asset_type==="native":op.asset_code===send.asset&&op.asset_issuer===send.issuer))||
   (op.type==="create_account"&&send.asset==="XLM"&&op.source_account===claimant&&op.funder===claimant&&op.account===destination&&sameStellarAmount(op.starting_balance,send.amount)));
 return paymentMatches && confirmed();
 }catch{return false;}
}

export async function verifyReceiptStatus(send: Send, accounting?: ReceiptAccounting) {
  // A claimed email record stores its final recipient in destination. Restore
  // the original claimant only for verification, never expose the key.
  let original = {...send};
  try {
    if(send.escrowSecretEnc){
      const {decryptSecret}=await import("./vault");
      original.destination=managedEscrowAddress(send.escrowSecretEnc)||StellarSdk.Keypair.fromSecret(decryptSecret(send.escrowSecretEnc)).publicKey();
    }
    if(!await verifyCreateTx(original,accounting))return "unverified";
    if(accounting && original.activationDeposit)accounting.activationDeposit=original.activationDeposit;
    if(send.status==="landed"&&send.route==="direct")return "landed";
    if(send.status==="claimed"&&send.claimTx && await verifyTxOnChain(original,send.claimTx,"claimed",send.destination,accounting)){
      if(accounting && original.activationDeposit){accounting.activationUsed=original.activationUsed;accounting.activationRefund=original.activationRefund;}
      return "claimed";
    }
    if(send.status==="returned"&&send.claimTx && await verifyTxOnChain(original,send.claimTx,"returned",send.sender||"",accounting)){
      if(accounting && original.activationDeposit)accounting.activationRefund=original.activationRefund;
      return "returned";
    }
    if(send.status==="cancelled")return "cancelled"; // never proof of receipt
    if(send.status==="waiting"&&original.balanceId){
      // If a sender claims outside Anyway or a write failed, don't display a
      // stale waiting record as proof that the funds are still reserved.
      await horizonFor(send.network).claimableBalances().claimableBalance(original.balanceId).call();
      if(original.activationBalanceId)await horizonFor(send.network).claimableBalances().claimableBalance(original.activationBalanceId).call();
      return Date.now()>=Date.parse(send.expiresAt)?"expired":"waiting";
    }
  } catch {}
  return "unverified";
}

export async function findSend(id: string, network?:string, tx?:string):Promise<Send|undefined>{
  const sql=db();
  if(!sql)return loadLocalStore().sends.find(s=>s.id===id||(tx&&s.network===network&&s.createTx===tx));
  await ensureSchema(sql);
  const rows=await sql`select * from sends where id=${id} or (${tx||null}::text is not null and network=${network||null} and lower(create_tx)=${tx||null}) limit 1`;
  return rows[0]?sendFromRow(rows[0]):undefined;
}
function beforeMatches(predicate:any,expiresAt:string){
 const at=predicate?.abs_before?Date.parse(predicate.abs_before):Number(predicate?.abs_before_epoch)*1000;
 return Number.isFinite(at)&&Math.abs(at-Date.parse(expiresAt))<1000;
}
export async function verifyCreateTx(send: any, accounting?: ReceiptAccounting) {
  if (!send?.createTx || !send?.sender) return false;
  const horizon = horizonFor(send.network);
  try {
    const tx: any = await horizon.transactions().transaction(send.createTx).call();
    if (!tx.successful || tx.source_account !== send.sender) return false;
    const ops: any = await horizon.operations().forTransaction(send.createTx).limit(50).call();
    const expectedIssuer=send.asset==="XLM"?"native":send.network==="mainnet"?CIRCLE_USDC_ISSUER:testAssetIssuer();
    if(send.issuer!==expectedIssuer)return false;
    const matches=(ops.records||[]).map((op:any,index:number)=>({op,index})).filter(({op}:any)=>{
      if(op.source_account!==send.sender || !sameStellarAmount(op.type==="create_account"?op.starting_balance:op.amount,send.amount))return false;
      if(send.route==="direct"&&op.type==="create_account")return send.asset==="XLM"&&op.funder===send.sender&&op.account===send.destination;
      if(send.route==="direct")return op.type==="payment" && op.from===send.sender && operationRecipient(op)===send.destination && (send.asset==="XLM"?op.asset_type==="native":op.asset_code==="USDC"&&op.asset_issuer===expectedIssuer);
      if(op.type!=="create_claimable_balance"||op.asset!==(send.asset==="XLM"?"native":"USDC:"+expectedIssuer))return false;
      const claimants=op.claimants||[];
      return claimants.length===2 && claimants.some((c:any)=>c.destination===send.destination&&beforeMatches(c.predicate,send.expiresAt)) && claimants.some((c:any)=>c.destination===send.sender&&beforeMatches(c.predicate?.not,send.expiresAt));
    });
    if(matches.length!==1)return false;
    if(send.activationDeposit){
      const records=ops.records||[];
      const second=records[1],claimants=second?.claimants||[];
      if(send.route!=="claimable"||send.asset!=="USDC"||records.length!==2||matches[0].index!==0||
        second?.type!=="create_claimable_balance"||second.source_account!==send.sender||second.asset!=="native"||
        !sameStellarAmount(second.amount,send.activationDeposit)||(parseStellarAmount(send.claimFeeAllowance)??0n)<=0n||
        claimants.length!==2||!claimants.some((c:any)=>c.destination===send.destination&&beforeMatches(c.predicate,send.expiresAt))||
        !claimants.some((c:any)=>c.destination===send.sender&&beforeMatches(c.predicate?.not,send.expiresAt)))return false;
      const result=StellarSdk.xdr.TransactionResult.fromXdr(tx.result_xdr,"base64");
      const activationId=StellarSdk.getClaimableBalanceIdFromResult(result,1);
      if(send.activationBalanceId&&send.activationBalanceId!==activationId)return false;
      send.activationBalanceId=activationId;
    }else if(send.activationBalanceId||send.claimFeeAllowance)return false;
    if(send.route==="claimable"){
      const result=StellarSdk.xdr.TransactionResult.fromXdr(tx.result_xdr,"base64");
      const id=StellarSdk.getClaimableBalanceIdFromResult(result,matches[0].index);
      if(send.balanceId&&send.balanceId!==id)return false;
      send.balanceId=id;
    }
    if(tx.created_at&&Number.isFinite(Date.parse(tx.created_at)))send.createdAt=new Date(tx.created_at).toISOString();
    if(accounting)accounting.sendNetworkFee=confirmedNetworkFee(tx);
    return true;
  } catch {
    return false;
  }
}

export function webhookSignature(secret: string, payload: string) {
  return crypto.createHmac("sha256", secret).update(payload).digest("hex");
}

type DeliveryJob = {id:string; event:string; send_id:string; payload:string; owner:string|null; via_api:boolean; attempts:number; lease?:string};
async function deliverJob(job:DeliveryJob){
  const sql=db();
  let target = "", developerTarget=false, secret="";
  let delivered=false, signature="";
  try{
    if (job.via_api) {
      // Never report the internal receiver as the developer's delivery.
      const {devSecrets}=await import("./dev-config");
      const dev=job.owner?await devSecrets(job.owner):null;
      target=dev?.webhookUrl||""; developerTarget=true; secret=dev?.webhookSecret||"";
    }else {
      target=baseUrl("http://localhost:3210")+"/api/webhook-receiver";
      secret=process.env.WEBHOOK_SECRET||"";
    }
    if(target&&secret){
      signature=webhookSignature(secret,job.payload);
      delivered=developerTarget?await deliverDeveloperWebhook(target,job.payload,signature):
        (await fetch(target,{method:"POST",headers:{"content-type":"application/json","x-anyway-signature":signature},body:job.payload,signal:AbortSignal.timeout(8000),redirect:"error"})).ok;
    }
  }catch{}
  const attempts=job.attempts+1;
  let targetHost="";try{targetHost=new URL(target).host;}catch{}
  const masked=signature?signature.slice(0,16)+"...":"";
  if(sql){
    // Queue state and delivery evidence commit together; an expired/reclaimed
    // lease cannot overwrite another worker's later attempt.
    const rows=await sql`with updated as (
      update webhook_jobs set attempts=${attempts}, delivered=${delivered},
        next_attempt_at=now()+(${Math.min(3600,30*2**Math.min(attempts,7))}*interval '1 second'),locked_until=null
      where id=${job.id} and locked_until=${job.lease||null}::timestamptz
      returning id,event,send_id,delivered,attempts
    ) insert into webhooks(id,event,send_id,signature,delivered,at,attempts,target)
      select id,event,send_id,${masked},delivered,now(),attempts,${targetHost} from updated
      on conflict(id) do update set signature=excluded.signature,delivered=excluded.delivered,
        at=excluded.at,attempts=excluded.attempts,target=excluded.target returning delivered`;
    if(!rows.length)throw Error("Webhook delivery lease lost");
  }else await saveStore({sends:[],webhooks:[{id:job.id,event:job.event,sendId:job.send_id,signature:masked,delivered,at:new Date().toISOString(),attempts,target:targetHost}]});
  return delivered;
}
export async function processWebhookJobs(limit=5,id?:string,network?:string){
  const sql=db();
  if(!sql)return {attempted:0,delivered:0,failed:0,errors:0};
  const jobs:DeliveryJob[]=await sql`with due as (
    select j.id from webhook_jobs j join sends s on s.id=j.send_id
    where not j.delivered and j.attempts<8 and j.next_attempt_at<=now()
    and (j.locked_until is null or j.locked_until<=now()) and (${id||null}::text is null or j.id=${id||null})
    and (${network||null}::text is null or s.network=${network||null})
    order by j.next_attempt_at limit ${Math.min(10,limit)} for update of j skip locked
  ) update webhook_jobs j set locked_until=now()+interval '2 minutes'
    from due where j.id=due.id returning j.*,j.locked_until::text as lease`;
  const results=await Promise.allSettled(jobs.map(deliverJob));
  const delivered=results.filter(r=>r.status==="fulfilled"&&r.value).length;
  const failed=results.filter(r=>r.status==="fulfilled"&&!r.value).length;
  return {attempted:jobs.length,delivered,failed,errors:jobs.length-delivered-failed};
}
export async function fireWebhook(event: string, send: Send) {
  const id=crypto.createHash("md5").update(send.id+":"+event).digest("hex");
  const payload=JSON.stringify({
    eventId:id,event,sendId:send.id,status:send.status,amount:send.amount,
    asset:String(send.asset||"").replace(/ \(.*\)$/,""),network:send.network||"testnet",
    createTx:send.createTx||null,claimTx:send.claimTx||null,expiresAt:send.expiresAt,at:new Date().toISOString()
  });
  const job={id,event,send_id:send.id,payload,owner:send.owner||null,via_api:Boolean(send.viaApi),attempts:0};
  const sql=db();
  if(!sql)return deliverJob(job);
  await sql`insert into webhook_jobs (id,event,send_id,payload,owner,via_api)
    values (${id},${event},${send.id},${payload},${job.owner},${job.via_api}) on conflict (id) do nothing`;
  // Try once now, then let scheduled worker handle failures outside request.
  await processWebhookJobs(1,id);
  return true;
}

