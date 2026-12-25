-- Disposable preview/test database only. Transaction rolls back all fixture rows.
BEGIN;
INSERT INTO sends(id,amount,asset,issuer,destination,contact,route,status,created_at,expires_at,create_tx,network,sender)
VALUES ('qa-schema-example','1','XLM','native','qa','qa','claimable','waiting',now(),now()+interval '1 day','qa-schema-hash','testnet','qa');
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM webhook_jobs WHERE send_id='qa-schema-example' AND event='send.waiting') THEN
    RAISE EXCEPTION 'Missing transactional webhook outbox entry';
  END IF;
  BEGIN
    INSERT INTO sends(id,amount,asset,issuer,destination,contact,route,status,created_at,expires_at,create_tx,network,sender)
    VALUES ('qa-schema-duplicate','1','XLM','native','qa','qa','claimable','waiting',now(),now()+interval '1 day','qa-schema-hash','testnet','qa');
    RAISE EXCEPTION 'Duplicate transaction was accepted';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
END $$;
UPDATE sends SET status='claimed' WHERE id='qa-schema-example';
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM webhook_jobs WHERE send_id='qa-schema-example' AND event='send.claimed') THEN
    RAISE EXCEPTION 'Missing claim event';
  END IF;
END $$;
ROLLBACK;
