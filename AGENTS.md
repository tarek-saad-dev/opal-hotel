# Opal Poolside — Repository Instructions

## Official brand (owner decision, 2026-11-28)
Use **Opal Poolside** / **OPAL POOLSIDE** / **أوبال بول سايد** consistently in all public and admin surfaces, SEO, translations and CMS content. The former name is retired; historical reference URLs and migration fixtures may retain it.

## Official logo supplied 2026-12-08
The owner supplied the official OPAL POOLSIDE RETREAT logo and requested website integration. Use the locally bundled mark in browser tabs, default header, loading screen and owner portal, and the full lockup in the footer. Preserve the approved CMS logo override and independent photo/content/noindex and booking gates. Keep the existing approved interface palette; use the logo's original blue, gold and turquoise on its own cream tile.

## CURRENT APPROVED DESIGN DIRECTION (updated 2026-11-17)
The owner has approved **Premium Frontend First**: a luxury/boutique hotel website inspired by Opal Poolside's original visuals, **not a literal replica**. Implement **Heritage Luxury × Modern Editorial**; add restrained premium refinements while retaining the hotel's character and recognizable reference content. The approved 2026-12-01 frontend API handover now authorizes staged integration of real booking, payment, events and agency features; backend changes remain outside this repository.

Read `docs/PREMIUM_UI_DIRECTION.md` for tokens, component scope and acceptance.

## Owner decision — production content (2026-11-20)
The owner asked to remove every "preview / illustrative / not enabled" message from the public site and to use the hotel's real information.
- Facts come from the hotel listing (opal-legacy.luxor-hotels-eg.com), rewritten in our own words, in `src/lib/hotel-content.ts`.
- No stock photography. Until the hotel's own photos are uploaded through the CMS, photo slots show a neutral brand panel (`/media/brand-panel.svg`, decorative, empty alt) and the gallery section is hidden.
- Forms (booking request, contact, review) post to the backend API (`src/lib/api-client.ts`, contract in `docs/BACKEND_API.md`). They show success only on a 2xx response and an honest error otherwise. A booking request is not a confirmed reservation and the UI says so.
- This supersedes the earlier "label illustrative imagery / forms must say they are not sent" rules below.

## Design and code rules
- Optimize first for excellent visual craft on desktop, tablet and mobile (EN + AR RTL).
- The previous `docs/reference-lock` inventory remains a *historical reference*, not the binding visual mandate after this new decision.
- Avoid heavy external UI libraries, repetitive card designs, generic gradients and flashy animation.
- Make photography the centerpiece; use clearly labelled illustrative imagery until the hotel owner supplies licensed photos and official logo. Never claim demo photos depict Opal Poolside.
- Treat CSS values as proposed design tokens, not measurements from the former website.
- Preserve functional accessibility (keyboard, aria labels, reduced motion, readable contrast).
- Booking uses backend-authoritative prices, availability and payment confirmation. Respect all public sales and QR gates; never fabricate inventory, accept payment based on redirect parameters, or retry a non-idempotent create automatically. Contact/review forms must never claim messages were sent without a successful API response.
- Deploy verified releases only; never enable unavailable public capabilities or search indexing without approval. Measure storage, verify rollback before pruning obsolete releases, preserve active production data and media, and clean temporary build artifacts after health checks.

## Production retention

Serialize production build, switch and cleanup with the same deployment lock. Target one active release, retain one temporary rollback until recovery is verified, and allow only one extra in-flight candidate. Resolve excess releases before another build. Use the read-only audit with the explicit rollback SHA; never automatically delete by age. See `ops/README.md`. Preserve private guest inbox data and offsite backups independently of release directories.

## Quality
Before merging changes, run or verify GitHub CI: `npm test`, `npm run typecheck`, `npm run build`, and `Frontend Visual Preview`. Inspect EN/AR 1440/768/390 screenshots for overflow and obvious defects; fix failures and report any unresolved limitations.

## Documents
- `docs/PREMIUM_UI_DIRECTION.md` — current creative direction and scope.
- `docs/IMPLEMENTATION_STATUS.md` — current implementation status.
- `docs/reference-lock/` — archived original website evidence (not exact design constraint).

## DRVO central infrastructure reference

- Authorized operators consult the private `tarek-saad-dev/drvo-infrastructure` repository, its `AGENTS.md`, `DATABASE_ACCESS.md` and `projects/registry.json` for verified project mapping and approved operations. Stop if access or mapping is missing.
- This reference is not authorization or a deployment trigger. Preserve all stricter local control-plane, review, migration, production-access and owner-approval requirements. Never give untrusted agents or public workflows production credentials.
- Do not copy passwords, connection strings, host credentials, private registry contents or production data into this repository, issues or logs. Use approved private operations and bounded project-scoped diagnostics; prefer read-only database grants. Require explicit approval and verified recovery for destructive data actions and schema migrations.
