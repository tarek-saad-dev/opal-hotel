#!/usr/bin/env bash
# Read-only release inventory. No deletion, restart, database or CMS access.
set -Eeuo pipefail
die(){ printf '[opal-release-audit] %s\n' "$*" >&2; exit 1; }
(( EUID == 0 )) || die "Run as root to inspect processes and mounts."
ROOT=/var/www/opal-releases
SERVICE=opal-hotel.service
REPO=/var/www/opal-hotel
(( $# <= 1 )) || die "Usage: bash ops/audit-poolside-releases.sh [verified rollback SHA]"
ROLLBACK_SHA="${1:-}"
[[ -z "$ROLLBACK_SHA" || "$ROLLBACK_SHA" =~ ^[0-9a-f]{40}$ ]] || die "Invalid rollback SHA"
for cmd in systemctl realpath du df find findmnt lsof git grep runuser; do command -v "$cmd" >/dev/null || die "Missing $cmd"; done
[[ -d "$ROOT" && ! -L "$ROOT" && "$(realpath -e "$ROOT")" == "$ROOT" ]] || die "Unexpected release root"
systemctl is-active --quiet "$SERVICE" || die "Service is not active"
ACTIVE=$(systemctl show "$SERVICE" -p WorkingDirectory --value)
PID=$(systemctl show "$SERVICE" -p MainPID --value)
[[ "$PID" =~ ^[1-9][0-9]*$ && "$ACTIVE" =~ ^/var/www/opal-releases/[0-9a-f]{40}$ && "$(realpath -e "$ACTIVE")" == "$ACTIVE" ]] || die "Unexpected active release"
[[ "$(cat "$ACTIVE/.opal-release-sha")" == "${ACTIVE##*/}" ]] || die "Active release marker differs"
[[ "$(readlink -f "/proc/$PID/cwd")" == "$ACTIVE" ]] || die "Running process cwd differs from service configuration"
[[ "$(systemctl show "$SERVICE" -p User --value)" == opalhotel ]] || die "Unexpected service user"
runuser -u opalhotel -- git -C "$REPO" rev-parse --is-inside-work-tree >/dev/null || die "Source checkout unavailable to service user"
if [[ -n "$ROLLBACK_SHA" ]]; then
  ROLLBACK="$ROOT/$ROLLBACK_SHA"
  [[ "$ROLLBACK" != "$ACTIVE" && -d "$ROLLBACK" && ! -L "$ROLLBACK" && "$(realpath -e "$ROLLBACK")" == "$ROLLBACK" ]] || die "Invalid rollback release path"
  [[ -f "$ROLLBACK/.opal-release-sha" && "$(cat "$ROLLBACK/.opal-release-sha")" == "$ROLLBACK_SHA" && -s "$ROLLBACK/.next/BUILD_ID" ]] || die "Rollback release not built"
  runuser -u opalhotel -- git -C "$REPO" cat-file -e "$ROLLBACK_SHA^{commit}" || die "Rollback source unavailable"
  printf 'PROTECTED ROLLBACK: %s\n' "$ROLLBACK"
fi
printf 'ACTIVE: %s\n' "$ACTIVE"
df -h "$ROOT"
du -sh "$ROOT"
# Only collect path names, not environment or configuration contents.
printf '\n=== RELEASES ===\n'
shopt -s nullglob dotglob
release_count=0
for dir in "$ROOT"/*; do
  [[ -d "$dir" && ! -L "$dir" && "${dir##*/}" =~ ^[0-9a-f]{40}$ && "$(realpath -e "$dir")" == "$dir" ]] || { printf 'SKIP unexpected entry: %s\n' "$dir"; continue; }
  ((release_count+=1))
  du -sh "$dir"
  if [[ "$dir" == "$ACTIVE" ]]; then printf '  KEEP: active\n'; continue; fi
  if [[ -n "$ROLLBACK_SHA" && "$dir" == "$ROOT/$ROLLBACK_SHA" ]]; then printf '  KEEP: designated rollback (runtime restoration not tested here)\n'; continue; fi
  if [[ ! -f "$dir/.opal-release-sha" || "$(cat "$dir/.opal-release-sha")" != "${dir##*/}" ]]; then
    printf '  REVIEW: failed/incomplete or unknown build\n'; continue
  fi
  if ! runuser -u opalhotel -- git -C "$REPO" cat-file -e "${dir##*/}^{commit}" 2>/dev/null; then
    printf '  KEEP: source commit unavailable locally\n'; continue
  fi
  printf '  REVIEW: completed non-active release; not authorized for deletion\n'
done
printf '\nRELEASE COUNT: %s\n' "$release_count"
if (( release_count > 2 )); then printf 'RETENTION REVIEW REQUIRED: more than active plus rollback; remove only verified obsolete releases after acceptance.\n'; fi
printf '\n=== PROCESS REFERENCES (release paths only) ===\n'
# lsof may return nonzero on a changing process table; report incomplete inspection.
set +e
lsof -nP -F n | grep -E '^n/var/www/opal-releases/' | sort -u
codes=("${PIPESTATUS[@]}")
set -e
if (( codes[0] != 0 || codes[1] > 1 || codes[2] != 0 )); then printf 'REVIEW: process inspection incomplete\n'; fi
printf '\n=== MOUNTS ===\n'
findmnt -rn -o TARGET | awk -v root="$ROOT" '$0==root || index($0,root"/")==1'
printf '\n=== WEB ROOT SYMLINKS ===\n'
find /var/www -maxdepth 3 -type l -printf '%p -> %l\n' | grep -F opal || true
printf '\n=== SYSTEMD / NGINX / CRON FILES REFERENCING RELEASE ROOT ===\n'
grep -rIlF -- "$ROOT/" /etc/systemd/system /etc/nginx /etc/cron.d /var/spool/cron 2>/dev/null || true
printf '\n=== EXISTING ROLLBACK CONFIG PATHS (no contents) ===\n'
for backup in /root/opal-release.*; do [[ -f "$backup" && ! -L "$backup" ]] && printf '%s\n' "$backup"; done
printf '\nNO FILES DELETED. A candidate is not safe to remove until all dependencies and a tested rollback path are verified.\n'
