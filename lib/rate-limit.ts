import { createHash } from "crypto";
import { isIP } from "node:net";
import { database } from "./database";

const buckets = new Map<string, { count: number; resetAt: number }>();
// Fixed windows are shared by every serverless instance. Store hashes, not IPs/emails.
export async function rateLimited(key: string, limit: number, windowMs = 60000) {
  const now = Date.now();
  const hash = createHash("sha256").update(key).digest("hex");
  const sql = database();
  if (sql) {
    const rows = await sql`insert into request_limits (key, count, reset_at)
      values (${hash}, 1, now() + (${windowMs} * interval '1 millisecond'))
      on conflict (key) do update set
        count = case when request_limits.reset_at <= now() then 1 else request_limits.count + 1 end,
        reset_at = case when request_limits.reset_at <= now() then excluded.reset_at else request_limits.reset_at end
      returning count`;
    return Number(rows[0].count) > limit;
  }
  const bucket = buckets.get(hash);
  if (!bucket || now >= bucket.resetAt) {
    if (buckets.size > 10000) for (const [k,v] of buckets) if (v.resetAt <= now) buckets.delete(k);
    buckets.set(hash, { count: 1, resetAt: now + windowMs });
    return false;
  }
  return ++bucket.count > limit;
}

export function clientKey(req: { headers: { get(name: string): string | null } }, scope: string) {
  // Vercel overwrites x-forwarded-for at ingress. In other hosting
  // environments do not accept caller-supplied identity without a trusted proxy.
  const forwarded = req.headers.get("x-forwarded-for")?.trim() || "";
  const ip = process.env.VERCEL === "1" && isIP(forwarded) ? forwarded : "local";
  return `${scope}:${ip}`;
}


// Keep read budgets separate from mutation budgets so polling cannot exhaust
// the sender's ability to record or recover an already approved transfer.
export async function guardRequest(req: Request, scope: string, limit: number) {
  const headers = {"Cache-Control":"no-store", "Retry-After":"60"};
  try {
    if (!await rateLimited(clientKey(req, scope), limit)) return null;
    return Response.json({error:"Too many requests. Try again in a minute."},{status:429,headers});
  } catch {
    // A database outage must not bypass shared rate limiting.
    return Response.json({error:"Request checks temporarily unavailable. Try again shortly."},{status:503,headers});
  }
}
