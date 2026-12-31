-- Run on a separate Neon database owned by the email authority, not the app.
CREATE TABLE IF NOT EXISTS email_escrows (
 id text PRIMARY KEY, network text NOT NULL CHECK(network IN ('testnet','mainnet')),
 sender text NOT NULL, contact text NOT NULL, destination text NOT NULL,
 asset text NOT NULL CHECK(asset IN ('XLM','USDC')), issuer text NOT NULL,
 amount text NOT NULL, expires_at timestamptz NOT NULL, ticket_hash text NOT NULL UNIQUE,
 bound_hash text UNIQUE, balance_id text UNIQUE, claim_token_hash text,
 otp_hash text, otp_expires_at timestamptz, otp_sent_at timestamptz,
 otp_attempts integer NOT NULL DEFAULT 0, otp_send_count integer NOT NULL DEFAULT 0,
 grant_hash text, grant_expires_at timestamptz, payout_recipient text,
 payout_hash text UNIQUE, payout_xdr text, payout_valid_until timestamptz,
 settled_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS authority_locks (
 key text PRIMARY KEY, holder text NOT NULL, expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS authority_resend_proofs (
 proof_hash text PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now()
);


-- Nullable for legacy single-balance claims; idempotent upgrade.
ALTER TABLE email_escrows ADD COLUMN IF NOT EXISTS activation_deposit text;
ALTER TABLE email_escrows ADD COLUMN IF NOT EXISTS claim_fee_allowance text;
ALTER TABLE email_escrows ADD COLUMN IF NOT EXISTS activation_balance_id text;
CREATE UNIQUE INDEX IF NOT EXISTS email_escrows_activation_balance_unique ON email_escrows(activation_balance_id) WHERE activation_balance_id IS NOT NULL;
