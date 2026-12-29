# Local Testnet-only smart account pilot

This is a separate localhost engineering harness, not a customer wallet, production dependency, or migration. It uses the pinned official Smart Account Kit 0.11.1 with the Stellar v0.8.0 account WASM and documented Testnet WebAuthn verifier. The SDK explicitly says the integration is unaudited.

Run `npm ci && npm run dev` in this directory. On localhost, click Create, register a passkey, and let Friendbot fund a randomly generated, browser-local Testnet fee payer. Deploy, fund the contract, send 0.1 Testnet XLM to a controlled Testnet address, disconnect and reconnect with the passkey. No production credentials, relayer bill, or real funds are needed. Do not reuse this test fee payer on Live. Its throwaway fee seed is encrypted in an isolated IndexedDB store with a non-exportable browser encryption key (not a wallet signer). A new device or clearing browser storage can lose the deployment derivation context: do **not** use the pilot as a recovery solution or store funds. It intentionally has no migration or customer-facing access.

Before any production integration: deterministic deployer plus independently controlled, allowlisted relayer; client-side passkey recovery with independently reviewed multisigner policy, actual lost-device recovery, authenticated email backup; audited SAC USDC interoperability and spend limits; budget/abuse review; independent security review and physical WebAuthn tests. This pilot currently exercises native Testnet XLM only. Never use a shared public SDK deployer as a fee source.

References: https://www.npmjs.com/package/smart-account-kit and https://github.com/stellar/smart-account-kit/blob/main/docs/deployments-protocol-27-2026-07-09.md


## Second passkey and recovery
Open the localhost URL (not 127.0.0.1, which is not a valid WebAuthn RP ID). Add a second passkey using another authenticator, approve the on-chain signer registration with the original passkey, then independently authenticate with the recovery passkey. Download the public metadata file and keep it separate from the primary device. A fresh browser can import it and must prove possession of the recovery passkey; the file contains no private key and is not an alternative to that passkey. The SDK validates immutable account birth, current WASM and exact live signer. This supports fresh-browser recovery without the original passkey or fee payer. It does not yet provide email-only recovery or a recovery path when both passkeys are lost. No production account is changed.

### Recovery integration
The Testnet pilot installs a threshold-one policy, enrolls a second passkey with the original, synchronizes the policy and checks its threshold. Recovery metadata contains no signing secret; a fresh assertion from the enrolled recovery credential is required. On 27 December 2026 a clean Chromium context containing only the synthetic recovery passkey restored the same account and signed a confirmed 0.1 Testnet XLM payment: `4a08edb2c715e6adcd190af681d629c2312449603f10d0dfa03c09e6631cd9a9`. This is an isolated pilot, not production wallet onboarding. Never transfer existing classic-wallet funds to this pilot.
