-- Sender-funded activation metadata. Nullable for legacy records.
ALTER TABLE sends ADD COLUMN IF NOT EXISTS activation_deposit text;
ALTER TABLE sends ADD COLUMN IF NOT EXISTS claim_fee_allowance text;
ALTER TABLE sends ADD COLUMN IF NOT EXISTS activation_balance_id text;
ALTER TABLE sends ADD COLUMN IF NOT EXISTS activation_refund text;
ALTER TABLE sends ADD COLUMN IF NOT EXISTS activation_used text;
ALTER TABLE sends ADD COLUMN IF NOT EXISTS claim_settlement_fee text;
CREATE UNIQUE INDEX IF NOT EXISTS sends_activation_balance_unique ON sends(network,activation_balance_id) WHERE activation_balance_id IS NOT NULL;
