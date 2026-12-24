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
