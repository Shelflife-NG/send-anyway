# Managed escrow signer (Testnet adapter only)
This proof of concept validates an exact two-operation classic Stellar claim/payout and requests a raw Ed25519 signature from Google Cloud KMS (EC_SIGN_ED25519). It checks the signature against the expected public key locally before returning XDR. Unit tests use a generated ephemeral key and mocked KMS, not a deployed resource.

The signer intentionally has no public API, no broadcaster, and no integrations into the live app. Its inputs must originate in a separately controlled authorization service that verifies the recipient grant and immutable ledger record itself. Do not expose it or accept record/grant timestamps from browsers or the app server. Per-transfer keys, workload identity, IAM isolation, replay controls, revocation, budgets, monitoring and lifecycle/provisioning remain to be implemented and independently reviewed. The existing app escrow key is NOT migrated to this service. Do not enable Live email. Google KMS incurs cost; assess the key-per-transfer economics before adoption or prefer an independently audited contract.

Reference: https://cloud.google.com/kms/docs/algorithms
