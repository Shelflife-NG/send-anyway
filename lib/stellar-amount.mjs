// Stellar classic amounts are signed int64 stroops (seven decimal places).
// Preserve decimal strings at monetary boundaries; never compare doubles.
export const STROOPS_PER_UNIT = 10_000_000n;
export const MAX_STELLAR_STROOPS = 9_223_372_036_854_775_807n;
export function parseStellarAmount(value) {
  // Accept legacy numeric inputs only within the range where individual
  // stroops can be represented safely; use strings for larger values.
  if (typeof value !== "string" && typeof value !== "number") return null;
  if (typeof value === "number" && (!Number.isFinite(value) || value < 0)) return null;
  const text = String(value).trim();
  if (text.length > 32) return null;
  const match = /^(\d{1,12})(?:\.(\d{1,7}))?$|^\.(\d{1,7})$/.exec(text);
  if (!match) return null;
  const units = BigInt(match[1] || "0") * STROOPS_PER_UNIT + BigInt((match[2] || match[3] || "").padEnd(7, "0"));
  if (units > MAX_STELLAR_STROOPS || (typeof value === "number" && units > BigInt(Number.MAX_SAFE_INTEGER))) return null;
  return units;
}
export function sameStellarAmount(left, right) {
  const a = parseStellarAmount(left), b = parseStellarAmount(right);
  return a !== null && a > 0n && b !== null && a === b;
}
export function formatStroops(units) {
  if (typeof units !== "bigint" || units < 0n) throw Error("Invalid amount.");
  const whole = units / STROOPS_PER_UNIT;
  const decimal = (units % STROOPS_PER_UNIT).toString().padStart(7, "0").replace(/0+$/, "");
  return decimal ? whole.toString() + "." + decimal : whole.toString();
}
export function hasTrustlineCapacity(trust, amount) {
  if (!trust || trust.is_authorized === false) return false;
  const limit = parseStellarAmount(trust.limit);
  const balance = parseStellarAmount(trust.balance);
  const liabilities = parseStellarAmount(trust.buying_liabilities ?? "0");
  const needed = parseStellarAmount(amount);
  return limit !== null && balance !== null && liabilities !== null && needed !== null &&
    needed > 0n && limit - balance - liabilities >= needed;
}
