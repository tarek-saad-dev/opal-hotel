import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const file = 'ops/test-poolside-candidate-runtime.sh';
test('candidate runtime probe validates input before inspecting host',()=>{
 const r=spawnSync('bash',[file,'not-a-sha'],{encoding:'utf8'});
 assert.equal(r.status,1);
 assert.match(r.stderr,/Invalid commit SHA/);
});
test('candidate runtime probe is isolated and never switches production',()=>{
 const s=readFileSync(file,'utf8');
 assert.equal(spawnSync('bash',['-n',file]).status,0);
 for(const token of ['PrivateNetwork=yes','ProtectSystem=strict','NoNewPrivileges=yes','MemoryMax=768M','CPUQuota=100%','RuntimeMaxSec=90s','InaccessiblePaths=/var/www /var/lib/opal-hotel-cms /etc/opal-hotel','env -i','flock -n','CANDIDATE_BOOT=PASS','CANDIDATE_PROBE_CLEANUP=PASS','PRODUCTION_UNCHANGED=PASS','cmp -s','OPAL_BOOKING_ENABLED=false','OPAL_AGENCY_ENABLED=false']) assert.ok(s.includes(token),token);
 assert.doesNotMatch(s,/systemctl\s+(restart|start|daemon-reload)\b|git reset|--request POST/);
 assert.equal((s.match(/rm -rf --one-file-system -- "\$work"/g)||[]).length,1);
});

test('candidate process must not share production identity or host-readable artifacts',()=>{
 const s=readFileSync(file,'utf8');
 for(const token of ['DynamicUser=yes','ProtectProc=invisible','PrivateTmp=yes','BindReadOnlyPaths=','RuntimeDirectoryMode=0700','chmod 0700 "$work"','CANDIDATE_DISTINCT_UID=PASS','CANDIDATE_STATE_ISOLATED=PASS']) assert.ok(s.includes(token),token);
 assert.doesNotMatch(s,/--property=User=opalhotel\b|--property="ReadWritePaths=\$work\/app/);
});
