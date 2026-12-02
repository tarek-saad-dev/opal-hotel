#!/usr/bin/env bash
# Read-only preflight for an already prepared, SHA-pinned frontend release.
set -Eeuo pipefail
die(){ printf '[opal-preflight] ERROR: %s\n' "$*" >&2; exit 1; }
(( EUID == 0 )) || die "Run as root to inspect the active service."
(( $# == 1 )) || die "Usage: bash ops/check-poolside-candidate.sh <reviewed SHA>"
SHA="$1"
[[ "$SHA" =~ ^[0-9a-f]{40}$ ]] || die "Invalid commit SHA"
ROOT=/var/www/opal-releases
SERVICE=opal-hotel.service
REPO=/var/www/opal-hotel
CANDIDATE="$ROOT/$SHA"
for cmd in systemctl git realpath curl df du runuser readlink nginx; do command -v "$cmd" >/dev/null || die "Missing $cmd"; done
[[ -d "$ROOT" && ! -L "$ROOT" && "$(realpath -e "$ROOT")" == "$ROOT" ]] || die "Unexpected release root"
[[ -d "$CANDIDATE" && ! -L "$CANDIDATE" && "$(realpath -e "$CANDIDATE")" == "$CANDIDATE" ]] || die "Candidate missing or not a canonical release"
[[ -f "$CANDIDATE/.opal-release-sha" && "$(cat "$CANDIDATE/.opal-release-sha")" == "$SHA" && -s "$CANDIDATE/.next/BUILD_ID" ]] || die "Candidate not successfully built"
runuser -u opalhotel -- git -C "$REPO" cat-file -e "$SHA^{commit}" || die "Candidate source commit unavailable"
runuser -u opalhotel -- test -r "$CANDIDATE/.next/BUILD_ID" || die "Candidate unreadable by service user"
runuser -u opalhotel -- test -x "$CANDIDATE/node_modules/.bin/next" || die "Candidate runtime missing"
systemctl is-active --quiet "$SERVICE" || die "Active service not healthy"
[[ "$(systemctl show "$SERVICE" -p User --value)" == opalhotel ]] || die "Unexpected service user"
ACTIVE="$(systemctl show "$SERVICE" -p WorkingDirectory --value)"
PID="$(systemctl show "$SERVICE" -p MainPID --value)"
[[ "$PID" =~ ^[1-9][0-9]*$ && "$ACTIVE" =~ ^/var/www/opal-releases/[0-9a-f]{40}$ ]] || die "Unexpected active service layout"
[[ "$(realpath -e "$ACTIVE")" == "$ACTIVE" && "$ACTIVE" != "$CANDIDATE" ]] || die "Candidate already active or active release path invalid"
[[ "$(cat "$ACTIVE/.opal-release-sha")" == "${ACTIVE##*/}" && -s "$ACTIVE/.next/BUILD_ID" ]] || die "Existing rollback release not built"
[[ "$(readlink -f "/proc/$PID/cwd")" == "$ACTIVE" ]] || die "Process cwd does not match active release"
# Read only the relevant feature flags, never echo the environment or secrets.
booking=unset; agency=unset; maintenance=unset
while IFS= read -r -d '' entry; do
 case "$entry" in
  OPAL_BOOKING_ENABLED=*) booking="${entry#*=}";;
  OPAL_AGENCY_ENABLED=*) agency="${entry#*=}";;
  OPAL_BOOKING_MAINTENANCE=*) maintenance="${entry#*=}";;
 esac
done < "/proc/$PID/environ"
[[ "$booking" == false && "$agency" == false && "$maintenance" == true ]] || die "Closed rollout flags are not confirmed; review runtime before switching"
nginx -t
check(){ local url="$1" expected="$2" code; code="$(curl --silent --show-error --max-time 15 --output /dev/null --write-out '%{http_code}' "$url")" || die "Health request failed"; [[ "$code" == "$expected" ]] || die "Unexpected HTTP $code (expected $expected): $url"; printf 'HTTP %s %s\n' "$code" "$url"; }
for locale in en ar; do
 check "http://127.0.0.1:3418/$locale" 200
 check "https://opalpoolside.com/$locale" 200
done
check "https://opalpoolside.com/admin" 200
check "https://opalpoolside.com/api/admin/cms" 401
check "https://api.opalpoolside.com/api/v1/ping" 200
[[ "$(systemctl show "$SERVICE" -p MainPID --value)" == "$PID" ]] || die "Service changed during inspection"
printf 'ACTIVE_ROLLBACK: %s\nCANDIDATE: %s\n' "$ACTIVE" "$CANDIDATE"
df -h "$ROOT"
du -sh "$ACTIVE" "$CANDIDATE"
printf '%s\n' 'PASS: read-only prerequisites. Candidate runtime health and rollback still require an approved switch and verification. No production changes made.'
