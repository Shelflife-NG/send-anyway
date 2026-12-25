import { randomUUID } from "crypto";
import { database } from "./database";
const local = new Set<string>();
/** A durable, bounded lease prevents overlapping API mutations for a transfer.
 * On ambiguous chain failure callers must reconcile before retrying. */
export async function acquireSendLock(key: string) {
  const sql=database();
  const token=randomUUID();
  if (!sql) {
    if(local.has(key)) return null;
    local.add(key);
    return async()=>{local.delete(key);};
  }
  const rows=await sql`insert into send_locks (key, token, expires_at)
    values (${key},${token},now()+interval '5 minutes')
    on conflict (key) do update set token=excluded.token,expires_at=excluded.expires_at
    where send_locks.expires_at <= now() returning token`;
  if(!rows.length) return null;
  return async()=>{await sql`delete from send_locks where key=${key} and token=${token}`;};
}
