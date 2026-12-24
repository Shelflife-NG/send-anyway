# Anyway dev/wallet UX fix checklist (2026-12-24)

Historical pre-refresh checklist, not evidence of the refresh passing QA. The approved refresh supersedes the developer gate, demo/cash-out UI and landing copy. See UI-REFRESH-QA.md for current status.

- [x] 1. Developer gate: first entry asks "Are you a developer?" Yes enters dev area, No goes to wallet. Return-to-wallet link inside dev area.
- [x] 2. Developers overview redesign: professional dashboard, stats and setup steps first, no API key form on first page.
- [x] 3. API keys live in their own section/page only.
- [x] 4. Developer settings/config: each dev saves own Resend API key, email-from, WalletConnect project ID, webhook URL/secret. Secrets encrypted server-side, never returned. Anyway's own product config stays separate.
- [x] 5. API docs in dev sidebar under a separator as external section; docs page has its own sidebar.
- [x] 6. Mobile menu button works (wallet + developers drawer), drawer footer stacks Money mode / Appearance without overflow.
- [x] 7. Remove "Website home" from wallet sidebar/drawer.
- [x] 8. White/yellow contrast fix (active nav text, circles, avatar).
- [x] 9. Dark mode colours make sense (yellow/white balance).
- [x] 10. Appearance only in Settings/More, system default, no top toggle.
- [x] 11. Remove harsh button/input outlines, keep subtle accessible focus.
- [x] 12. Audit buttons that stopped working, fix click flows.
- [x] 13. Build, tests, screenshots mobile light/dark dev + docs + drawer, deploy, live check.

## Added 2026-12-24 (later tasks, all)
- [x] 14. Exact generated logo image everywhere (nav, wallet, developers, claim, favicon, OG/Twitter, email), no SVG redraw, cache-bust version query.
- [x] 15. Old yellow landing restored: strong yellow nav/hero/CTA. Yellow reduction kept in wallet/developers only.
- [x] 16. Developer nav fixed: desktop Developers goes to /developers, mobile API docs labelled correctly, no duplicates.
- [x] 17. No WalletConnect label in developer nav top; wallet name/address only, old saved sessions sanitised.
- [x] 18. Dashboard header: menu left, Live/Test pill centre opening Mainnet/Testnet dropdown, profile right. Developer nav matches wallet nav, no address overflow on mobile.
- [x] 19. Bottom-nav items removed from wallet mobile drawer sidebar.
- [x] 20. API keys UI hierarchy, spacing, button alignment, dashed secret box; toast position/size fixed everywhere similar.
- [x] 21. API docs sidebar is a menu drawer on mobile, not chips taking the page.
- [x] 22. Landing mobile menu click fixed and tested (menu opens visibly, 6 links).
