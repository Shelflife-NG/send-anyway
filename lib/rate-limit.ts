// Small in-memory limiter. Serverless instances each keep their own window,
// so this slows abuse down; it is not a hard global quota.
const buckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimited(key: string, limit: number, windowMs = 60000) {
  const now = Date.now();
  const bucket = buckets.get(key);
  if (!bucket || now > bucket.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return false;
  }
  bucket.count += 1;
  return bucket.count > limit;
}

export function clientKey(req: { headers: { get(name: string): string | null } }, scope: string) {
  const ip = (req.headers.get("x-forwarded-for") || "local").split(",")[0].trim();
  return `${scope}:${ip}`;
}
