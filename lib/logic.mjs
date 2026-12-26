export function routeDecision(check, directOnly = false) {
  if (directOnly && !check.accountExists && check.hasTrustline) return {route:"activate",reason:"Send enough XLM to activate this Stellar account directly."};
  if (directOnly && !check.accountExists) return { route: "blocked", reason: "This address is not active on this network. Ask the recipient to activate their Stellar account first." };
  if (directOnly && !check.hasTrustline) return { route: "blocked", reason: "This wallet cannot receive that asset yet. Ask the recipient to enable it first." };
  if (!check.accountExists) return { route: "claimable", reason: "No Stellar account yet. Money will wait as a claimable balance." };
  if (!check.hasTrustline) return { route: "claimable", reason: "Account exists but cannot receive this asset yet. Money will wait as a claimable balance." };
  return { route: "direct", reason: "Account is ready. Payment lands straight away." };
}
export function isExpired(send, now = Date.now()) {
  return send.status === "waiting" && now > new Date(send.expiresAt).getTime();
}
export function nextStatus(send, event) {
  const allowed = {
    waiting: { claimed: "claimed", returned: "returned", cancelled: "cancelled" },
    claimed: {}, returned: {}, cancelled: {},
  };
  const next = allowed[send.status]?.[event];
  if (!next) throw new Error(`Cannot move ${send.status} to ${event}`);
  return next;
}
export function validAmount(amount) {
  const n = Number(amount);
  return Number.isFinite(n) && n > 0 && n <= 10000;
}
