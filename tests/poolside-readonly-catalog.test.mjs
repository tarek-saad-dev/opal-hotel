import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
const source=path=>readFileSync(new URL("../src/"+path,import.meta.url),"utf8");
const exports={};
const js=ts.transpileModule(source("lib/poolside-products.ts"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
new Function("exports",js)(exports);
const {physicalRoomCount}=exports;
test("physical room count comes from inventory, not number of types or availability",()=>{
 const room=(id,n)=>({id,is_active:true,bubbles_count:n});
 assert.equal(physicalRoomCount([room(1,7),room(2,12)]),19);
 assert.equal(physicalRoomCount([room(1,0)]),0);
 assert.equal(physicalRoomCount([]),null);
 assert.equal(physicalRoomCount([room(1,7),room(2,undefined)]),null);
 assert.equal(physicalRoomCount([room(1,7),room(1,7)]),null);
 assert.equal(physicalRoomCount([room(1,-1)]),null);
 assert.equal(physicalRoomCount([room(1,7),{...room(2,999),is_active:false}]),7);
});
test("maintenance shows live catalog without checkout",()=>{
 const config=source("lib/poolside-config.ts");
 assert.match(config,/OPAL_BOOKING_MAINTENANCE!=="true"/);
 assert.match(config,/catalogEnabled=enabled\|\|process\.env\.OPAL_BOOKING_MAINTENANCE==="true"/);
 assert.match(source("components/HotelExperience.tsx"),/bookingEnabled=\{Boolean\(poolside\?\.enabled\)\}/);
 assert.match(source("components/PoolsideCatalog.tsx"),/\(channels\?\.\[kind\]\?\?bookingEnabled\)\?<Link href=\{href\}/);
 assert.match(source("components/PoolsideProductDetail.tsx"),/bookingEnabled\?<Link/);
 assert.match(source("app/[locale]/booking/page.tsx"),/OPAL_BOOKING_MAINTENANCE==="true"/);
});
