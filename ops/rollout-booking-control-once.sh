#!/usr/bin/env bash
# One-off SHA-pinned Opal booking-control rollout. Run as root on the existing VPS.
# No payment, booking, CMS, database or Nginx configuration changes.
set -Eeuo pipefail
die(){ echo "[opal-rollout] ERROR: $*" >&2; exit 1; }
(( EUID == 0 )) || die "Run as root."
[[ $# == 0 ]] || die "No arguments expected."
ROOT=/var/www/opal-releases
REPO=/var/www/opal-hotel
S=opal-hotel.service
CONF=/etc/systemd/system/opal-hotel.service.d/91-release.conf
SHA=09d05ae547a4518fd2afaf39a2596c8651e4b370
PREVIOUS=1f5fe38e475e935a7a1f76a08f20d2c93d199342
PRIOR_ROLLBACK=af393260b1431972af4c06e4d48c522815c193d2
NEW="$ROOT/$SHA"
for cmd in flock systemctl realpath readlink curl git runuser df du lsof find findmnt grep sed mktemp; do
 command -v "$cmd" >/dev/null || die "Missing $cmd"
done
exec 9>/run/lock/opal-poolside-deploy.lock
flock -n 9 || die "Another rollout holds the lock."
[[ -d "$ROOT" && ! -L "$ROOT" && "$(realpath -e "$ROOT")" == "$ROOT" ]] || die "Unexpected release root."
[[ -f "$CONF" && ! -L "$CONF" ]] || die "Unexpected service override."
systemctl is-active --quiet "$S" || die "Service not active."
[[ "$(systemctl show "$S" -p User --value)" == opalhotel ]] || die "Unexpected service user."
OLD="$(systemctl show "$S" -p WorkingDirectory --value)"
[[ "$OLD" == "$ROOT/$PREVIOUS" || "$OLD" == "$NEW" ]] || die "Live release changed; review manually."
[[ "$(grep -c '^WorkingDirectory=' "$CONF")" == 1 ]] || die "Unexpected working directory override."
grep -Fxq "WorkingDirectory=$OLD" "$CONF" || die "Override differs from live release."

built(){
 local d="$ROOT/$1"
 [[ -d "$d" && ! -L "$d" && "$(realpath -e "$d")" == "$d" && -f "$d/.opal-release-sha" && "$(cat "$d/.opal-release-sha")" == "$1" && -s "$d/.next/BUILD_ID" ]] || return 1
 runuser -u opalhotel -- test -x "$d/node_modules/.bin/next"
}
http(){
 local code
 code="$(curl -sS --max-time 15 -o /dev/null -w '%{http_code}' "$1")" || return 1
 [[ "$code" == "$2" ]] || { echo "Unexpected HTTP $code: $1 (expected $2)" >&2; return 1; }
}
health(){
 local expected="$1" pid ready=0
 for i in $(seq 1 30); do
  if http http://127.0.0.1:3418/en 200 2>/dev/null; then ready=1; break; fi
  sleep 1
 done
 [[ "$ready" == 1 ]] || return 1
 systemctl is-active --quiet "$S" || return 1
 [[ "$(systemctl show "$S" -p WorkingDirectory --value)" == "$expected" ]] || return 1
 pid="$(systemctl show "$S" -p MainPID --value)"
 [[ "$pid" =~ ^[1-9][0-9]*$ && "$(readlink -f "/proc/$pid/cwd")" == "$expected" ]] || return 1
 for page in en ar admin; do
  http "https://opalpoolside.com/$page" 200 || return 1
  echo "PASS: /$page"
 done
 http https://api.opalpoolside.com/api/v1/ping 200 || return 1
 http https://opalpoolside.com/api/admin/cms 401 || return 1
 for flag in OPAL_BOOKING_ENABLED=false OPAL_AGENCY_ENABLED=false OPAL_BOOKING_MAINTENANCE=true; do
  grep -zFxq "$flag" "/proc/$pid/environ" || return 1
 done
 if [[ "$expected" == "$NEW" ]]; then
  http https://opalpoolside.com/api/admin/cms/booking-control 401 || return 1
  echo "PASS: Booking Control requires authentication"
 fi
}
audit(){
 bash "$NEW/ops/audit-poolside-releases.sh" "$PREVIOUS"
}
# Only explicitly enumerated, obsolete release directories can be removed.
# Inspect mounts, live references, symlinks, configuration and old rollback files.
remove_known(){
 local sha="$1" keep="$2" d="$ROOT/$1" refs mounts links rc=0
 [[ "$sha" == 4a8d2332b37a7de47e132e8ce98114ae3fc20258 || "$sha" == 4b8f0b29ffdc894374b62c892bc7b1296389ba45 || "$sha" == "$PRIOR_ROLLBACK" ]] || return 1
 [[ "$d" != "$keep" && "$d" != "$NEW" && "$d" != "$ROOT/$PREVIOUS" ]] || return 1
 if [[ ! -e "$d" && ! -L "$d" ]]; then return 0; fi
 built "$sha" || return 1
 [[ "$(systemctl show "$S" -p WorkingDirectory --value)" == "$keep" ]] || return 1
 runuser -u opalhotel -- git -C "$REPO" cat-file -e "$sha^{commit}" || return 1
 mounts="$(findmnt -rn -o TARGET)" || return 1
 if grep -Fq "$d" <<< "$mounts"; then return 1; fi
 refs="$(lsof -nP -F n)" || return 1
 if grep -Fq "$d" <<< "$refs"; then return 1; fi
 links="$(find /var/www /srv /etc -maxdepth 4 -type l -printf '%p -> %l\n')" || return 1
 if grep -Fq "$sha" <<< "$links"; then return 1; fi
 local -a configs=(/etc/systemd /etc/nginx /etc/cron.d /var/spool/cron)
 shopt -s nullglob
 configs+=(/etc/cron.* /etc/crontab /run/systemd/system /usr/lib/systemd/system /root/opal-release.*)
 shopt -u nullglob
 local -a existing=()
 local p
 for p in "${configs[@]}"; do [[ ! -e "$p" && ! -L "$p" ]] || existing+=("$p"); done
 (( ${#existing[@]} > 0 )) || return 1
 grep -rIlF -- "$sha" "${existing[@]}" || rc=$?
 [[ "$rc" == 1 ]] || return 1
 echo "Removing checked obsolete release: $sha"
 rm -rf --one-file-system -- "$d" || return 1
 [[ ! -e "$d" && ! -L "$d" ]]
}
echo "=== STORAGE BEFORE ==="
df -h "$ROOT"
du -sh "$ROOT"
built "${OLD##*/}" || die "Current release marker/runtime missing."
health "$OLD" || die "Current production checks failed; no changes."
if [[ "$OLD" == "$NEW" ]]; then
 echo "ALREADY DEPLOYED: $SHA (no restart)"
 if built "$PREVIOUS"; then
  audit || echo "WARNING: release audit requires review."
 else
  echo "WARNING: designated rollback missing; retention review required."
 fi
 exit 0
fi

runuser -u opalhotel -- git -C "$REPO" fetch origin main
runuser -u opalhotel -- git -C "$REPO" merge-base --is-ancestor "$SHA" origin/main

# Previous operator transcript verified the prior rollback in isolated runtime.
# Require that same exact build and all read-only prerequisites before cleanup.
if [[ -e "$ROOT/4a8d2332b37a7de47e132e8ce98114ae3fc20258" || -e "$ROOT/4b8f0b29ffdc894374b62c892bc7b1296389ba45" ]]; then
 built "$PRIOR_ROLLBACK" || die "Previously tested rollback missing."
 bash "$OLD/ops/check-poolside-candidate.sh" "$PRIOR_ROLLBACK"
 for obsolete in 4a8d2332b37a7de47e132e8ce98114ae3fc20258 4b8f0b29ffdc894374b62c892bc7b1296389ba45; do
  remove_known "$obsolete" "$OLD" || die "Retention check blocked $obsolete; nothing further removed."
 done
fi

if [[ ! -e "$NEW" && ! -L "$NEW" ]]; then
 echo "=== BUILD REVIEWED RELEASE ==="
 runuser -u opalhotel -- bash -c '
  set -o pipefail
  cd /var/www/opal-hotel
  git show "$1:ops/prepare-poolside-release.sh" | bash -s -- "$1" "$2"
 ' _ "$SHA" "$NEW"
else
 echo "=== REUSE EXISTING BUILD ==="
fi
built "$SHA" || die "Candidate incomplete; review before removing or rebuilding."
bash "$NEW/ops/check-poolside-candidate.sh" "$SHA"
BACKUP="$(mktemp /run/opal-release.XXXXXXXX)"
cp -p "$CONF" "$BACKUP"
SWITCHING=1
finish(){
 local rc=$?
 trap - EXIT INT TERM
 if (( SWITCHING )); then
  echo "=== RESTORING PREVIOUS LIVE RELEASE ==="
  if cp -p "$BACKUP" "$CONF" && systemctl daemon-reload && systemctl restart "$S" && health "$OLD"; then
   rm -f "$BACKUP"
   echo "ROLLBACK HEALTHY: $OLD"
  else
   echo "ROLLBACK FAILED: configuration retained at $BACKUP" >&2
  fi
  (( rc != 0 )) || rc=1
 fi
 exit "$rc"
}
trap finish EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
sed -i "s|^WorkingDirectory=$OLD$|WorkingDirectory=$NEW|" "$CONF"
grep -Fxq "WorkingDirectory=$NEW" "$CONF"
systemctl daemon-reload
systemctl restart "$S"
health "$NEW" || die "New production health check failed."
SWITCHING=0
rm -f "$BACKUP"
trap - EXIT INT TERM

echo "DEPLOY SUCCESS: $NEW"
echo "ROLLBACK: $OLD"
# Keep the just-verified former live release. Do not remove the earlier
# rollback automatically: complete authenticated CMS acceptance first.
audit || echo "WARNING: release audit requires review."
echo "=== STORAGE AFTER ==="
df -h "$ROOT"
du -sh "$ROOT"
echo "Production booking flags remain closed. Authenticated CMS acceptance and final retention review remain."
