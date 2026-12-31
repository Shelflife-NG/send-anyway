import { parseStellarAmount, formatStroops } from "./stellar-amount.mjs";
// Pure validation shared by both send entry points. Do not round money input.
export function validTransferAmount(value) {
  const units = parseStellarAmount(value);
  return units !== null && units > 0n;
}
export function validRecipient(value, confirmation) {
  const contact = String(value ?? "").trim();
  if (contact.includes("@")) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact) && contact.length <= 160 && contact.toLowerCase() === String(confirmation ?? "").trim().toLowerCase();
  }
  return /^G[A-Z2-7]{55}$|^M[A-Z2-7]{68}$/.test(contact);
}
export function expiryMinutesAllowed(value) {
  return ["2880", "10080", "43200"].includes(String(value));
}
export function sameNetwork(row, network) {
  return row?.network === network;
}
export function receiverTotals(sends) {
  const people = new Map();
  const sums = new Map();
  for (const send of sends) {
    const contact = String(send.contact || "");
    const key = send.masked ? String(send.id) : contact;
    const person = people.get(key) || { key, contact, count: 0, totals: {}, last: send.createdAt, waiting: 0 };
    person.count += 1;
    if (send.createdAt > person.last) person.last = send.createdAt;
    if (send.status === "waiting") person.waiting += 1;
    const asset = String(send.asset || "").split(" ")[0];
    const units = parseStellarAmount(send.amount);
    if (["USDC", "XLM"].includes(asset) && units !== null && units > 0n) {
      const totals = sums.get(key) || new Map();
      const total = (totals.get(asset) || 0n) + units;
      totals.set(asset, total); sums.set(key, totals);
      person.totals[asset] = formatStroops(total);
    }
    people.set(key, person);
  }
  return [...people.values()].sort((a,b) => String(b.last).localeCompare(String(a.last)));
}
