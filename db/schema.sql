create table if not exists sends (
  id text primary key,
  amount text not null,
  asset text not null,
  issuer text not null,
  destination text not null,
  contact text not null,
  note text not null default '',
  route text not null,
  status text not null,
  created_at timestamptz not null,
  expires_at timestamptz not null,
  create_tx text,
  claim_tx text,
  balance_id text,
  claim_public text,
  network text not null default 'testnet',
  sender text,
  owner text,
  via_api boolean not null default false,
  email_status text,
  email_id text,
  email_sent_at timestamptz,
  email_provider text,
  email_fallback boolean not null default false,
  email_error text,
  reminder_id text,
  reminder_at timestamptz,
  escrow_secret_enc text,
  claim_token_hash text,
  otp_hash text,
  otp_expires_at timestamptz,
  otp_verified_at timestamptz,
  audit text,
  updated_at timestamptz not null default now()
);

create table if not exists webhooks (
  id text primary key,
  event text not null,
  send_id text not null references sends(id) on delete cascade,
  signature text not null,
  delivered boolean not null default false,
  attempts integer not null default 1,
  target text,
  at timestamptz not null
);

create table if not exists receivers (
  contact text primary key,
  destination text,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  send_count integer not null default 0
);

create table if not exists api_keys (
  id text primary key,
  owner text not null,
  name text not null,
  prefix text not null,
  hash text not null unique,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  last_used_at timestamptz
);

create table if not exists dev_config (
  owner text primary key,
  email_from text not null default '',
  webhook_url text not null default '',
  resend_key_enc text,
  walletconnect_id_enc text,
  webhook_secret_enc text,
  updated_at timestamptz not null default now()
);

-- Upgrade earlier installations without deleting their records.
alter table sends add column if not exists owner text;
alter table sends add column if not exists via_api boolean not null default false;
alter table sends add column if not exists email_status text;
alter table sends add column if not exists email_id text;
alter table sends add column if not exists email_sent_at timestamptz;
alter table sends add column if not exists email_provider text;
alter table sends add column if not exists email_fallback boolean not null default false;
alter table sends add column if not exists email_error text;
alter table sends add column if not exists reminder_id text;
alter table sends add column if not exists reminder_at timestamptz;
alter table sends add column if not exists escrow_secret_enc text;
alter table sends add column if not exists claim_token_hash text;
alter table sends add column if not exists otp_hash text;
alter table sends add column if not exists otp_expires_at timestamptz;
alter table sends add column if not exists otp_verified_at timestamptz;
alter table sends add column if not exists audit text;
alter table webhooks add column if not exists attempts integer not null default 1;
alter table webhooks add column if not exists target text;
create index if not exists sends_created_at_idx on sends (created_at desc);
create index if not exists sends_status_idx on sends (status);
create index if not exists sends_owner_idx on sends (owner);
create index if not exists sends_sender_idx on sends (sender);
create index if not exists webhooks_at_idx on webhooks (at desc);
create index if not exists api_keys_owner_idx on api_keys (owner);

create table if not exists wallet_activity (
  id text primary key,
  wallet text not null,
  kind text not null,
  title text not null,
  detail text not null default '',
  amount text not null default '',
  asset text not null default '',
  status text not null default 'done',
  network text not null default 'testnet',
  tx_hash text not null default '',
  send_id text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists wallet_activity_wallet_idx on wallet_activity (wallet, created_at desc);
create unique index if not exists wallet_activity_tx_idx on wallet_activity (wallet, kind, tx_hash) where tx_hash <> '';

create table if not exists wallet_email_links (
  email text primary key,
  public_key text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists wallet_email_links_key_idx on wallet_email_links (public_key);

create table if not exists wallet_signin_codes (
  email text primary key,
  code_hash text not null,
  pending_public_key text not null default '',
  expires_at timestamptz not null,
  attempts integer not null default 0
);

create table if not exists wallet_backups (
  email text primary key,
  public_key text not null,
  ciphertext text not null,
  salt text not null,
  iv text not null,
  iterations integer not null default 600000,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists users (
  email text primary key,
  public_key text not null default '',
  email_verified boolean not null default false,
  consent_promo boolean not null default false,
  consent_at timestamptz,
  consent_source text not null default '',
  survey jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index if not exists users_public_key_idx on users (public_key);
create index if not exists users_consent_idx on users (consent_promo) where consent_promo;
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

-- Sender-funded activation metadata. Nullable for legacy records.
ALTER TABLE sends ADD COLUMN IF NOT EXISTS activation_deposit text;
ALTER TABLE sends ADD COLUMN IF NOT EXISTS claim_fee_allowance text;
ALTER TABLE sends ADD COLUMN IF NOT EXISTS activation_balance_id text;
ALTER TABLE sends ADD COLUMN IF NOT EXISTS activation_refund text;
ALTER TABLE sends ADD COLUMN IF NOT EXISTS activation_used text;
ALTER TABLE sends ADD COLUMN IF NOT EXISTS claim_settlement_fee text;
CREATE UNIQUE INDEX IF NOT EXISTS sends_activation_balance_unique ON sends(network,activation_balance_id) WHERE activation_balance_id IS NOT NULL;
