# Anyway UI refresh: release review

24 December 2026. Implementation is for review on a separate branch; it is not a production deployment.

## What changed

- Wallet-first public navigation; factual example only, no fake interactive demo or automatic walkthrough. Pricing is planned, not active billing.
- Neutral financial surfaces with Anyway yellow reserved for key actions, consistent type, control spacing, forms, responsive navigation, dark theme and accessibility. No change to the official logo.
- Both send entry points use the same amount/recipient rules and a pre-approval review of the exact asset, amount, recipient, network, route, fee and (if applicable) locked reserve/deadline. No pre-filled amount, hidden extra cash-out amount or automatic transfer. Transaction signing still happens in the wallet.
- Claim steps keep email verification, creation/connection/paste choices and receipts. Expired claims are not described as refunds that already happened. Old claim links remain compatible; new packed data uses UTF-8.
- Home, Activity and developer reports are scoped to the selected Stellar network. Account actions are separated from transfer rows; repeated transaction events are deduplicated. Receivers use per-asset totals, not a sum of XLM plus USDC.
- Developer dashboard, keys, settings, webhooks, docs and pricing use succinct task-led labels. API-key creation/revocation still requires owner authorization; revoke gets an explicit confirmation. SDK examples distinguish checking, signing/submitting and recording.
- Removed inactive cash-out controls from current UI. Cash-out remains roadmap only. Earlier launch notes/checklists describe prior versions, not this refresh.

## Local verification

Commands: `npm run lint`, `npm test` (19 unit tests), `npm run build`, `git diff --check`. All passed before publishing. Browser runner: `scripts/browser-qa.mjs`; use local production build only. Test accounts are generated fresh, and all API/Horizon requests are intercepted. No real email, on-chain transaction, provider, database or private wallet was used.

The responsive matrix covers 22 route/state combinations × nine widths (320, 360, 390, 414, 768, 1024, 1280, 1440, 1920 px) × light/dark = 396 rendered page-level overflow checks, covering public pages, signed-in wallet tabs, standalone send, open/expired claim, existing/missing receipt and all developer pages. Local Chromium; tables/code may scroll within their own container. Screenshot checks of landing, wallet home, wallet send, claim and developer overview at 390/1440 in light and dark; no screenshots contain real user data.

Interactive verified fixture cases: correct/incorrect recipient email and empty amount, pre-approval review and edit, declined wallet approval, direct and claimable transfer records, standalone direct send, unsuccessful email with claim link fallback, incorrect and valid claim OTP and paste destination, expired claim, swap quote and approval, key create/reveal/hide/revoke incl. cancel, receiver network scope, wallet mobile menu/receive, developer and docs menu plus keyboard dismissal, not-found receipt. A separate isolated auth run verified sign-in, create/connect/import entry screens, local creation, PIN setup, sign-out and reopening the saved device wallet. Across the final layout/flow run and focused auth rerun, 12 interactive test groups passed and no uncaught page errors occurred.

## Not a production certification

Before merging or deploying:
- Test real Testnet payments, sponsored claim/reserve, cancellation/reclaim, retries/uncertain submissions and record reconciliation against Stellar and the production-like data store; verify actual inbox delivery, OTP, backup restore and webhooks with owned accounts.
- Test device passkeys and PIN/backup recovery, import, Varial, xBull, LOBSTR and WalletConnect on supported physical Android/iOS and desktop environments. Mocked signing verifies frontend flow, not external wallet compatibility.
- Inspect preview at zoom/landscape, with keyboard, screen reader and reduced motion. Fix any remaining accessibility issues.
- Verify legal, support, billing, launch and sponsor gates. Existing client-side protections cannot guarantee preventing all duplicate transfers across reloads; reconcile ambiguous transactions before retrying.
- No real funds moved or production release authorized here.

## Second pass, 25 December 2026

The revised branch goes beyond the earlier visual refresh. See the documentation repository's 12-engineering-readiness.md for the release gates.

- Homepage now starts a real, unsent transfer draft. Pricing is still planned, with explicit free-start and delivery-based terms. No invented checkout, popularity claim or active billing.
- Direct wallet routes, direct mobile Send, Home Swap/Claim, visible first-device backup prompt, grouped Settings, balance privacy, contextual help, actual asset identification marks, improved docs gutter and a developer API tester.
- Scoped, paginated list reads and chain-verified record/receipt handling; browser owner session cookie, no known production vault key fallback, stricter claim verification and webhook target checks. Existing URL bookmarks/legacy API list contract retained.
- Tests: TypeScript and production build, 19 unit tests; 9 real HTTP/SDK integration test groups against a local server and controlled Horizon fixture; 450 layout checks (25 routes/states x 9 widths x 2 themes). Browser flow regression checks cover send, approval cancellation, claim/email fallback, swap, receipts, API keys, navigation, pagination, privacy toggle and API tester. A first-creation backup CTA race was found and corrected. The final full run passed all 15 interaction groups and all 450 layout checks, with zero browser page errors.
- No real funds or real production credentials used. External provider delivery, live database migration, native mobile wallet handoffs, penetration/security audit, concurrency/replay protection, durable reconciliation and legal/billing remain release gates. Do not represent a successful local fixture test as a complete mainnet security audit.

## Third pass — production reliability and mobile regressions (25 December 2026)

- Shared database client fails closed in deployment without DATABASE_URL; no production runtime DDL. Full additive schema, verification query and rollback-only DB fixture script in db/. New transaction hash uniqueness, distributed rate limits, mutation leases, signature replay protections and transactional webhook outbox. Receiver aggregates now use the entire owner/network history; status filters run before pagination. Payment record persisted before claim email; browser prevents a second send while recording is unconfirmed and offers a same-transaction retry.
- Mainnet sponsorship disabled unless explicitly enabled after a security review. Setup signing now requires a time-limited, transaction-hash-bound server grant plus wallet signature. Reject arbitrary subsidy transactions and cap covered setup/claim requests. Email linking cannot silently overwrite an existing link; backup approval covers ciphertext; onboarding preferences saved only after email verification.
- Mobile information popovers use a viewport-aware portal, status filters scroll horizontally, empty-state table cells remain visible, settings row actions stack when necessary, receive facts align and bottom navigation clearance increased. New interaction geometry checks across 320–1024 px.
- Local production build, TypeScript, 19 unit tests and 12 actual local HTTP/SDK fixture groups pass. Real Stellar Testnet run with disposable accounts: account funding, trustline, direct XLM and test USDC payment plus API record/receipt, claimable balance create + claim + receipt, server pagination, expiry with early-return rejection and actual on-chain return, and sponsored XLM wallet setup with transaction-bound approval all passed (eight groups). No mainnet payment, real email or production credential used. Actual Testnet uses isolated local storage, not Neon.
- GitHub Actions Reliability QA run #1 passed: PostgreSQL 16 schema installed twice, verification and rollback-only database fixtures, HTTP/SDK tests, 450 browser layout checks and all interaction groups with zero uncaught page errors. The browser suite ran in GitHub Actions because the local Chromium executable was unavailable. Confirm real Neon preview before merge.
- Do not treat this as a mainnet security certification. Remaining gates: real Neon and restored wallet backup, OTP/provider delivery, webhook retries and crash recovery, durable pre-submission intents/chain reconciliation, native wallet handoff, independent security review, billing/legal launch checks.

## Fourth pass — interrupted transfer recovery (26 December 2026)
- Production health observed 503 migration-required, database connected. The observed testnet transfer was successfully created as an unclaimed balance; no new transfer or mutation was attempted on the user's wallet.
- Both UI send entry points check recording readiness before approval, journal signed transfer metadata encrypted before broadcast, persist a scoped recovery capability, then reconcile the verified transaction hash. Fee-bump outer hash bound before broadcast. Browser retries automatically; authenticated jobs reconcile without rebroadcasting. A terminal no-payment result requires indexed ledger time beyond the signed envelope's expiry.
- Corrected incoming claimable balance direction and neutral amounts until claimed; Receive can discover pending balances even for unactivated accounts and restore missing address-only transfers with the recipient's non-broadcast signature. Fixed direct-address claim GET returning a masked destination that could not match the recipient.
- Balance refresh/info removed; USDC setup moved outside the balance summary; automated refresh on focus/interval; responsive approval controls.
- Requires full schema/migration 004 and a configured scheduler. Production Neon and actual user's claim are not verified after migration. The API and browser fixture suites and opt-in scripts/recovery-qa.mjs cover the new flow. No real funds used.


## Address delivery and network choice (26 Dec)
- Wallet and standalone send use direct payment for eligible addresses, create-account for unactivated XLM addresses with sufficient current network reserve, and refuse USDC if the address is inactive, the exact trustline is missing/unauthorized or capacity is insufficient. Existing address claims remain recoverable. Email retains claim links; Live email is blocked while sponsorship is unavailable.
- Fresh wallet sessions default to Live, existing saved network preferences are preserved. Practice mode is under Settings > Advanced; both changes require confirmation and claim links do not overwrite the wallet network.
- Developer destination check accepts directOnly: true; default legacy API behavior remains intact. SDK adds an optional fourth check argument.
- TypeScript, 21 unit tests, optimized build and 14 local HTTP API/SDK fixture test groups passed, including signed XLM create-account journal/record verification. New browser regressions cover confirmation, missing trustline, inactive account and XLM minimum/activation review; local Chromium executable is missing, so browser execution is delegated to PR CI. No mainnet funds used.


## Tablet and transaction detail regression pass (26 Dec)

- Tablet (768–1099 CSS px): navigation rail; desktop full sidebar; phone bottom navigation only. Center content within the available workspace.
- Settings: General (appearance, balance visibility, wallet, developer link), Security, Advanced (Test mode).
- Unified Activity with type filter and direction icons. Pending, returned and cancelled amounts do not imply an incoming settled credit.
- Detail drawer overlays all navigation, scrolls independently, uses readable receipt grid and separates delivery status from transfer status. Conditional sender actions: resend/change email; cancel only where escrow supports it; legacy expiry return for sender only. Direct confirmed transfers are irreversible.
- Browser regression test covers 320, 390, 768, 900, 1024 and 1280 px, sharing fixture, navigation, cancellation confirmation, activity filter and menu layout. No real transfers in browser fixture suite.
- No new Neon SQL or Vercel variables are introduced by this UI patch. See SECURITY.md for real-money launch blockers.


### Visual refinement — 26 Dec
- Home Send, Receive, Swap and Claim icon backgrounds share the input surface token in both themes. Brand marks remain unchanged.
- Muted yellow is reserved for primary actions/marketing, neutral hover states replace border flashes/lift/shadows; form focus uses a single neutral border and keyboard focus remains visible.
- Browser regression checks compare action/input backgrounds, focused input border, and hover geometry across light/dark.
- Shared overlay layers reviewed: wallet/developer nav, developer and docs drawers, transfer details, WalletConnect picker, confirmation/approval and help sheets, native network dialog, toasts and popovers. Short viewports scroll within approval sheets; WalletConnect restores focus and traps keyboard navigation. Add compact-height regression tests for help, developer drawer and PIN approval.
