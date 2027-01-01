# Anyway — Stellar Hacks: Full Orbit

**Tagline:** Send money by email, even if the recipient isn't on Stellar yet.

Live: https://anyway.treshtech.dev  
Source: https://github.com/Shelflife-NG/send-anyway  
Docs: https://anyway.treshtech.dev/docs  
Developer dashboard: https://anyway.treshtech.dev/developers

## Submission description

Stellar's classic accounts need XLM reserves and a USDC trustline before receiving a normal USDC payment. That creates friction when a payroll, remittance, marketplace, creator platform or wallet needs to pay a first-time recipient. Anyway turns the repetitive onboarding, claim and recovery problem into payment infrastructure.

Senders enter an email or a wallet address. Email payments use Stellar claimable balances with complementary expiry conditions, inbox verification and an independent settlement authority. The recipient can claim into their own wallet. New USDC email payments include a precisely quoted sender-funded XLM allowance; the authority verifies the recipient's needs, enables USDC with their approval, settles the full amount and refunds unused XLM to the original sender in the same transaction. The sender can reclaim unclaimed funds after expiry. There is no early cancellation or recipient change.

Developers can integrate destination checks, wallet-signed transactions, recoverable recording, API keys, and signed webhooks. The wallet demonstrates the infrastructure rather than replacing the developer API.

## Judging evidence (not predicted scores)

| Criterion | Demonstration and evidence |
|---|---|
| Working product (30) | Public Live and Test mode, email claims, direct transfers, verified receipts, developer API/dashboard, expiry and automatic refund. Real Testnet activation ledger tests below; Mainnet XLM settlement previously tested, Mainnet USDC quote verified; full real-money USDC settlement not yet executed. |
| Innovation (25) | Stellar claimable balances paired with an exact native-XLM setup allowance, independent transaction-bound authority, recipient-approved trustline, atomic refund and recoverable recording. Uses Stellar primitives rather than hiding a platform subsidy. |
| Market fit (25) | Targets integrations paying people who may not have a prepared Stellar account. Reduces failed USDC delivery and recipient onboarding friction. Proposed usage-based developer pricing is not active; customer demand and revenue are not claimed as proven. |
| Code quality (20) | Typed SDK, isolated network credentials, exact-stroop validation, chain verification, signed recovery capabilities, idempotent webhooks, CI, repeatable SQL, isolated browser/API fixtures. No claim of completed independent audit. |

## Ledger evidence

USDC activation Testnet run: https://github.com/Shelflife-NG/send-anyway/actions/runs/53041848225

- Existing USDC-ready wallet: `84e035dbf670c4906ff6277178ace16cc37869db315de3466c46d9fc393c34cb` — 0 reserve used, 1.50003 XLM refunded, 0.00004 XLM fee.
- Fresh wallet: `e639e4163e6af676e3e410c2ef10de1aa3aaa2cea8f8afd34447c329f38f5e94` — 1.5 XLM reserve, 0.00001 XLM refunded, 0.00006 XLM fee.
- Active wallet missing trustline: `9d832eff7be0401bed3805bb36f543d4ce48af2cf19cfaf1cd54b7b016e312ae` — 0.5 XLM reserve, 1.00001 XLM refunded, 0.00006 XLM fee.
- Expired transfer recovered: `89b2bc51dab195dc19f0f423e094acc97b47a8cc1a57e43717dae2961bc87cdc` — both unclaimed balances recovered.

These are real Testnet transactions using disposable accounts and a test asset issuer; they are not Mainnet or Circle-issued USDC.

## Judge walkthrough

1. Open the public app and switch to Test mode. Create/connect a disposable wallet with test XLM and test USDC.
2. Send test USDC by email. Review the setup allowance, network fee and locked reserve.
3. Open the claim link in a fresh browser, verify the receiving email and create a wallet. Approve the claim, then inspect the receipt.
4. Show the sender Activity and automatic refund. Explain the expiry return. Show the existing-wallet example from the Testnet ledger evidence.
5. Open the developer dashboard, create a disposable API key with wallet approval, view the SDK quickstart and webhook setup. Never show secrets in the demo.

Local reproduction: see [README](README.md). Pricing is proposed; billing is not active. Direct bank cash-out and the smart-account experiment are not released production features. No real-money testing is needed for judges.

## Submission checklist

- Confirm team: Tomiwa Sanni, Festus, Faith Ojo; confirm roles and DoraHacks accounts.
- Add the final product video URL and verify the public project links.
- Review final entry and submit through DoraHacks only with owner approval.
- Disclose AI assistance for research, coding and documentation. The team is responsible for the implementation.

Deadline previously confirmed as 1 January 2027, 18:00 WAT; recheck the official event page before submitting. No submission is asserted here.
