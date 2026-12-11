#!/usr/bin/env bash
# Standalone isolated boot probe of a reviewed, already built, non-active release.
# Never switches the live service or uses production CMS data / API credentials.
set -Eeuo pipefail
umask 077
die(){ printf '[opal-candidate-probe] %s\n' "$*" >&2; exit 1; }
(( $# == 1 )) || die "Usage: bash ops/test-poolside-candidate-runtime.sh <reviewed SHA>"
sha="$1"
[[ "$sha" =~ ^[0-9a-f]{40}$ ]] || die "Invalid commit SHA"
(( EUID == 0 )) || die "Use the existing authorized production operator."
root=/var/www/opal-releases
repo=/var/www/opal-hotel
service=opal-hotel.service
candidate="$root/$sha"
lock=/run/lock/opal-poolside-deploy.lock
for cmd in systemctl systemd-run runuser git flock realpath readlink mktemp stat cp cmp tar python3 curl timeout find findmnt df awk id chmod; do command -v "$cmd" >/dev/null || die "Missing $cmd"; done
[[ -f "$lock" && ! -L "$lock" && "$(stat -c %u "$lock")" == 0 ]] || die "Existing root-owned deployment lock required"
exec 9<"$lock"
flock -n 9 || die "Another deployment operation holds the lock"
[[ -d "$root" && ! -L "$root" && "$(realpath -e "$root")" == "$root" ]] || die "Invalid release root"
[[ -d "$candidate" && ! -L "$candidate" && "$(realpath -e "$candidate")" == "$candidate" ]] || die "Invalid candidate path"
[[ -f "$candidate/.opal-release-sha" && ! -L "$candidate/.opal-release-sha" && "$(cat "$candidate/.opal-release-sha")" == "$sha" && -s "$candidate/.next/BUILD_ID" ]] || die "Candidate has not completed its build"
systemctl is-active --quiet "$service" || die "Production service inactive"
[[ "$(systemctl show "$service" -p User --value)" == opalhotel ]] || die "Unexpected production service user"
active="$(systemctl show "$service" -p WorkingDirectory --value)"
pid="$(systemctl show "$service" -p MainPID --value)"
[[ "$pid" =~ ^[1-9][0-9]*$ && "$active" =~ ^/var/www/opal-releases/[0-9a-f]{40}$ && "$active" != "$candidate" && "$(readlink -f "/proc/$pid/cwd")" == "$active" ]] || die "Expected a non-active candidate and a known running release"
node_bin="$(readlink -f "/proc/$pid/exe")"
[[ -x "$node_bin" ]] || die "Active Node runtime unavailable"
# Fail closed for unrecognized CMS paths. Do not print or copy the environment.
cms=/var/lib/opal-hotel-cms
while IFS= read -r -d '' entry; do
  case "$entry" in OPAL_CMS_DATA_DIR=*) cms="${entry#*=}";; esac
done < "/proc/$pid/environ"
[[ "$cms" == /var/lib/opal-hotel-cms && -d "$cms" && ! -L "$cms" && "$(realpath -e "$cms")" == "$cms" && -d /etc/opal-hotel ]] || die "Unexpected CMS layout; do not probe"
unset entry cms
runuser -u opalhotel -- git -C "$repo" cat-file -e "$sha^{commit}" || die "Candidate source unavailable"
for d in .next node_modules; do [[ -d "$candidate/$d" && ! -L "$candidate/$d" ]] || die "Missing runtime directory"; done
[[ "$(df -Pm /var/tmp | awk 'END{print $4}')" -ge 4096 ]] || die "Insufficient temporary disk budget"
[[ "$(awk '/^MemAvailable:/{print $2}' /proc/meminfo)" -ge 1228800 ]] || die "Insufficient available RAM"
host_net="$(readlink /proc/self/ns/net)"
work="$(mktemp -d /var/tmp/opal-candidate-probe.XXXXXXXX)"
work_id="$(stat -c '%d:%i' "$work")"
probe_name="$(basename "$work")"
unit="$probe_name.service"
state_dir="/run/$probe_name"
production_uid="$(id -u opalhotel)"
unit_requested=false
unit_completed=false
cleanup(){
  local rc=$? state mounts
  trap - EXIT
  if [[ "$unit_requested" == true ]]; then
    systemctl stop "$unit" >/dev/null 2>&1 || true
    state="$(systemctl show "$unit" -p ActiveState --value 2>/dev/null)" || state=unknown
    # A successful synchronous wait also proves exit if the transient unit was collected.
    if [[ "$state" != inactive && "$state" != failed && "$unit_completed" != true ]]; then
      echo 'CANDIDATE_PROBE_CLEANUP=REVIEW_REQUIRED' >&2
      exit 1
    fi
  fi
  if [[ -e "$state_dir" || -L "$state_dir" ]]; then
    echo 'CANDIDATE_PROBE_CLEANUP=REVIEW_REQUIRED' >&2; exit 1
  fi
  mounts="$(findmnt -rn -o TARGET)" || { echo 'CANDIDATE_PROBE_CLEANUP=REVIEW_REQUIRED' >&2; exit 1; }
  if awk -v d="$work" '$0==d || index($0,d"/")==1 {found=1} END {exit !found}' <<< "$mounts"; then
    echo 'CANDIDATE_PROBE_CLEANUP=REVIEW_REQUIRED' >&2; exit 1
  fi
  if [[ "$work" =~ ^/var/tmp/opal-candidate-probe\.[A-Za-z0-9]{8}$ && -d "$work" && ! -L "$work" && "$(stat -c '%d:%i' "$work")" == "$work_id" ]]; then
    rm -rf --one-file-system -- "$work" || rc=1
    if [[ ! -e "$work" && ! -L "$work" ]]; then
      echo 'CANDIDATE_PROBE_CLEANUP=PASS'
    else
      echo 'CANDIDATE_PROBE_CLEANUP=REVIEW_REQUIRED' >&2; rc=1
    fi
  else
    echo 'CANDIDATE_PROBE_CLEANUP=REVIEW_REQUIRED' >&2; rc=1
  fi
  exit "$rc"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
chmod 0711 "$work"
install -d -m 0700 -o opalhotel "$work/app"
# Copy tracked source and only build/dependency directories. No live .env or CMS.
timeout 60s runuser -u opalhotel -- bash -o pipefail -c 'git -C "$1" archive "$2" | tar -x -C "$3"' _ "$repo" "$sha" "$work/app"
[[ -z "$(find "$work/app" -maxdepth 1 -name '.env*' ! -name '.env.example' -print -quit)" ]] || die "Unexpected tracked environment file"
timeout 120s runuser -u opalhotel -- cp -a --reflink=auto -- "$candidate/.next" "$candidate/node_modules" "$work/app/"
cmp -s "$candidate/.next/BUILD_ID" "$work/app/.next/BUILD_ID" || die "Build copy mismatch"
timeout 35s python3 - "$work/app" <<'LINKS'
import os, sys
from pathlib import Path
root = Path(sys.argv[1]).resolve()
for base, dirs, files in os.walk(root, followlinks=False):
    for name in dirs + files:
        p = Path(base) / name
        if p.is_symlink() and not p.resolve(strict=False).is_relative_to(root):
            raise SystemExit("CANDIDATE_COPY_EXTERNAL_SYMLINK")
LINKS
# Keep the copy inaccessible on the host; only the transient mount namespace sees it.
chmod 0700 "$work"
chmod -R a+rX "$work/app"
cat > "$work/test.sh" <<'TEST'
set -Eeuo pipefail
node_bin="$1"; state_dir="$2"; host_net="$3"; production_uid="$4"
[[ "$(readlink /proc/self/ns/net)" != "$host_net" ]]
echo 'CANDIDATE_PRIVATE_NETWORK=PASS'
[[ "$(id -u)" != 0 && "$(id -u)" != "$production_uid" ]]
echo 'CANDIDATE_DISTINCT_UID=PASS'
[[ -d "$state_dir" && -O "$state_dir" && -w "$state_dir" && "$(stat -c %a "$state_dir")" == 700 ]]
echo 'CANDIDATE_STATE_ISOLATED=PASS'
cd /tmp/opal-candidate-app
[[ ! -w . ]]
env -i PATH="$(dirname "$node_bin"):/usr/bin:/bin" HOME="$state_dir" TMPDIR="$state_dir" NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 \
  OPAL_CMS_DATA_DIR="$state_dir/cms" OPAL_CMS_ADMIN_PASSWORD=isolated-test-only \
  OPAL_CMS_SESSION_SECRET=isolated-candidate-test-only-not-production \
  OPAL_API_BASE_URL=http://127.0.0.1:9 NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:9 \
  OPAL_BOOKING_ENABLED=false OPAL_AGENCY_ENABLED=false OPAL_BOOKING_MAINTENANCE=true OPAL_CATALOG_ENABLED=false \
  "$node_bin" node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3418 >"$state_dir/next.log" 2>&1 &
child=$!
trap 'kill "$child" 2>/dev/null || true; wait "$child" 2>/dev/null || true' EXIT
ready=false
for i in $(seq 1 25); do
  kill -0 "$child" 2>/dev/null || exit 1
  if [[ "$(curl --noproxy '*' -s --max-time 2 -o /dev/null -w '%{http_code}' http://127.0.0.1:3418/en || true)" == 200 ]]; then ready=true; break; fi
  sleep 1
done
[[ "$ready" == true ]]
for route in en ar admin; do
  code="$(curl --noproxy '*' -sS --max-time 5 -o /dev/null -w '%{http_code}' "http://127.0.0.1:3418/$route")"
  [[ "$code" == 200 ]]
  echo "CANDIDATE_HTTP_$route=200"
done
[[ "$(curl --noproxy '*' -sS --max-time 5 -o /dev/null -w '%{http_code}' http://127.0.0.1:3418/api/admin/cms)" == 401 ]]
echo 'CANDIDATE_UNAUTHENTICATED_CMS=401'
TEST
chmod 0644 "$work/test.sh"
unit_requested=true
if systemd-run --quiet --wait --pipe --unit="$unit" \
  --property=DynamicUser=yes --property=PrivateNetwork=yes --property=ProtectSystem=strict \
  --property=ProtectHome=yes --property=PrivateDevices=yes --property=PrivateTmp=yes --property=ProtectProc=invisible \
  --property="InaccessiblePaths=/var/www /var/lib/opal-hotel-cms /etc/opal-hotel" \
  --property="BindReadOnlyPaths=$work/app:/tmp/opal-candidate-app $work/test.sh:/tmp/opal-candidate-test.sh" \
  --property="RuntimeDirectory=$probe_name" --property=RuntimeDirectoryMode=0700 --property=RuntimeDirectoryPreserve=no \
  --property=NoNewPrivileges=yes --property=CPUQuota=100% --property=MemoryMax=768M \
  --property=TasksMax=96 --property=RuntimeMaxSec=90s --property=TimeoutStopSec=10s \
  --property=KillMode=control-group /bin/bash /tmp/opal-candidate-test.sh "$node_bin" "$state_dir" "$host_net" "$production_uid" >"$work/unit.log" 2>&1; then
  unit_completed=true
  grep -E '^CANDIDATE_(PRIVATE_NETWORK=PASS|DISTINCT_UID=PASS|STATE_ISOLATED=PASS|HTTP_(en|ar|admin)=200|UNAUTHENTICATED_CMS=401)$' "$work/unit.log"
  for marker in PRIVATE_NETWORK=PASS DISTINCT_UID=PASS STATE_ISOLATED=PASS HTTP_en=200 HTTP_ar=200 HTTP_admin=200 UNAUTHENTICATED_CMS=401; do
    grep -Fxq "CANDIDATE_$marker" "$work/unit.log" || die "Missing probe evidence"
  done
  echo "CANDIDATE_BOOT=PASS SHA=$sha"
else
  grep -E '^CANDIDATE_(PRIVATE_NETWORK=PASS|DISTINCT_UID=PASS|STATE_ISOLATED=PASS|HTTP_(en|ar|admin)=200|UNAUTHENTICATED_CMS=401)$' "$work/unit.log" || true
  die "Isolated candidate boot failed"
fi
[[ "$(systemctl show "$service" -p MainPID --value)" == "$pid" && "$(systemctl show "$service" -p WorkingDirectory --value)" == "$active" ]] || die "Production service changed during inspection"
systemctl is-active --quiet "$service" || die "Production service inactive after inspection"
for url in https://opalpoolside.com/en https://opalpoolside.com/ar https://opalpoolside.com/admin https://api.opalpoolside.com/api/v1/ping; do
  [[ "$(curl -sS --max-time 12 -o /dev/null -w '%{http_code}' "$url")" == 200 ]] || die "Production health changed"
done
echo 'PRODUCTION_UNCHANGED=PASS'
echo 'ISOLATED_BOOT_ONLY_NO_LIVE_SWITCH_OR_BOOKING_ACCEPTANCE'
