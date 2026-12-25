/** Preserve configured vault compatibility, but never accept a known production key. */
export function vaultSecret() {
  const configured=process.env.CLAIM_VAULT_KEY || process.env.WEBHOOK_SECRET;
  if(configured) return configured;
  if(process.env.NODE_ENV==="production" || process.env.VERCEL==="1") throw new Error("Server encryption key is not configured.");
  return "send-anyway-local-vault-key-change-me";
}
