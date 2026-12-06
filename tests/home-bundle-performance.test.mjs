import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
test("Homepage loads the shared calendar only in open booking mode",()=>{
 const head=read("src/components/PremiumMasthead.tsx");
 assert.match(head,/dynamic\(\(\)=>import\("@\/components\/DateRangePicker"\)/);
 assert.doesNotMatch(head,/import \{ DateRangePicker \} from/);
 assert.match(head,/bookingOpen\?<form className="premium-booking-form"/);
 assert.match(head,/useBookingToday\(bookingOpen\)/);
 const hook=read("src/lib/use-booking-today.ts");
 assert.match(hook,/useBookingToday\(enabled=true\)/);
 assert.match(hook,/if\(!enabled\)return/);
 assert.match(hook,/clearInterval\(timer\)/);
});
test("Cold mobile lab audit is isolated and integrated into the existing CI",()=>{
 const script=read("scripts/measure-home-performance.mjs");
 assert.match(script,/http:\/\/127\.0\.0\.1:3002/);
 assert.match(script,/downloadThroughput:50000/);
 assert.match(script,/rate:4/);
 assert.match(script,/jsEncodedBytes/);
 assert.match(script,/context.close\(\)/);
 assert.match(script,/browser.close\(\)/);
 assert.match(read(".github/workflows/poolside-integration.yml"),/node scripts\/measure-home-performance\.mjs/);
});
