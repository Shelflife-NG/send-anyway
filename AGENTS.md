<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Product UX rules (Anyway)

- Keep one primary task per screen. Use focused routes, tabs or accessible dialogs for secondary tasks; do not stack unrelated forms or use a disclosure dropdown as a navigation menu.
- Use clear labels, short state/validation messages and consistent 16–24px spacing. Keep documentation in the blog or API docs; use concise contextual information icons only where useful. Preserve safety-critical payment and recovery disclosures.
- Prefer visible segmented choices for two or three values; use a focused dialog for longer selections. Keep touch targets at least 44px. Keep the existing brand and navigation.
- Before production deployment, run fixture-based browser regression at mobile, tablet and desktop widths in both themes, review the screenshots and verify the payment/recovery paths. Never move real funds for UI QA.
