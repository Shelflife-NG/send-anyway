# Anyway competitive upgrade and Full Orbit release plan
30 December 2026 | Baseline main: 9f5decb2b42522df52ca1b5e1ba2095e2e7933fb

## Deadline and scope

DoraHacks' live Full Orbit page confirms the extension to January 1, 2027, 17:00 UTC (18:00 WAT). Submit well before that time. A video is optional; a working Stellar product, public repository, truthful run instructions and transaction proof are required. Protect the working Testnet path. Do not enable new Live email sends or move Mainnet funds to meet a hackathon deadline.

## Evidence boundaries

On December 30, AllScale's actual public app displayed a split-panel registration screen with email, explicit acceptance of terms, optional marketing consent, language selector, FAQ and version. Authenticated account, settings and transfers were not accessed. Its documented functionality comes from its own product pages, changelog, agreement and security page. No competitor payment or security test was performed. Anyway's current public sign-in screen and baseline source were inspected; historical Testnet evidence is distinguished from fresh UI/QA checks. Do not infer another company's private deployment architecture or treat marketing claims as verified technical results.

| Area | AllScale (documented or visible) | Anyway (baseline source / existing evidence) | Upgrade disposition |
|---|---|---|---|
| First run / recovery | Email entry, passkey account and troubleshooting; optional promo consent | Sign-in / Create wallet, connect external wallet, encrypted recovery file; email recovery requires recovery code | P0: show the 2 paths clearly, prominent help, verify explicit consent and accessible labels, retain wallet models |
| Wallet and balances | Multiple EVM assets/networks, move funds, history | Stellar XLM and USDC, swap, QR receive, wallet or built-in account, separate smart account route | P0: verify real balances and exact assets; don't add bridges or networks just for feature count |
| Send / claim | Claim link, amount, sender, message, deadline, choice of EVM wallet/email sign-up | Email-first delivered claim, OTP bound to intended email, direct Stellar transfer when ready, Testnet authority | P0: real sender-to-recipient browser flow; more readable review, claim status and expiry; no new payment semantics |
| Tracking / receipts | History and status cards; filter/search; share public progress receipt | Activity filter and pagination; receipt endpoint verifies on Stellar, exposes masked participants and transaction reference; prior UI rounded default decimal display | P0: explicit payment state, correct transaction meaning, precision and print/save; extend expired status polling; P1: proper server-backed recipient search / status summary |
| Failure / reclaim | Cancel and expiration/refund features described; historical docs conflict | Reclaim after expiry; early refund rejected by Stellar in Testnet; retry reconciliation and webhook outbox | P0: preserve own authorization, ensure expiry and returned states; do not introduce early cancel or automatic refund without review |
| Settings | Language, connected apps, security, recovery, help, About, update check | General, Security, Advanced; theme, balance masking, wallet connection, recovery and transaction PIN | P0: help and legal links, accessible inputs; P1: account security overview, recovery verification, device/session actions only if backed by real capability |
| Developer platform | Claim Link payout API, signed webhooks, scoped credential, amount/session/expiry limits | Wallet-signed record, scoped hashed API keys, HMAC webhooks, durable outbox, API/SDK/docs; developer and product mail separated | P0: prove auth/replay/idempotency and job retry; P1: scoped API permissions and expiry, delivery history and safe replays; later batch payout with separate signer review |
| Security and trust | Public version-bound BlockSec EIP-7702 review; passkey recovery protection described | CSP, PIN/email encrypted backup, rate limits, independent Testnet authority built with Privy/Cloudflare/Neon; no independent review | P0: disclose exactly what has been tested, list security boundaries; independent review remains release requirement. Do not claim parity |
| Infra/operability | Public docs show signed webhooks and payout limits, not internal infrastructure | Separate network-specific workers, Neon durable records and locks, HMAC webhook jobs, reconciliation endpoint, dual mail providers; mainnet authority not active | P0: verify real scheduled jobs, alerting, delivery bounce/retry, isolation and restore; no new costly provider or migration merely for parity |
| Commercial scope | Payroll, invoicing, checkout, banking, card, MCP | Email-first person-to-person transfer + developer rails; cash-out and pricing enforcement not complete | Later: choose from user demand, compliance and economics; do not imply these are submission-ready |

## Work sequence

### Today: improve the experience without changing custody
- Receipt presentation, exact amount (including 7 decimal places), payment status vs funding transaction, printed snapshot export and expiry refresh. Respect existing receipt API privacy boundary.
- Settings links to existing guides, privacy and terms; accessible email verification and PIN field names. Keep existing approval, backup, signing and network-switch behavior intact.
- Capture before/after from isolated synthetic receipt states and responsive test fixtures. Require a green review PR before shipping. Extend browser fixture checks for waiting/claimed/expired/returned/unknown, wallet and test network.
- Subsequent UI refinement: make claim amount and next action prominent, countdown from server deadline, distinguish reserve from fee; keep unsuccessful and uncertain states honest.

### December 31: prove reliability and make judge access boring
- Real browser sender opens Test mode, confirms email and encrypted backup where required, transfers nominal test USDC, recipient opens actual branded email and types actual OTP without exposing it in recording, claims to a ready wallet or completes setup, checks received amount and verified receipt. Test new recipient, existing wallet, wrong code, repeat click, expired and reclaimed, bad connection and resume on separate browser/device. Use synthetic controlled accounts, no real funds.
- Run dependency audit, type check, build, app/authority unit and end-to-end tests against isolated DB; preserve older ledger confirmation, repeat new flows. Physical mobile remains separate and must be identified as such.
- Infrastructure: verify scheduled invocation of authenticated /api/jobs (reconcileIntents, reconcileClaims, HMAC webhook retry) via actual redacted execution proof. Assert recovery after transient Horizon/DB/provider outage, at most one payout and webhook delivery retry count. Add operational runbook, error counters and redacted alerts for failed/stuck/dead-letter jobs, low reserve, failed mail, missing execution and database failures. Avoid adding secrets, email, OTP, claims or amounts to logs. Confirm quota with actual controlled run before promising throughput. Preserve current Cloudflare Testnet/Mainnet isolation and all funding gates. Verify backup and restore using disposable test data.
- Build a security evidence page or document that identifies specific code commits, testnet hashes and limitations. Publish no secrets, no private emails, no actual vulnerability that exposes customers. AllScale's real audit is materially stronger independent evidence; seek one for Anyway before substantial Live funds. A self-review is not independent assurance.

### January 1: submission freeze and evidence
- Recheck public judge URL unauthenticated, README accuracy, actual testnet proof links and submission form. Include final video if approved, otherwise submit without it rather than miss cutoff. Submit well before 18:00 WAT; only user-approved submission. 
- Keep the tested revision stable through judging. No new mainnet email payments, funding, claim policy changes, automated withdrawals, or newly added provider accounts.

## Reference links

- https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail
- https://app.allscale.io/
- https://www.allscale.io/products/claim-link
- https://www.allscale.io/posts/claim-link-send-stablecoins-via-a-link
- https://www.allscale.io/changelog
- https://www.allscale.io/security
- https://www.allscale.io/agreement
- https://www.allscale.io/mcp
- https://github.com/Shelflife-NG/send-anyway

AllScale's Claim Link historical timestamps differ across sources. Its changelog dates the initial feature to August 3 and English launch article August 4; subsequent product status changed. Do not repeat the November localized timestamp as the definitive launch day. The competitor's dated feature descriptions are evidence of product direction, not a verified current authenticated experience.
