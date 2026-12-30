# Anyway submission pack

Stellar Hacks: Full Orbit. Extended deadline 1 Jan 2027, 6:00pm WAT (17:00 UTC, confirmed on the official DoraHacks event page on 30 Dec). Original deadline was 29 Dec 2026, 9:00pm WAT. Target submit well before the deadline, after Tomiwa approval. The live product is deployed on Vercel at https://anyway.treshtech.dev. Old sendanyway.treshtech.dev web links redirect there. Nothing has been registered or submitted on DoraHacks yet. Source is pushed to https://github.com/Shelflife-NG/send-anyway and Vercel deploys production from main.

## Exact DoraHacks draft preview

Title: Anyway

Tagline: Send money by email, even if they are not on Stellar.

Description:

On Stellar, a USDC receiver needs an account and a trustline to the exact issuer before a normal payment works. No trustline, payment fails. Every wallet, payroll, remittance, marketplace, and creator app that pays new users rebuilds the same workaround: send to email, hold with a claimable balance, make the receiver ready, refund if unclaimed.

Anyway is that layer as infrastructure. One API checks the destination, routes direct when the receiver is ready, and holds the money behind a claim link when they are not. The claim page makes the account and trustline ready, then the money lands. The sender sets expiry, 48 hours, 7 days by default, or 30 days. Unclaimed money returns to the sender. Signed webhooks report waiting, landed, claimed, and returned, each with transaction hash proof.

What works now, on Stellar testnet with real transactions: destination check, direct payment, claimable balance send to email or address, claim page that creates the account and trustline then claims, expiry reclaim, signed webhooks, dashboard with send detail and webhook log, TypeScript SDK, API docs, pricing page, and wallet-signed sends from Varial (formerly Freighter), xBull, LOBSTR, or a mobile wallet.

Honest status: Test and Live both sign in the user wallet. Test USDC comes from an internal testnet issuer, not Circle USDC. Live mode uses Circle USDC on Stellar mainnet. Sponsored reserves make new receivers ready at claim; live sponsoring needs the sponsor wallet funded with XLM. Builder API keys, developer Resend and webhook settings are built. Claim email and OTP delivery are live through Resend on the verified sendanyway.treshtech.dev domain, tested in a real inbox, with SendPulse fallback built for when Resend hits its limit or is down (Brevo closed the account for sending on 24 Dec 2026); SendPulse account/domain/env setup is still pending, the same branded templates serve both, and a real SendPulse-delivered email is not proven yet. Licensed cash-out is not built yet; Owllet Pay is the Nigeria/Africa roadmap plan. Privacy and Terms pages are live; legal review, support/data deletion, monitoring/incident process, billing enforcement, sponsor alerts and independent security review remain in the prioritised finalisation plan before public live-money launch.

Pricing: first 20 claimed sends free, then $0.10 per claimed send, or monthly plans from $29 for 500 included. Only landed or claimed sends are billed.

AI assistance was used for research, coding, and documentation, disclosed here. The team understands and can explain the implementation.

Team: Tomiwa Sanni, Festus, Faith Ojo. Roles and DoraHacks accounts to confirm before submit.

Live product: https://anyway.treshtech.dev
Repo: https://github.com/Shelflife-NG/send-anyway. Still to fill at submit time: product video URL.

Testnet proof hashes:
- Claimable create, 40 test USDC waiting: a21f12f06c8740767b38e05421e02abe74280e6bcc083be6f62540fa9f8dfb8f
- Claim after account made ready: c73a6798811a5f7054000e57e284b96797974782866938fbf56ddd8606faab88
- Direct payment to ready account: dd79b0589191c67b110b5905dfc2cd53841b6d928a342acd208346266c73c742
- Reclaim after expiry: b40976b862940fd6fd6b9902a57b47b384538b491595701c9ab1c86096f1568b
- XLM claimable send: 8e20ce1771cd40d98f4f5af8497cc434babd4fb36f96bcb34812aa9a480d201c

## Product walkthrough script, under 3 minutes

0:00 Problem. "On Stellar, if the receiver has no trustline, your USDC payment bounces. The receiver has to set up before you can pay them. That is backwards."
0:20 Landing and dashboard. Show destination check panel, waiting, claimed, returned states.
0:40 New send. Send 25 test USDC to an email with no account, expiry 7 days. Status waiting, claim link appears, transaction hash shown.
1:10 Claim in a fresh browser. Amount first, claim button, account made ready, money lands, receipt hash.
1:40 Back to dashboard. Status claimed, webhook send.claimed in the detail drawer.
2:00 Connect a wallet, send to an email, open the claim link, and claim on testnet.
2:20 Docs and pricing. SDK snippet, first 20 claimed free, pay only when money lands.
2:40 Close. "Anyway. Pay people before they understand trustlines. Testnet today, sender-sponsored reserves in production."
Record at 1440 wide, wallet connected, claim link copied before recording. Say testnet and test USDC plainly once.

## Public repo instructions

1. Done: source pushed to https://github.com/Shelflife-NG/send-anyway, clean of secrets, data/, node_modules/ and .next/. Public logo images uploaded to public/.
2. Done: Vercel project send-anyway connected to the repo; push to main deploys https://anyway.treshtech.dev.
3. Confirm README run steps from a clean clone before submit: npm install, npm run dev, open localhost:3210, npm test, npm run build.
4. Fill video URL into the DoraHacks draft above, show Tomiwa the exact final text, submit only on his approval.

## Readiness checklist

- [ ] Tomiwa approves final design
- [x] Resend domain verified (DNS), claim email and OTP tested in a real inbox
- [ ] Live sponsor wallet funded with XLM
- [ ] Festus email, role, DoraHacks account
- [ ] Faith role and DoraHacks account
- [x] GitHub repo pushed and verified (Shelflife-NG/send-anyway), Vercel Git deploy verified
- [x] Live product deployed on Vercel
- [ ] Live product checked by Tomiwa in his browser, wallet approval tested
- [ ] Product video recorded and uploaded
- [ ] DoraHacks BUIDL filled from exact preview above
- [ ] Tomiwa approves exact submission, then submit before 29 Dec 9:00pm WAT
- [x] Privacy Policy and Terms pages live at /privacy and /terms, footer-linked
- [ ] Finalisation P0 launch gate understood: legal review, support/data deletion, monitoring/incident, billing enforcement, sponsor alerts/caps, security review, backups/restore, domain/email deliverability, accessibility. Full list in WHATS-LEFT.md. Hackathon submission must not claim these are complete until they are.

## Wallet, claim onboarding, email confirm, mistake flow

- Anyway Wallet for normal people: create passkey/browser wallet, import backup, connect Varial/xBull/LOBSTR/WalletConnect, balances, send, swap, receive QR, activity, private-key reveal and backup in More, cash out Coming soon. Anyway Send for builders: gate, overview, API keys, webhooks, transactions, receivers, own Resend/WalletConnect/webhook settings, API docs.
- Claim lands in the receiver's own wallet: create here, connect existing, or paste address. Sponsored reserves cover account plus trustline; fee bump covers claim fees. Testnet sponsor is the test issuer. Live needs funded `SPONSOR_SECRET` mainnet sponsor, set in Vercel only.
- Email confirm: 6-digit OTP to receiver email before claim. Resend domain verified and delivery tested in a real inbox.
- Mistake email: sender confirms receiver email twice before send. Before claim, sender signs to edit receiver email, resend fresh link, or cancel for refund in Transactions. Token rotates, old link dies, audit log records created/otp/email-confirmed/edited/resent/cancelled/claimed. Expiry return unchanged.
- Escrow key is encrypted server-side with `CLAIM_VAULT_KEY` (falls back to `WEBHOOK_SECRET`). Set a dedicated long random `CLAIM_VAULT_KEY` in Vercel before live money. Claim token is hashed at rest; secrets never returned by the sends API.
- Recovery honest: browser wallet loss plus backup loss is unrecoverable. Support can audit a send and, before claim, help the sender edit/cancel with sender signature. Support cannot recover a receiver wallet or reverse a claimed payment.


## Separate wallet and developer dashboard

Normal people use `/wallet`: balance, assets, send, receive, claim link, activity and options, with bottom navigation on mobile. Builders use `/developers`: API keys, webhooks, transactions, receivers and settings. Old `/dashboard` routes redirect to the right place. Logo: an upright A formed from the send sign, black on yellow.

## Brand, hero and signing notes for the demo

- Brand yellow #fdda24 with near-black #171400. Strong yellow landing; calmer yellow accents in wallet and developers; neutral dark mode with yellow accent. Exact generated A send-sign logo everywhere, never redrawn.
- Hero: "Send money by email, even if they are not on Stellar." Buttons: Open wallet, Developers.
- Pricing: first 20 claimed sends free, then pay per claimed send or monthly plans. Checking, waiting and returned sends are free. The infrastructure fee covers sponsor reserve capital and abuse limits.
- Cash out is Coming soon in the wallet. Roadmap: Owllet Pay for Nigeria and wider Africa off-ramp, then compare other free API off-ramp routes on KYC, fees, limits, settlement, refunds and support. Sender can choose to cover the receiver cash-out fee estimate.
- Signing: wallet approval deep-links open the chosen app on the approval screen, requests expire after 300 seconds and local waits time out plainly, wrong account or wrong Test/Live signatures are rejected before submit, LOBSTR is blocked in Test because it is mainnet-only.
