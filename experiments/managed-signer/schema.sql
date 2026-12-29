-- Separate signer service database. Do NOT run this in the application database.
-- A distinct ingestion role registers deposits only after independent chain
-- verification; signer runtime reads deposits and atomically records authority use.
CREATE TABLE IF NOT EXISTS verified_testnet_deposits (
  id text PRIMARY KEY, network text NOT NULL CHECK (network='testnet'),
  status text NOT NULL CHECK (status='waiting'), sender text NOT NULL,
  destination text NOT NULL, asset text NOT NULL CHECK (asset IN ('XLM','USDC')),
  issuer text NOT NULL, amount text NOT NULL, balance_id text NOT NULL UNIQUE,
  create_tx text NOT NULL, expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS claim_authorizations (
  id text PRIMARY KEY REFERENCES verified_testnet_deposits(id),
  balance_id text NOT NULL UNIQUE, jti text NOT NULL UNIQUE,
  tx_hash text NOT NULL UNIQUE, grant_expires_at timestamptz NOT NULL,
  authorized_at timestamptz NOT NULL DEFAULT now()
);
-- Grant only SELECT on deposits and INSERT/SELECT on claim_authorizations to
-- the signing service role after configuring the isolated database.
