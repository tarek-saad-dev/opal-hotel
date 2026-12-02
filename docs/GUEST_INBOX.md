# Opal Poolside — Guest Inbox

The existing homepage contact and review forms send JSON to the same-origin Next.js routes `/api/guest-inbox/contact` and `/api/guest-inbox/review`. A successful response is HTTP 201 with an opaque receipt after a durable SQLite transaction. No Laravel modifications or email delivery are implied.

The owner uses the existing authenticated CMS session at `/admin`, tab الرسائل والتقييمات. Contact and review entries are separate, searchable, paginated and have new/read/resolved/archived states. Reviews remain private; no automatic publication. Archive is not deletion. Guest email is never included in a public response.

## Runtime prerequisites

Node 22.13+ with built-in node:sqlite (prefer the current supported Node 22 patch). The database is created on first valid use inside `$OPAL_CMS_DATA_DIR/private-inbox/guest-inbox.sqlite` (default production root `/var/lib/opal-hotel-cms`). Directory mode 0700, database 0600, outside the web root and release directory. The existing service user must have write access. No new service or package. Do not deploy if node:sqlite cannot load. Verify with the actual service Node binary, not a different shell installation.

Existing OPAL_CMS_PUBLIC_ORIGIN and OPAL_CMS_SESSION_SECRET are required; use the existing managed Nginx configuration with an overwritten X-Real-IP and no direct public access to the Next.js port. The public endpoint has bounded JSON request bodies, schema validation, temporary keyed IP rate limits, global rate limits and short duplicate-submission protection. Rate limits are not a substitute for edge abuse protection. Do not log payloads or full search URLs.

## Data operations

Treat guest messages as private personal data, separate from CMS content revisions. Include the database in the existing encrypted offsite backup workflow using a SQLite-consistent backup operation, and verify restore on an isolated path before enabling the new production release. Never copy a database mid-write as a substitute for a consistent backup. No automated deletion of guest records; agree retention with the hotel before adding any purging policy. Expired rate-limit counters are removed during subsequent submissions. Do not delete the directory during release cleanup.

## Acceptance

Use isolated fixtures to verify both forms, 201 receipts, persistent records, authenticated pagination and status changes, denied unauthenticated reads/writes, wrong-origin rejection, and oversized payload rejection. Verify persistence across release switching and rollback before opening public submissions. Check Nginx does not expose private storage. No real customer data or real credentials belong in CI.
