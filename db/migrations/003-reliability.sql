-- Run on a Neon preview branch first, then production before merging PR.
-- Non-destructive; if duplicate transaction hashes exist it aborts.
BEGIN;
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM sends WHERE create_tx IS NOT NULL AND create_tx <> ''
    GROUP BY network, lower(create_tx) HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Duplicate sends exist; reconcile against Stellar before adding the uniqueness constraint';
  END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS sends_network_tx_unique_idx
  ON sends (network, lower(create_tx)) WHERE create_tx IS NOT NULL AND create_tx <> '';
CREATE INDEX IF NOT EXISTS sends_owner_page_idx ON sends (owner,network,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS sends_sender_page_idx ON sends (sender,network,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS sends_owner_status_page_idx ON sends (owner,network,status,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS sends_sender_status_page_idx ON sends (sender,network,status,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS wallet_activity_page_idx ON wallet_activity (wallet,network,created_at DESC,id DESC);
CREATE TABLE IF NOT EXISTS request_limits (
  key text PRIMARY KEY,
  count integer NOT NULL,
  reset_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS request_limits_expiry_idx ON request_limits(reset_at);
CREATE TABLE IF NOT EXISTS send_locks (
  key text PRIMARY KEY,
  token text NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS send_locks_expiry_idx ON send_locks(expires_at);
CREATE TABLE IF NOT EXISTS webhook_jobs (
  id text PRIMARY KEY,
  event text NOT NULL,
  send_id text NOT NULL REFERENCES sends(id),
  payload text NOT NULL,
  owner text,
  via_api boolean NOT NULL DEFAULT false,
  attempts integer NOT NULL DEFAULT 0,
  delivered boolean NOT NULL DEFAULT false,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  locked_until timestamptz
);
CREATE INDEX IF NOT EXISTS webhook_jobs_due_idx ON webhook_jobs(next_attempt_at) WHERE NOT delivered AND attempts<8;
CREATE TABLE IF NOT EXISTS proof_uses (key text PRIMARY KEY, expires_at timestamptz NOT NULL);
CREATE INDEX IF NOT EXISTS proof_uses_expiry_idx ON proof_uses(expires_at);
-- Queue delivery in the same transaction as a transfer insert/status transition.
CREATE OR REPLACE FUNCTION enqueue_send_webhook() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  event_name text;
  event_id text;
BEGIN
  IF TG_OP='UPDATE' THEN
    IF OLD.status=NEW.status THEN RETURN NEW; END IF;
  END IF;
  event_name := CASE NEW.status
    WHEN 'waiting' THEN 'send.waiting'
    WHEN 'landed' THEN 'send.landed'
    WHEN 'claimed' THEN 'send.claimed'
    WHEN 'returned' THEN 'send.returned'
    WHEN 'cancelled' THEN 'send.returned'
    ELSE NULL END;
  IF event_name IS NULL THEN RETURN NEW; END IF;
  event_id := md5(NEW.id || ':' || event_name);
  INSERT INTO webhook_jobs(id,event,send_id,payload,owner,via_api)
  VALUES(event_id,event_name,NEW.id,json_build_object(
    'eventId',event_id,'event',event_name,'sendId',NEW.id,'status',NEW.status,
    'amount',NEW.amount,'asset',NEW.asset,'network',NEW.network,
    'createTx',NEW.create_tx,'claimTx',NEW.claim_tx,'expiresAt',NEW.expires_at,'at',now()
  )::text,NEW.owner,NEW.via_api) ON CONFLICT(id) DO NOTHING;
  RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER sends_webhook_outbox
AFTER INSERT OR UPDATE OF status ON sends
FOR EACH ROW EXECUTE FUNCTION enqueue_send_webhook();
COMMIT;
