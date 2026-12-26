-- Run in the same Neon database/branch selected for deployment.
SELECT current_database(), current_schema();
WITH expected(name) AS (
  VALUES ('sends'),('webhooks'),('receivers'),('wallet_activity'),('api_keys'),
  ('dev_config'),('users'),('wallet_email_links'),('wallet_backups'),('wallet_signin_codes'),
  ('request_limits'),('send_locks'),('webhook_jobs'),('proof_uses'),('transfer_intents')
)
SELECT name, CASE WHEN to_regclass('public.'||name) IS NOT NULL THEN 'OK' ELSE 'MISSING' END AS status
FROM expected ORDER BY name;
WITH expected(name) AS (
  VALUES ('sends_network_tx_unique_idx'),('sends_owner_page_idx'),('sends_sender_page_idx'),
    ('sends_owner_status_page_idx'),('sends_sender_status_page_idx'),('wallet_activity_page_idx'),
    ('wallet_activity_tx_idx'),('request_limits_expiry_idx'),('send_locks_expiry_idx'),
    ('webhook_jobs_due_idx'),('proof_uses_expiry_idx'),('transfer_intents_pending_idx'),('transfer_intents_one_pending_idx')
)
SELECT name, CASE WHEN to_regclass('public.'||name) IS NOT NULL THEN 'OK' ELSE 'MISSING' END AS status
FROM expected ORDER BY name;
-- Only counts, not addresses or history.
SELECT count(*) AS duplicate_transaction_groups FROM (
  SELECT network,lower(create_tx) FROM sends
  WHERE create_tx IS NOT NULL AND create_tx <> ''
  GROUP BY network,lower(create_tx) HAVING count(*)>1
) duplicates;

SELECT CASE WHEN EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.sends'::regclass AND tgname='sends_webhook_outbox' AND tgenabled <> 'D') THEN 'OK' ELSE 'MISSING' END AS webhook_outbox_trigger;
