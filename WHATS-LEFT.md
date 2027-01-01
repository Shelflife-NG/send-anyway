# Remaining work — 1 January 2027

Current behaviour and evidence: [README.md](README.md) and [SUBMISSION.md](SUBMISSION.md).

Public Mainnet email transfer and sender-funded USDC setup are enabled through the managed authority. Do not fund the legacy sponsor as a launch prerequisite. A fresh Mainnet USDC settlement still needs a small, explicitly authorised real-money test. Existing Testnet ledger cases cover fresh, partial and ready recipients plus expiry/return. Do not label this as real-money settlement evidence.

## Remaining operational checks

- Independent security and custody review; qualified legal/compliance review before broader commercial operation.
- Real-device recovery, wallet backup and accessibility testing.
- Confirm production backup/restore drills, incident ownership, monitoring, alerting, email authentication and provider quota/bounce handling.
- Reconcile ledger and database on ambiguous settlement; keep the release gate and pause-new-sends control.
- Commercial billing is not enforced; proposed pricing is not a charge. Cash-out is not part of the current release.
- Review deployment and CI evidence for each release. Do not move real funds without approval.

The earlier sponsor-based onboarding notes describe a superseded deployment path; see Git history for the original plan.
