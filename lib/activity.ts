import fs from "fs";
import path from "path";
import crypto from "crypto";
import { neon } from "@neondatabase/serverless";
import { pageRows,encodeCursor } from "./paging.mjs";
import { maskContact } from "@/lib/vault";

// One activity record for everything that happens in the app: swap, send,
// claim, receive, make-ready, cash out, developer and wallet actions.
// On-chain history also comes from Horizon in the wallet, so actions from
// before this table existed still show. This table covers app actions and
// gives richer titles than raw chain operations.

export type ActivityRow = {
  id: string;
  wallet: string;
  kind: string;
  title: string;
  detail: string;
  amount: string;
  asset: string;
  status: string;
  network: string;
  txHash: string;
  sendId: string;
  createdAt: string;
};

export const ACTIVITY_KINDS = [
  "swap", "send", "claim", "receive", "ready", "cashout", "developer",
  "wallet", "security", "return", "cancel", "test-funds",
] as const;

const DATA = path.join(process.cwd(), "data");
const FILE = path.join(DATA, "activity.json");
const memory: ActivityRow[] =
  (globalThis as any).__anywayActivity || ((globalThis as any).__anywayActivity = []);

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
      await sql`create table if not exists wallet_activity (
        id text primary key,
        wallet text not null,
        kind text not null,
        title text not null,
        detail text not null default '',
        amount text not null default '',
        asset text not null default '',
        status text not null default 'done',
        network text not null default 'testnet',
        tx_hash text not null default '',
        send_id text not null default '',
        created_at timestamptz not null default now()
      )`;
      await sql`create index if not exists wallet_activity_wallet_idx on wallet_activity (wallet, created_at desc)`;
      await sql`create index if not exists wallet_activity_page_idx on wallet_activity (wallet,network,created_at desc,id desc)`;
      await sql`create unique index if not exists wallet_activity_tx_idx on wallet_activity (wallet, kind, tx_hash) where tx_hash <> ''`;
    })();
  }
  await schemaReady;
}

function clean(value: unknown, max: number) {
  return String(value || "")
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, (email) => maskContact(email))
    .replace(/S[A-Z2-7]{55}/g, "[hidden]")
    .slice(0, max)
    .trim();
}

export async function recordActivity(input: {
  wallet: string;
  kind: string;
  title: string;
  detail?: string;
  amount?: string;
  asset?: string;
  status?: string;
  network?: string;
  txHash?: string;
  sendId?: string;
}): Promise<ActivityRow | null> {
  const wallet = String(input.wallet || "");
  if (!/^G[A-Z2-7]{55}$/.test(wallet)) return null;
  const kind = (ACTIVITY_KINDS as readonly string[]).includes(input.kind) ? input.kind : "wallet";
  const row: ActivityRow = {
    id: crypto.randomBytes(9).toString("base64url"),
    wallet,
    kind,
    title: clean(input.title, 90) || "Wallet activity",
    detail: clean(input.detail, 180),
    amount: clean(input.amount, 40),
    asset: clean(input.asset, 20),
    status: clean(input.status, 30) || "done",
    network: input.network === "mainnet" ? "mainnet" : "testnet",
    txHash: /^[a-f0-9]{64}$/i.test(String(input.txHash || "")) ? String(input.txHash) : "",
    sendId: clean(input.sendId, 40),
    createdAt: new Date().toISOString(),
  };
  try {
    const sql = db();
    if (sql) {
      await ensureSchema(sql);
      const inserted = await sql`insert into wallet_activity
        (id, wallet, kind, title, detail, amount, asset, status, network, tx_hash, send_id, created_at)
        values (${row.id}, ${row.wallet}, ${row.kind}, ${row.title}, ${row.detail}, ${row.amount},
          ${row.asset}, ${row.status}, ${row.network}, ${row.txHash}, ${row.sendId}, ${row.createdAt})
        on conflict do nothing
        returning id`;
      if (!inserted.length && row.txHash) return null;
    } else {
      if (row.txHash && memory.some((r) => r.wallet === wallet && r.kind === kind && r.txHash === row.txHash)) return null;
      memory.unshift(row);
      try {
        fs.mkdirSync(DATA, { recursive: true });
        const saved = (() => { try { return JSON.parse(fs.readFileSync(FILE, "utf8")); } catch { return []; } })();
        fs.writeFileSync(FILE, JSON.stringify([row, ...saved].slice(0, 1000), null, 2));
      } catch {}
    }
  } catch {
    // Activity must never break the money action it is recording.
    return null;
  }
  return row;
}

export async function getActivityByTx(txHash: string): Promise<ActivityRow | null> {
  const hash = String(txHash || "").toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(hash)) return null;
  try {
    const sql = db();
    if (sql) {
      await ensureSchema(sql);
      const rows = await sql`select * from wallet_activity where lower(tx_hash) = ${hash}
        order by created_at desc limit 1`;
      if (rows.length) {
        const r = rows[0];
        return {
          id: r.id, wallet: r.wallet, kind: r.kind, title: r.title, detail: r.detail,
          amount: r.amount, asset: r.asset, status: r.status, network: r.network,
          txHash: r.tx_hash, sendId: r.send_id,
          createdAt: new Date(r.created_at).toISOString(),
        };
      }
      return null;
    }
  } catch {}
  let saved: ActivityRow[] = [];
  try { saved = JSON.parse(fs.readFileSync(FILE, "utf8")); } catch {}
  return [...memory, ...saved].find((r) => r.txHash.toLowerCase() === hash) || null;
}

export async function listActivityPage(wallet:string, network:string|null, limit=20, cursor:{at:string;id:string}|null=null, includeAccount=false) {
  if(!/^G[A-Z2-7]{55}$/.test(wallet))return {items:[],nextCursor:null};
  const sql=db();
  if(sql){
    await ensureSchema(sql);
    const rows=await sql`select * from wallet_activity where wallet=${wallet}
      and (${network}::text is null or network=${network})
      and (${includeAccount} or tx_hash <> '')
      and (${cursor?.at||null}::timestamptz is null or (created_at,id)<(${cursor?.at||null}::timestamptz,${cursor?.id||""}))
      order by created_at desc,id desc limit ${limit+1}`;
    const items=rows.slice(0,limit).map((r:any)=>({id:r.id,wallet:r.wallet,kind:r.kind,title:r.title,detail:r.detail,amount:r.amount,asset:r.asset,status:r.status,network:r.network,txHash:r.tx_hash,sendId:r.send_id,createdAt:new Date(r.created_at).toISOString()}));
    return {items,nextCursor:rows.length>limit?encodeCursor(items.at(-1)):null};
  }
  let saved:ActivityRow[]=[];try{saved=JSON.parse(fs.readFileSync(FILE,"utf8"));}catch{}
  const seen=new Set<string>();
  return pageRows([...memory,...saved].filter(r=>r.wallet===wallet&&(!network||r.network===network)&&(includeAccount||r.txHash)&&!seen.has(r.id)&&seen.add(r.id)),limit,cursor);
}
export async function listActivity(wallet:string,limit=100){return (await listActivityPage(wallet,null,limit,null,true)).items;}
