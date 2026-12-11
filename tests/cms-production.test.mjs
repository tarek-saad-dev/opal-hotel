import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const read = name => readFileSync(new URL("../" + name, import.meta.url), "utf8");

test("Opal production deploy and CMS smoke scripts are valid Bash", () => {
  for (const file of ["ops/deploy-vps.sh", "ops/check-cms-production.sh", "ops/prepare-poolside-release.sh", "ops/check-poolside-candidate.sh", "ops/audit-poolside-releases.sh"]) {
    const r = spawnSync("bash", ["-n", file], { encoding: "utf8" });
    assert.equal(r.status, 0, file + ": " + r.stderr);
  }
});

test("Existing Opal managed systemd service receives CMS data and secrets via a safe drop-in", () => {
  const deploy = read("ops/deploy-vps.sh");
  assert.match(deploy, /CMS_DROPIN_DIR=\/etc\/systemd\/system\/opal-hotel\.service\.d/);
  assert.match(deploy, /# Managed by Opal Hotel CMS/);
  assert.match(deploy, /Environment=OPAL_CMS_DATA_DIR=\/var\/lib\/opal-hotel-cms/);
  assert.match(deploy, /EnvironmentFile=\/etc\/opal-hotel\/cms\.env/);
  assert.match(deploy, /Existing CMS systemd override is not Opal-managed/);
  assert.doesNotMatch(deploy, /sed -i .*NEXT_TELEMETRY_DISABLED/);
});

test("CMS production smoke script is read-only and checks private endpoints", () => {
  const src = read("ops/check-cms-production.sh");
  assert.match(src, /BASE="https:\/\/\$DOMAIN"/);
  assert.match(src, /expect \/api\/admin\/cms 401/);
  assert.match(src, /check_preview \/en\/preview/);
  assert.match(src, /data\.configured !== true/);
  assert.match(src, /data\.authenticated !== false/);
  assert.doesNotMatch(src, /(--insecure| -k |OPAL_CMS_ADMIN_PASSWORD|curl .*--data|curl .*--request POST)/);
});


test("Unpublished photo uploads remain private and public images require all approvals", () => {
  const store = read("src/lib/cms-store.ts");
  const media = read("src/app/api/cms/media/[filename]/route.ts");
  assert.match(store, /export async function isPublishedCmsImage/);
  assert.match(store, /return hasCompleteCmsMedia\(published\)/);
  assert.match(store, /hasApprovedCmsLogo\(published\)&&published\.media\.logo===src/);
  assert.match(media, /if\(!published&&!await isCmsAuthenticated\(\)\)/);
  assert.match(media, /published\?"public, max-age=600":"private, no-store"/);
});

test("Existing service is protected from the initial installer",()=>{
 const install=read("ops/deploy-vps.sh");
 assert.ok(install.indexOf("Existing Opal service detected")<install.indexOf('install -d -o "$APP_USER"'));
 assert.match(install,/systemctl is-active --quiet opal-hotel\.service/);
});
test("Candidate preparation isolates cache and records only successful builds",()=>{
 const build=read("ops/prepare-poolside-release.sh");
 assert.match(build,/mktemp -d \/tmp\/opal-npm-cache/);
 assert.match(build,/trap cleanup EXIT/);
 assert.match(build,/export npm_config_cache="\$CACHE_DIR"/);
 assert.ok(build.indexOf("npm run build")<build.indexOf("test -s .next/BUILD_ID"));
 assert.match(build,/OPAL_BOOKING_ENABLED=false OPAL_AGENCY_ENABLED=false/);
});
test("Candidate preflight is read-only, verifies rollback path and checks closed flags",()=>{
 const preflight=read("ops/check-poolside-candidate.sh");
 assert.match(preflight,/ACTIVE_ROLLBACK/);
 assert.match(preflight,/\$booking.*false.*\$agency.*false.*\$maintenance.*true/);
 assert.match(preflight,/api\/admin\/cms" 401/);
 assert.match(preflight,/api\/v1\/ping" 200/);
 assert.doesNotMatch(preflight,/systemctl (restart|stop|start|daemon-reload)|rm -|git reset|--request POST|--insecure/);
});

test("Production release audit checks source as the service user and identifies explicit rollback",()=>{
 const audit=read("ops/audit-poolside-releases.sh");
 assert.match(audit,/runuser -u opalhotel -- git -C "\$REPO" cat-file/);
 assert.match(audit,/PROTECTED ROLLBACK/);
 assert.match(audit,/release_count > 2/);
 assert.doesNotMatch(audit,/\brm\s+-|systemctl restart|git reset/);
});
test("Production candidate preparation limits accumulation before creating directories",()=>{
 const build=read("ops/prepare-poolside-release.sh");
 assert.match(build,/\$PARENT" == \/var\/www\/opal-releases/);
 assert.match(build,/existing <= 2/);
 assert.ok(build.indexOf("existing <= 2")<build.indexOf('mkdir -- "$DEST"'));
 // The only permitted removal of a release directory is an incomplete,
 // task-created candidate whose identity and production safety were checked.
 assert.match(build,/rc != 0/);
 assert.match(build,/\! -e "\$DEST\/\.opal-release-sha"/);
 assert.match(build,/"\$current_id" == "\$DEST_ID"/);
 assert.match(build,/"\$active" == "\$DEST"/);
 assert.match(build,/findmnt -rn -o TARGET/);
 assert.equal((build.match(/rm -rf --one-file-system -- "\$DEST"/g)||[]).length,1);
 assert.doesNotMatch(build,/rm [^\n]*(?:\$ACTIVE|\$ROOT|\$PARENT)/);
});
