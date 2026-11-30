#!/usr/bin/env bash
# Read-only release inventory. No deletion, restart, database or CMS access.
set -Eeuo pipefail
die(){ printf '[opal-release-audit] %s\n' "$*" >&2; exit 1; }
(( EUID == 0 )) || die "Run as root to inspect processes and mounts."
ROOT=/var/www/opal-releases
SERVICE=opal-hotel.service
for cmd in systemctl realpath du df find findmnt lsof git grep; do command -v "$cmd" >/dev/null || die "Missing $cmd"; done
[[ -d "$ROOT" && ! -L "$ROOT" && "$(realpath -e "$ROOT")" == "$ROOT" ]] || die "Unexpected release root"
systemctl is-active --quiet "$SERVICE" || die "Service is not active"
ACTIVE=$(systemctl show "$SERVICE" -p WorkingDirectory --value)
PID=$(systemctl show "$SERVICE" -p MainPID --value)
[[ "$PID" =~ ^[1-9][0-9]*$ && "$ACTIVE" =~ ^/var/www/opal-releases/[0-9a-f]{40}$ && "$(realpath -e "$ACTIVE")" == "$ACTIVE" ]] || die "Unexpected active release"
[[ "$(cat "$ACTIVE/.opal-release-sha")" == "${ACTIVE##*/}" ]] || die "Active release marker differs"
[[ "$(readlink -f "/proc/$PID/cwd")" == "$ACTIVE" ]] || die "Running process cwd differs from service configuration"
printf 'ACTIVE: %s\n' "$ACTIVE"
df -h "$ROOT"
du -sh "$ROOT"
# Only collect path names, not environment or configuration contents.
printf '\n=== RELEASES ===\n'
shopt -s nullglob
for dir in "$ROOT"/*; do
  [[ -d "$dir" && ! -L "$dir" && "${dir##*/}" =~ ^[0-9a-f]{40}$ && "$(realpath -e "$dir")" == "$dir" ]] || { printf 'SKIP unexpected entry: %s\n' "$dir"; continue; }
  du -sh "$dir"
  if [[ "$dir" == "$ACTIVE" ]]; then printf '  KEEP: active\n'; continue; fi
  if [[ ! -f "$dir/.opal-release-sha" || "$(cat "$dir/.opal-release-sha")" != "${dir##*/}" ]]; then
    printf '  REVIEW: failed/incomplete or unknown build\n'; continue
  fi
  if ! git -C /var/www/opal-hotel cat-file -e "${dir##*/}^{commit}" 2>/dev/null; then
    printf '  KEEP: source commit unavailable locally\n'; continue
  fi
  printf '  REVIEW: completed non-active release; not authorized for deletion\n'
done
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
