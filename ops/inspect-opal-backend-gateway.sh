#!/usr/bin/env bash
# Read-only verification of the deployed Laravel contract. No environment,
# database, payment, booking, queue, service, or configuration changes.
set -Eeuo pipefail
set +x
[[ $# -le 1 ]] || { echo "Usage: bash script [deployed Laravel root]"; exit 1; }
python3 - "$@" <<'PY'
import os, pathlib, re, sys, subprocess
Path=pathlib.Path
def laravel(p):
    return p.is_dir() and (p/"artisan").is_file() and (p/"app").is_dir() and (p/"routes").is_dir()
if len(sys.argv)==2:
    root=Path(sys.argv[1]).resolve()
    if not laravel(root):
        sys.exit("Provided path is not a Laravel application root.")
else:
    candidates=set()
    # Prefer the actual Nginx document root from the Opal API vhost.
    for folder in (Path("/etc/nginx/sites-enabled"),Path("/etc/nginx/sites-available"),Path("/etc/nginx/conf.d")):
        if not folder.is_dir(): continue
        for conf in folder.iterdir():
            if "api.opalpoolside.com" not in conf.name or not conf.is_file(): continue
            try:
                for match in re.finditer(r"(?m)^\s*root\s+(/[^;\s]+)\s*;",conf.read_text(errors="replace")):
                    public=Path(match.group(1)).resolve()
                    for p in (public,public.parent):
                        if laravel(p): candidates.add(p)
            except OSError: pass
    if not candidates:
        # Bounded search of the specific Opal API account, not all user data.
        for parent in (Path("/home/opalpoolside-api"),Path("/var/www/opal-poolside-backend"),Path("/srv/opal-poolside-backend"),Path("/var/www/api.opalpoolside.com")):
            if not parent.is_dir(): continue
            for directory,dirs,files in os.walk(parent,followlinks=False):
                p=Path(directory)
                if len(p.relative_to(parent).parts)>=5: dirs[:]=[]
                else: dirs[:]=[d for d in dirs if d not in {".git","vendor","node_modules","storage","bootstrap","public","tests"}]
                if "artisan" in files and laravel(p): candidates.add(p.resolve());dirs[:]=[]
    if len(candidates)!=1:
        print("Cannot uniquely identify deployed Laravel checkout. Candidates:")
        for p in sorted(candidates): print(p)
        sys.exit("Run script with the exact deployed Laravel application root; no changes made.")
    root=next(iter(candidates))
print("=== OPAL BACKEND CONTRACT (READ ONLY) ===")
print("APP_ROOT:",root)
try:
    r=subprocess.run(["git","-C",str(root),"rev-parse","HEAD"],capture_output=True,text=True,timeout=5)
    if r.returncode==0 and re.fullmatch(r"[0-9a-f]{40}\s*",r.stdout): print("BACKEND_SHA:",r.stdout.strip())
    else: print("BACKEND_SHA: unavailable")
except Exception: print("BACKEND_SHA: unavailable")
# Only PHP application source, not .env, storage, logs or credentials.
# Narrow matches; redact any potentially sensitive source line instead of echoing it.
key=re.compile(r"gateway|allow.mock|test.mode|is.test|is.mock|sandbox|payment.environment|mock.booking|booking.mode|OPAL_PUBLIC_BOOKINGS_ENABLED",re.I)
sensitive=re.compile(r"secret|password|api[_-]?key|access[_-]?token|bearer|private[_-]?key|hmac|signature|credential",re.I)
def lines(path,pattern,limit):
    try:
        if path.stat().st_size>1024*1024:return 0
        source=path.read_text(errors="replace").splitlines()
    except OSError:return 0
    matches=[(i+1,l.strip()) for i,l in enumerate(source) if pattern.search(l)]
    if not matches:return 0
    print("\n"+str(path.relative_to(root)))
    for i,l in matches[:limit]:
        print(str(i)+": "+("[redacted sensitive source line]" if sensitive.search(l) else l[:400]))
    if len(matches)>limit:print("... "+str(len(matches)-limit)+" additional matching lines omitted")
    return len(matches)
request_pat=re.compile(r"(?:Booking|Payment).*Request|(?:Create|Pay|Store).*Booking",re.I)
resource_pat=re.compile(r"(?:Booking|Payment).*Resource",re.I)
service_pat=re.compile(r"GatewayFactory|MockGateway|(?:Booking|Payment)(?:Service|Controller)|(?:Mock|Booking|Payment).*Test",re.I)
for title,folders,namepat,pattern,cap in [
    ("CREATE / PAY VALIDATION",["app"],request_pat,key,25),
    ("BOOKING RESPONSE RESOURCES",["app"],resource_pat,key,25),
    ("GATEWAY / ISOLATION / PERSISTENCE",["app"],service_pat,key,25),
    ("PAYMENT CONFIG FLAGS",["config"],re.compile(r"payment|booking|opal",re.I),re.compile(r"allow_mock|PAYMENT_ALLOW_MOCK|OPAL_PUBLIC_BOOKINGS_ENABLED|test_mode|isolation",re.I),12),
    ("TEST EVIDENCE (NOT EXECUTED)",["tests"],service_pat,re.compile(r"mock|gateway|isolation|sandbox|test_mode",re.I),15),
]:
    print("\n=== "+title+" ===")
    count=0; shown=0
    for folder in folders:
        start=root/folder
        if not start.is_dir():continue
        for path in sorted(start.rglob("*.php")):
            if path.is_symlink() or not path.is_file() or not namepat.search(path.stem):continue
            if not path.resolve().is_relative_to(start.resolve()):continue
            if shown>=18:break
            n=lines(path,pattern,cap)
            if n:count+=n;shown+=1
    if not count:print("No matching source lines found in the selected files.")
print("\nREAD_ONLY_CONTRACT_SCAN_COMPLETE")
print("No bookings, payments, tests, artisan commands or environment changes executed.")
print("Review source evidence before enabling the CMS gateway switch.")
PY
