#!/usr/bin/env bash
# Post-deployment acceptance for the exact reviewed Opal frontend.
# No real reservations/payments, no backend mutations, no service restart.
set -Eeuo pipefail
set +x
die(){ echo "[opal-acceptance] ERROR: $*" >&2; exit 1; }
[[ $EUID == 0 ]] || die "Run as root."
[[ $# == 0 || ( $# == 1 && "$1" == "--prune" ) ]] || die "Usage: bash script [--prune]"
PRUNE=false
[[ $# == 0 ]] || PRUNE=true
ROOT=/var/www/opal-releases
REPO=/var/www/opal-hotel
S=opal-hotel.service
ACTIVE="$ROOT/09d05ae547a4518fd2afaf39a2596c8651e4b370"
ROLLBACK="$ROOT/1f5fe38e475e935a7a1f76a08f20d2c93d199342"
RETIRED="$ROOT/af393260b1431972af4c06e4d48c522815c193d2"
for c in flock systemctl systemd-run ss python3 curl readlink realpath git runuser lsof findmnt find grep df du; do
 command -v "$c" >/dev/null || die "Missing $c"
done
exec 9>/run/lock/opal-poolside-deploy.lock
flock -n 9 || die "Another rollout holds the lock."
[[ -d "$ROOT" && ! -L "$ROOT" && "$(realpath -e "$ROOT")" == "$ROOT" ]] || die "Unexpected release root."
verify_live(){
 systemctl is-active --quiet "$S" || return 1
 [[ "$(systemctl show "$S" -p WorkingDirectory --value)" == "$ACTIVE" ]] || return 1
 [[ "$(systemctl show "$S" -p User --value)" == opalhotel ]] || return 1
 PID="$(systemctl show "$S" -p MainPID --value)" || return 1
 [[ "$PID" =~ ^[1-9][0-9]*$ && "$(readlink -f "/proc/$PID/cwd")" == "$ACTIVE" ]] || return 1
 for flag in OPAL_BOOKING_ENABLED=false OPAL_AGENCY_ENABLED=false OPAL_BOOKING_MAINTENANCE=true; do
  grep -zFxq "$flag" "/proc/$PID/environ" || return 1
 done
}
built(){
 local d="$1"
 [[ -d "$d" && ! -L "$d" && "$(realpath -e "$d")" == "$d" && -f "$d/.opal-release-sha" && "$(cat "$d/.opal-release-sha")" == "${d##*/}" && -s "$d/.next/BUILD_ID" ]] || return 1
 runuser -u opalhotel -- test -x "$d/node_modules/.bin/next"
}
verify_live || die "Live release or closed flags differ."
built "$ACTIVE" && built "$ROLLBACK" || die "Release or rollback marker missing."
echo "=== LIVE CMS ACCEPTANCE ==="
# Read only the configured CMS password from the actual service process.
# Send it only over loopback to this same service. No password/cookie in shell
# arguments, output, history, files, or third-party requests.
python3 - "$PID" <<'PY'
import http.client, json, sys
from http.cookies import SimpleCookie

try:
    env = dict(x.split(b"=",1) for x in open("/proc/"+sys.argv[1]+"/environ","rb").read().split(b"\0") if b"=" in x)
    origin = env.get(b"OPAL_CMS_PUBLIC_ORIGIN", b"").decode()
    password = env.get(b"OPAL_CMS_ADMIN_PASSWORD", b"").decode()
    if origin != "https://opalpoolside.com" or len(password) < 16:
        raise ValueError("CMS origin/password prerequisites not met")
    def request(method, path, body=None, cookie=None):
        headers = {"Origin":origin, "Host":"opalpoolside.com", "Content-Type":"application/json","X-Forwarded-Proto":"https","X-Real-IP":"127.0.0.1"}
        if cookie:
            headers["Cookie"] = cookie
        conn = http.client.HTTPConnection("127.0.0.1",3418,timeout=15)
        try:
            conn.request(method,path,body=json.dumps(body) if body is not None else None,headers=headers)
            res=conn.getresponse()
            raw=res.read(1024*1024)
            return res.status, res.getheader("Set-Cookie"), raw
        finally:
            conn.close()
    path="/api/admin/cms/booking-control"
    status,_,_=request("GET",path)
    if status!=401: raise ValueError("Unauthenticated settings not rejected")
    status,header,_=request("POST","/api/admin/cms/login",{"password":password})
    del password,env
    if status!=200 or not header: raise ValueError("CMS login did not succeed")
    cookies=SimpleCookie(); cookies.load(header)
    cookie="opal_cms_session="+cookies["opal_cms_session"].value
    del cookies,header
    def snapshot():
        status,_,raw=request("GET",path,cookie=cookie)
        if status!=200: raise ValueError("Authenticated booking control GET failed")
        return json.loads(raw)
    state=snapshot()
    keys={"day_use","bubble_stay","event","agency"}
    if set(state["effective"])!=keys or any(state["effective"].values()) or state["publicRuntime"] or state["agencyRuntime"]:
        raise ValueError("Expected closed runtime differs")
    if not state["connected"] or state["runtimeGateway"]!="paymob":
        raise ValueError("Expected production Paymob connection not configured")
    if not state["configured"]:
        # Actual initial configuration, not a temporary live write test.
        # Revision check prevents overwriting a policy concurrently saved by an owner.
        policy=state["control"]
        if policy["revision"]!=0: raise ValueError("Unexpected initial revision")
        policy={**policy,"channels":dict.fromkeys(keys,False),"gateway":state["runtimeGateway"]}
        status,_,_=request("PUT",path,{"control":policy,"expectedRevision":0},cookie=cookie)
        if status!=200: raise ValueError("Closed policy initialization failed or conflicted")
        state=snapshot()
        if not state["configured"] or any(state["control"]["channels"].values()) or any(state["effective"].values()) or not state["gatewayReady"]:
            raise ValueError("Initial closed policy readback failed")
        print("PASS: initialized persistent closed policy")
    else:
        print("PASS: existing saved policy preserved")
    print(json.dumps({"configured":state["configured"],"revision":state["control"]["revision"],"requested":state["control"]["channels"],"effective":state["effective"],"desiredGateway":state["control"]["gateway"],"runtimeGateway":state["runtimeGateway"],"gatewayReady":state["gatewayReady"],"managed":state["managed"]},ensure_ascii=True))
    print("PASS: authenticated production settings and closed runtime")
except Exception:
    # Never dump request bodies, headers, credentials, session or exception internals.
    print("CMS acceptance failed. No credentials or session data printed. Check configuration and server status locally.",file=sys.stderr)
    sys.exit(1)
PY
echo "=== ROLLBACK ISOLATED PROBE ==="
NODE="$(readlink -f "/proc/$PID/exe")"
[[ -x "$NODE" ]] || die "Node runtime missing."
[[ -z "$(ss -H -ltn 'sport = :3419')" ]] || die "Probe port occupied."
UNIT="opal-acceptance-probe-$$"
TMP="$(mktemp -d /run/opal-acceptance.XXXXXXXX)"
chown opalhotel: "$TMP"
cleanup(){
 systemctl stop "$UNIT.service" 2>/dev/null || true
 rm -rf --one-file-system -- "$TMP"
}
trap cleanup EXIT
systemd-run --quiet --collect --unit="$UNIT" --uid=opalhotel \
 --property="WorkingDirectory=$ROLLBACK" --property=RuntimeMaxSec=90s \
 --setenv="OPAL_CMS_DATA_DIR=$TMP" \
 --setenv=OPAL_BOOKING_ENABLED=false --setenv=OPAL_AGENCY_ENABLED=false \
 --setenv=OPAL_BOOKING_MAINTENANCE=true \
 "$NODE" "$ROLLBACK/node_modules/next/dist/bin/next" start -H 127.0.0.1 -p 3419
for i in $(seq 1 25); do
 if curl -fsS --max-time 2 http://127.0.0.1:3419/en >/dev/null 2>&1; then break; fi
 sleep 1
done
for page in en ar admin; do
 curl -fsS --max-time 10 "http://127.0.0.1:3419/$page" >/dev/null
 echo "PASS: rollback /$page"
done
systemctl stop "$UNIT.service"
echo "ROLLBACK ISOLATED RUNTIME PASS"
verify_live || die "Live state changed."
curl -fsS --max-time 15 https://opalpoolside.com/en >/dev/null
curl -fsS --max-time 15 https://opalpoolside.com/ar >/dev/null
curl -fsS --max-time 15 https://opalpoolside.com/admin >/dev/null
curl -fsS --max-time 15 https://api.opalpoolside.com/api/v1/ping >/dev/null
echo "=== RETENTION ==="
df -h "$ROOT"
du -sh "$ROOT"
if [[ "$PRUNE" == true ]]; then
 if [[ -e "$RETIRED" || -L "$RETIRED" ]]; then
  built "$RETIRED" || die "Unexpected retired release."
  [[ "$RETIRED" != "$ACTIVE" && "$RETIRED" != "$ROLLBACK" ]] || die "Protected path."
  runuser -u opalhotel -- git -C "$REPO" cat-file -e "${RETIRED##*/}^{commit}"
  runuser -u opalhotel -- git -C "$REPO" merge-base --is-ancestor "${RETIRED##*/}" origin/main
  mounts="$(findmnt -rn -o TARGET)"
  refs="$(lsof -nP -F n)" || die "Process scan incomplete."
  links="$(find /var/www /srv /etc -maxdepth 4 -type l -printf '%p -> %l\n')" || die "Symlink scan incomplete."
  for s in "$mounts" "$refs" "$links"; do
   if grep -Fq "${RETIRED##*/}" <<<"$s"; then die "Retired release still referenced."; fi
  done
  shopt -s nullglob
  paths=(/etc/systemd /etc/nginx /etc/cron.* /etc/crontab /var/spool/cron /run/systemd/system /usr/lib/systemd/system /root/opal-release.*)
  shopt -u nullglob
  existing=()
  for p in "${paths[@]}"; do [[ ! -e "$p" && ! -L "$p" ]] || existing+=("$p"); done
  rc=0
  grep -rIlF -- "${RETIRED##*/}" "${existing[@]}" || rc=$?
  [[ "$rc" == 1 ]] || die "Configuration reference or scan error."
  verify_live || die "Live state changed before cleanup."
  echo "Removing verified retired release: ${RETIRED##*/}"
  rm -rf --one-file-system -- "$RETIRED"
  [[ ! -e "$RETIRED" && ! -L "$RETIRED" ]] || die "Cleanup incomplete."
  echo "RETIRED RELEASE REMOVED"
 else
  echo "Retired release already absent."
 fi
else
 echo "No release deleted; --prune is the explicit retention option after acceptance."
fi
bash "$ACTIVE/ops/audit-poolside-releases.sh" "${ROLLBACK##*/}"
df -h "$ROOT"
du -sh "$ROOT"
echo "POST-DEPLOY ACCEPTANCE PASS"
echo "Authenticated browser UI and backend gateway switching remain separate acceptance items."
