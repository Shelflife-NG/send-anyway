// Testnet-only independent claim authority. The sender receives a public
// address and an authenticated sealed reservation, never the escrow secret.
import * as Stellar from "@stellar/stellar-sdk";
import { encryptSecret, decryptSecret } from "./vault";
import { validTransferAmount } from "./transfer-rules.mjs";

const PURPOSE = "anyway-email-escrow-v1";
const fields = ["id","network","sender","contact","asset","amount","expiresAt"] as const;
function binding(input: any) {
  const b = Object.fromEntries(fields.map(k => [k, String(input?.[k] ?? "")]));
  if (b.network !== "testnet" || !/^[a-zA-Z0-9_-]{6,40}$/.test(b.id) ||
      !Stellar.StrKey.isValidEd25519PublicKey(b.sender) ||
      !/^\S+@[^\s@]+\.[^\s@]+$/.test(b.contact) || b.contact.length > 160 ||
      !["USDC","XLM"].includes(b.asset) || !validTransferAmount(b.amount) ||
      !Number.isFinite(Date.parse(b.expiresAt))) throw Error("Invalid escrow reservation.");
  return b;
}
export function reserveEmailEscrow(input: any) {
  const b = binding(input);
  const now = Date.now(), expiry = Date.parse(b.expiresAt);
  if (expiry <= now || expiry > now + 31 * 86400000) throw Error("Invalid claim window.");
  const keys = Stellar.Keypair.random();
  const destination = keys.publicKey();
  const ticket = encryptSecret(JSON.stringify({purpose:PURPOSE,b,destination,secret:keys.secret(),validUntil:now+180000}));
  return {destination,ticket};
}
export function resolveEmailEscrow(record: any, ticket: unknown) {
  if (typeof ticket !== "string" || ticket.length > 4096) throw Error("Missing escrow reservation.");
  const expected = binding(record);
  const value = JSON.parse(decryptSecret(ticket));
  if(value.purpose !== PURPOSE || value.validUntil <= Date.now() ||
     !Number.isFinite(value.validUntil) || fields.some(k => value.b?.[k] !== expected[k]) ||
     value.destination !== record.destination ||
     Stellar.Keypair.fromSecret(value.secret).publicKey() !== record.destination)
    throw Error("Escrow reservation does not match the approved payment.");
  return String(value.secret);
}
