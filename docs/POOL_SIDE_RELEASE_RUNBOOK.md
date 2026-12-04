# Opal Poolside — Pre-production acceptance runbook
Status: PARTIAL / EXTERNAL_BLOCKED. Do not enable booking or agency features in production yet.

## 1. Required environment information
- Actual staging Laravel HTTPS origin (no /api/v1), staging frontend HTTPS origin, deployed Laravel commit, approved test account(s) for creator and parent/child visibility.
- Approved Paymob staging integration and exact payment-return URLs; Laravel handles authenticated webhook verification, queues and SMTP.
- Approved owner media for the five catalog slugs; never substitute unauthorised photography.
The handoff staging Postman environment contains https://YOUR-STAGING-HOST.example, not a usable API endpoint.

## 2. Read-only checks
From the PR checkout, with Node 22:
```bash
node scripts/poolside-preflight.mjs "$OPAL_API_BASE_URL" "$OPAL_AGENCY_PUBLIC_ORIGIN"
```
Supply both actual origins explicitly. The script checks ping, bilingual catalog contract, stable product slugs, decimal rates and browser CORS headers plus an OPTIONS preflight. It does not perform any booking, payment, webhook, refund, login or write. A PASS is not M11 release acceptance.

## 3. Isolated staging frontend configuration
Use a separate staging service, CMS data directory and credentials; do not repoint the live systemd service or edit the existing CMS secrets. Set OPAL_BOOKING_ENABLED=true, OPAL_AGENCY_ENABLED=true, OPAL_API_BASE_URL=<actual Laravel staging origin>, OPAL_AGENCY_PUBLIC_ORIGIN=<actual staging frontend origin>, OPAL_PAYMENT_GATEWAY=paymob for approved Paymob staging only. Mock is supported only for loopback API. Leave both flags false in production. Never expose agency credentials, Paymob secrets or webhook keys via NEXT_PUBLIC variables.

## 4. Evidence matrix
| Gate | Evidence required | Current |
|---|---|---|
| CI | Frontend CI, Visual Preview, Poolside Feature Integration on exact candidate SHA | rerun after final commit |
| G01 | five slug IDs, published owner-approved media, actual browser mapping | pending live catalog/media |
| Public Day Use | actual create, correct server total, valid code, status lookup | pending staging |
| Overnight | random/manual multi-unit, per-unit guests, price by nights, 409 concurrency | pending staging |
| Agency | creator-only pay, direct child read, non-authorized read/write denied, agency pricing, paging | pending staging |
| G05 | real Paymob staging session, browser return ignored as proof, authoritative webhook settlement, expiry | pending external |
| Ticket/mail | one issued ticket, actual QR scanner, real SMTP delivery/PDF | pending external |
| M11 release | signed evidence for all gates | EXTERNAL_BLOCKED |

Use test guests and approved test inventory only. No production charges, no simulated webhook against shared staging without explicit coordination. Redact guest data, tokens, booking references and payment URLs from shared logs.

## 5. Deploy and rollback plan (not executed)
After acceptance, record frontend/backend SHAs and current service configuration; back up persistent CMS data and root-only configuration; verify media ownership; merge reviewed candidate; build a separate release and verify before service switch. Existing ops/deploy-vps.sh resets the live checkout to origin/main and restarts the live service, so it is not a staging deploy or an atomic rollback mechanism. Do not execute it until release is approved.
For rollback, disable both feature flags in the actual service environment and restart; verify the legacy homepage and booking path, then restore the known-good frontend release if needed. Disabling UI flags does not cancel Laravel holds, payments or tickets: coordinate ongoing bookings with the backend operator. Keep evidence of the rollback and never delete live data.

## 6. Release candidate preparation (Phase 8)
The previously reviewed frontend commit `6070e373ac0bd22d3b4d9af4a9297a5b49840972` passed Frontend CI, Frontend Visual Preview and Poolside Feature Integration. These results are for that exact SHA; subsequent commits require their own checks.

The read-only preflight now also checks all three stable accommodation detail and availability routes in EN/AR, using a one-night window beginning seven Cairo calendar days in the future. A sold-out response is valid when its schema is correct; the probe does not reserve inventory. A skipped check is a non-pass. The output is a JSON report containing no booking/customer/token data. The opt-in GitHub workflow `Poolside Staging Preflight` accepts actual staging origins; once the workflow is available on the default branch, use Actions → Run workflow and download the evidence artifact. Before that, run the CLI from the candidate checkout. No workflow execution is implied by creating this file.

A separate build-only helper is available:
```bash
bash ops/prepare-poolside-release.sh <reviewed-40-character-commit-sha> /path/to/new/release-directory
```
Run from a trusted local Opal repository as an unprivileged dedicated deployment user. It requires an existing parent directory and an unused destination outside the source checkout, live app and CMS data directories. It exports the exact tracked commit, clears the known Opal runtime configuration from the build environment, disables both booking features during the build, installs dependencies, runs tests/typecheck/build, and records the SHA. It does not switch services or deploy. The repository does not currently commit a package-lock.json; npm install is used when no lockfile exists, so dependency resolution is not fully reproducible. Supply runtime configuration separately and verify the final staging build and service with the actual environment before any switch.

Public and agency configuration now share fail-closed validation: unknown gateways, placeholder origins, non-HTTPS remote origins and remote mock configurations are rejected rather than silently switching agency payment to Paymob. The approved Paymob sandbox credentials and callback configuration still belong to Laravel. All release gates remain open until real environment evidence is collected.

## 7. Phase 9 — final user-journey regression
Commit `15b8e4a9fe7bac74bfe368c2877ad7c2e3b3ec50` passed all three CI workflows. Subsequent changes require new checks. The homepage footer now exposes the agency portal only when its feature flag is enabled and uses the Poolside experiences label when the public booking flag is enabled.
The feature workflow now tests both public and agency payment initiation with a loopback-only mock payment URL, browser navigation, a simulated untrusted return and authoritative pending/paid/confirmed handling. Public multi-unit checkout also exercises distinct manual selection followed by automatic allocation in EN/AR. Captures use fixture data only and are uploaded as `poolside-feature-preview` (14 days). They are visual evidence, not an approval of styling or live payment. Real Laravel, Paymob, email, scanner and media acceptance are still external release gates; do not bypass them by enabling features in production.

## 8. Production integration — 2026-11-28
The owner confirmed Laravel is already deployed at https://api.opalpoolside.com (DNS 187.77.83.120); the intended frontend origin is https://opalpoolside.com. Do not redeploy Laravel. Read-only VPS evidence: HTTPS ping 200, success=true, Content-Language en; ping uses ANV Platform health text and no data field. Both public catalog endpoints returned HTTP 200 with empty arrays. CORS allow-origin was empty. The independent GitHub probe failed CORS/strict ping shape; all three fixture CI workflows passed at eca1fd7d7709cb67442f8cf0c52ea71174784f5b.
The current product catalog is authoritative. Historical handoff slugs remain only for backward-compatible media snapshots and optional historical tests; they are not required as actual Opal product identifiers. The CMS now exposes an authenticated read-only server catalog import (GET /api/admin/cms/products); load products in Media Studio, choose a live product, link its image/gallery/video, then save and publish. Namespaced keys separate day_use and bubble_stay. Existing matching historical images may be copied when explicitly linking that product; unrelated room media is never reused. No fake products/prices are created. The preflight checks actual active identifiers, not fixed historical names; it reports liveness, contract, CORS and missing catalog independently. Detail/availability checks sample up to ten validated active accommodation types to limit traffic. Actual inventory and final payment acceptance remain blocked.
Production runtime settings, when approved:
OPAL_API_BASE_URL=https://api.opalpoolside.com
OPAL_AGENCY_PUBLIC_ORIGIN=https://opalpoolside.com
OPAL_BOOKING_ENABLED=false
OPAL_AGENCY_ENABLED=false
OPAL_PAYMENT_GATEWAY=paymob
No production configuration change or deployment was performed. Keep both flags disabled until the actual active catalog, CORS, mapping and controlled payment acceptance are verified. A Paymob sandbox must not be assumed merely because the API is deployed on production.

## 9. Closed frontend cutover preparation
The latest production read-only probe confirmed both catalog arrays are empty and CORS is still not configured. Fixture feature/visual tests passed at 640d1c9c08342a4cf0d601ad09612c78ae864fa2; two legacy CMS source-integrity assertions required updating for the dynamic media concepts, without relaxing validation. Re-run all code checks on the final SHA.
For a closed frontend rollout, `ops/prepare-poolside-runtime.sh` creates a separate root-only `/etc/opal-hotel/poolside-runtime.env` and `90-poolside-runtime.conf` for an existing managed Opal systemd service. It refuses existing files, never changes CMS credentials, never changes Nginx, and never restarts or deploys. This is only for the frontend VPS. The new `OPAL_BOOKING_MAINTENANCE=true` prevents falling back to the retired booking-request form during cutover; both new booking flags are false. This mode is not a public booking release. Do not run daemon-reload/restart until the reviewed frontend release is ready. Verify the existing vhost and CMS origin separately before switching domains; the original deployment script refuses a mismatched domain, and no domain migration is assumed.

## 10. Read-only production catalog while booking is closed
Production CMS authenticated catalog returned products: [] in the owner's browser. CORS has passed the independent public preflight. Production is currently configured with OPAL_BOOKING_ENABLED=false, OPAL_AGENCY_ENABLED=false, OPAL_BOOKING_MAINTENANCE=true.
Maintenance now shows the real Laravel Day Use and Rooms catalog without enabling checkout; OPAL_CATALOG_ENABLED=true also opts into the read-only catalog. Product detail pages work in this mode without booking actions. Internal bubble_stay and bubbles_count contracts stay unchanged. Display the sum of bubbles_count for active accommodation types only when all counts are valid; empty/missing/invalid inventory never falls back to an invented total. The historical static rooms layout is retained only for the explicitly unconfigured legacy fallback; the production maintenance configuration does not use it.
Known retired inventory statements in default CMS SEO, room heading and overview copy are normalized on read without deleting media or snapshots. Other owner-authored content and operating facts still require owner review. The new browser test uses only isolated fixture data, never production bookings. No backend mutations, payment activation, or deploy performed by this change.

## 11. Room map acceptance and release retention
The owner reported production release de6a26214ffe6f76ff6cdf6fc2773c335421efb0 built with 103 passing tests; EN/AR homepage, admin and all three room map routes returned success and systemd was active. Release directory usage was 2.4 GB. These are deployment observations, not proof of real unit inventory or payment readiness.

Run `node scripts/audit-room-inventory.mjs https://api.opalpoolside.com https://opalpoolside.com` from a checked-out, dependency-installed repository. The independently dispatched/PR-triggered Opal Room Inventory Audit workflow uses public GET endpoints only. It compares all 20 explicit room codes and unit IDs with the owner schematic, checks EN/AR identity, catalog/detail consistency and date-specific availability identity. If the list API does not include full physical inventory, the audit intentionally fails until the contract is clarified; do not assume an incomplete list is complete. It does not create bookings, reserve inventory, or validate payment. Production booking/agency gates must remain closed until actual acceptance.

After each successful frontend deploy run `bash ops/audit-poolside-releases.sh` as root on the VPS (from a trusted reviewed checkout). It reports active service cwd, SHA marker, disk usage, build markers, process paths, mounts, symlinks, configuration references and rollback config filenames. Treat missing tools or incomplete inspection as blockers. The report is read-only and not a deletion authorization. Retain the active release; keep a rollback candidate only until the replacement is accepted and a tested recovery method is available. Do not remove a rollback directory merely because its source commit exists: without a committed lockfile dependency reconstruction is not fully reproducible. Verify offsite recovery or a reproducible tested artifact before removal. Record before/after usage, active service health and a rollback expiration; never prune CMS data, databases, media, credentials, sessions, or other apps. Review stale rollback config copies after recovery is verified; do not accumulate them indefinitely. No cleanup or production configuration changes have been performed by this PR.

### Confirmed live room codes
The independent GET-only audit at d341dfe4718d15a8a82cfdd63ba2ec089e9dedb4 reached production in both languages and identified the root cause of the mapping failure: Laravel returns codes R-01 through R-20 (2 single, 7 double, 11 triple), not just ROOM-01/B01-style codes. List, detail and availability responses showed the three active types with these physical identifiers. The sample 2026-12-07 to 2026-12-08 for one guest returned available counts 2, 7, 11. This is a historical availability sample only. The frontend parser now recognizes the verified R prefix, retains bounds and type/duplicate safeguards, and still uses returned unit IDs rather than assuming identity from the displayed room number. Re-run the full live audit and code checks at the final head before merge. No Laravel mutation, booking or payment activation.


## Room discovery performance
The homepage room cards and hero use one canonical locale room-map URL with Next Link prefetch; neither waits for a Day Use response. The accommodation catalog is reused in browser memory for up to 15 seconds and is refreshed on explicit retry; availability, final quotes, booking and payment remain independently verified. Approved CMS images have only two fixed WebP widths (480/960), with a bounded 12 MiB/64-entry, ten-minute in-memory derivative cache and two concurrent transforms plus four queued jobs. No generated files persist on the VPS. Originals and private preview access remain intact; failures fall back to the original or neutral brand panel. The CMS visual suite checks anonymous draft denial, resized format/dimensions, transfer-size reduction on synthetic media and original integrity. Real-network speed must be measured after deployment; no latency target or savings for actual hotel media is guaranteed by fixture results.
