#!/usr/bin/env bash
# Build a candidate in an unused directory without touching a running service.
# Run as a dedicated unprivileged user from a trusted checked-out Opal repo.
set -Eeuo pipefail
die(){ echo "[opal-release] $*" >&2; exit 1; }
(( EUID != 0 )) || die "Do not build Node dependencies as root."
(( $# == 2 )) || die "Usage: bash ops/prepare-poolside-release.sh <40-character commit SHA> <new absolute release directory>"
SHA="$1"
DEST="$2"
[[ "$SHA" =~ ^[0-9a-f]{40}$ ]] || die "Provide the exact reviewed commit SHA."
[[ "$DEST" == /* && "$DEST" != "/" && ! -e "$DEST" && ! -L "$DEST" ]] || die "Destination must be a new absolute directory."
for cmd in git node npm tar realpath mktemp df du stat; do command -v "$cmd" >/dev/null || die "Missing $cmd."; done
(( $(node -p 'process.versions.node.split(".")[0]') >= 22 )) || die "Node 22+ required."
# Exercise built-in SQLite before installing dependencies; no filesystem database.
node -e 'const {DatabaseSync}=require("node:sqlite"); const db=new DatabaseSync(":memory:"); try {if(db.prepare("SELECT 1 AS ok").get().ok!==1)process.exitCode=1;} finally{db.close();}' || die "Node SQLite runtime missing; Node 22.13+ required."
ROOT="$(git rev-parse --show-toplevel)"
[[ "$(git -C "$ROOT" cat-file -t "$SHA")" == commit ]] || die "Commit not available in local checkout."
PARENT="$(realpath -e "$(dirname "$DEST")")"
DEST="$PARENT/$(basename "$DEST")"
[[ "$DEST" != "$ROOT" && "$DEST" != "$ROOT/"* && "$DEST" != /var/www/opal-hotel && "$DEST" != /var/www/opal-hotel/* && "$DEST" != /var/lib/opal-hotel-cms && "$DEST" != /var/lib/opal-hotel-cms/* ]] || die "Do not build inside live checkout, CMS data or source tree."
[[ ! -e "$DEST" && ! -L "$DEST" ]] || die "Destination already exists."
# Production release root: do not accumulate candidates when prior cleanup is overdue.
# Non-production build destinations are unaffected. No automatic deletion.
if [[ "$PARENT" == /var/www/opal-releases ]]; then
  [[ "${DEST##*/}" == "$SHA" ]] || die "Production release directory must match reviewed SHA."
  shopt -s nullglob dotglob
  existing=0
  for entry in "$PARENT"/*; do
    [[ -d "$entry" && ! -L "$entry" && "${entry##*/}" =~ ^[0-9a-f]{40}$ ]] || die "Unexpected release root entry; review before building."
    ((existing+=1))
  done
  shopt -u nullglob dotglob
  (( existing <= 2 )) || die "Retention review required: more than two existing releases. Verify health and rollback and clean obsolete releases before building another."
fi
umask 077
mkdir -- "$DEST"
# Clean only the exact directory created by this invocation, never an existing release.
DEST_ID=""
CACHE_DIR=""
cleanup(){
  local rc=$? current_id="" active="" mounts=""
  trap - EXIT
  if [[ -n "$CACHE_DIR" ]]; then
    rm -rf -- "$CACHE_DIR" || rc=1
  fi
  if (( rc != 0 )) && [[ ! -e "$DEST/.opal-release-sha" && ! -L "$DEST/.opal-release-sha" ]]; then
    current_id="$(stat -c '%d:%i' -- "$DEST" 2>/dev/null || true)"
    if [[ -n "$DEST_ID" && "$current_id" == "$DEST_ID" && -d "$DEST" && ! -L "$DEST" && "$(realpath -e "$DEST" 2>/dev/null)" == "$DEST" ]]; then
      if [[ "$PARENT" == /var/www/opal-releases ]]; then
        # The caller holds the shared deployment lock. Fail closed if the service
        # identity or mount inventory is unavailable, or the candidate became active.
        active="$(systemctl show opal-hotel.service -p WorkingDirectory --value 2>/dev/null)" || active=""
        mounts="$(findmnt -rn -o TARGET 2>/dev/null)" || mounts=""
        if [[ ! "$active" =~ ^/var/www/opal-releases/[0-9a-f]{40}$ || "$active" == "$DEST" || -z "$mounts" ]] ||
           awk -v d="$DEST" '$0==d || index($0,d"/")==1 {found=1} END {exit !found}' <<< "$mounts"; then
          echo "[opal-release] Failed candidate retained: active or mount safety not verified." >&2
          exit "$rc"
        fi
      fi
      if rm -rf --one-file-system -- "$DEST" && [[ ! -e "$DEST" && ! -L "$DEST" ]]; then
        echo '[opal-release] Failed task-created candidate removed.'
      else
        echo '[opal-release] Failed candidate cleanup incomplete; inspect before retry.' >&2
      fi
    else
      echo '[opal-release] Failed candidate retained: directory identity not verified.' >&2
    fi
  fi
  exit "$rc"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
DEST_ID="$(stat -c '%d:%i' -- "$DEST")"
# Export tracked files only; no local .env, secrets, untracked data or git metadata.
git -C "$ROOT" archive "$SHA" | tar -x -C "$DEST"
cd "$DEST"
unset OPAL_API_BASE_URL NEXT_PUBLIC_OPAL_API_BASE_URL OPAL_AGENCY_PUBLIC_ORIGIN OPAL_PAYMENT_GATEWAY
unset OPAL_CMS_ADMIN_PASSWORD OPAL_CMS_SESSION_SECRET OPAL_CMS_DATA_DIR OPAL_CMS_PUBLIC_ORIGIN
export OPAL_BOOKING_ENABLED=false OPAL_AGENCY_ENABLED=false OPAL_CATALOG_ENABLED=false OPAL_BOOKING_MAINTENANCE=true NEXT_TELEMETRY_DISABLED=1
# A task-scoped npm cache avoids growing the deployment user's persistent cache.
CACHE_DIR="$(mktemp -d /tmp/opal-npm-cache.XXXXXXXX)"
export npm_config_cache="$CACHE_DIR"
printf '[opal-release] Storage before dependency installation:\n'
df -h "$DEST"
if [[ -f package-lock.json ]]; then npm ci --include=dev --no-audit --no-fund; else npm install --include=dev --no-audit --no-fund; fi
npm test
npm run typecheck
npm run build
test -s .next/BUILD_ID || die "Build marker is missing."
printf '%s\n' "$SHA" > .opal-release-sha
printf '[opal-release] Candidate size:\n'
du -sh "$DEST"
df -h "$DEST"
printf '[opal-release] Candidate built: %s\n[opal-release] Directory: %s\n[opal-release] No service, Nginx, CMS data or production configuration changed.\n' "$SHA" "$DEST"
