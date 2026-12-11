import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const script = fileURLToPath(new URL("../ops/prepare-poolside-release.sh", import.meta.url));
function git(cwd, ...args) {
  const r = spawnSync("git", args, {cwd, encoding:"utf8"});
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
}
for (const phase of ["install", "build", "success", "existing", "replaced", "marked"]) {
  test("isolated release cleanup: " + phase, {skip:process.getuid?.() === 0}, () => {
    const temp = mkdtempSync(join(tmpdir(), "opal-release-test-"));
    try {
      const repo = join(temp, "source");
      const bin = join(temp, "bin");
      const dest = join(temp, "candidate");
      const sentinel = join(temp, "existing-release");
      const record = join(temp, "cache-path");
      mkdirSync(repo); mkdirSync(bin); mkdirSync(sentinel);
      writeFileSync(join(sentinel,"keep"),"unchanged");
      writeFileSync(join(repo,"package.json"),'{"name":"fixture","version":"1.0.0"}\n');
      git(repo,"init","-q");
      git(repo,"add","package.json");
      git(repo,"-c","user.name=Fixture","-c","user.email=fixture@example.invalid","commit","-qm","fixture");
      const sha = git(repo,"rev-parse","HEAD");
      if (phase==="existing") { mkdirSync(dest); writeFileSync(join(dest,"keep"),"preexisting"); }
      writeFileSync(join(bin,"npm"), '#!/usr/bin/env bash\nset -eu\nprintf "%s" "$npm_config_cache" > "$CACHE_RECORD"\nif [[ "$FAIL_PHASE" == install && "$1" == install ]]; then exit 27; fi\nif [[ "$FAIL_PHASE" == replaced && "$1" == install ]]; then\n  mv "$PWD" "$PWD.original"\n  mkdir "$PWD"\n  printf replacement > "$PWD/keep"\n  exit 29\nfi\nif [[ "$FAIL_PHASE" == marked && "$1" == install ]]; then\n  printf protected > .opal-release-sha\n  exit 30\nfi\nif [[ "$1" == run && "$2" == build ]]; then\n  if [[ "$FAIL_PHASE" == build ]]; then exit 28; fi\n  mkdir -p .next\n  printf fixture > .next/BUILD_ID\nfi\n', {mode:0o700});
      const r = spawnSync("bash",[script,sha,dest],{cwd:repo,encoding:"utf8",env:{...process.env,PATH:bin+":"+process.env.PATH,FAIL_PHASE:phase,CACHE_RECORD:record},timeout:30000});
      assert.equal(r.error,undefined);
      assert.equal(r.status,({install:27,build:28,success:0,existing:1,replaced:29,marked:30})[phase],r.stderr+"\n"+r.stdout);
      if (phase==="existing") assert.equal(existsSync(record),false,"build must not run");
      else assert.equal(existsSync(readFileSync(record,"utf8")),false,"task cache remains");
      assert.equal(existsSync(dest),!["install","build"].includes(phase));
      if (phase==="success") assert.equal(readFileSync(join(dest,".opal-release-sha"),"utf8").trim(),sha);
      if (phase==="existing" || phase==="replaced") assert.equal(readFileSync(join(dest,"keep"),"utf8"),phase==="existing"?"preexisting":"replacement");
      if (phase==="marked") assert.equal(readFileSync(join(dest,".opal-release-sha"),"utf8"),"protected");
      assert.equal(readFileSync(join(sentinel,"keep"),"utf8"),"unchanged");
      assert.equal(git(repo,"rev-parse","HEAD"),sha);
    } finally { rmSync(temp,{recursive:true,force:true}); }
  });
}
