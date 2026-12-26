BEGIN;
CREATE TABLE IF NOT EXISTS transfer_intents (
  id text PRIMARY KEY, network text NOT NULL, sender text NOT NULL, inner_hash text NOT NULL,
  tx_hash text NOT NULL, capability_hash text NOT NULL, payload_enc text NOT NULL,
  expires_at timestamptz NOT NULL, completed boolean NOT NULL DEFAULT false,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(network,inner_hash)
);
CREATE INDEX IF NOT EXISTS transfer_intents_pending_idx ON transfer_intents(next_attempt_at) WHERE NOT completed;
CREATE UNIQUE INDEX IF NOT EXISTS transfer_intents_one_pending_idx ON transfer_intents(network,sender) WHERE NOT completed;
COMMIT;
