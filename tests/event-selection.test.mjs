import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
const source=readFileSync(new URL("../src/lib/event-selection.ts",import.meta.url),"utf8");
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {eventDate,eventSelection}=await import("data:text/javascript;base64,"+Buffer.from(js).toString("base64"));
const landing={availability_state:"booking_open",purchase_enabled:true,public_sales_enabled:true,is_preview:false,schedule_meta:{is_multi_day:true,is_single_day:false},date_availability:[{visit_date:"2026-12-25",bookable:true},{visit_date:"2026-12-26",bookable:false}],packages:[{id:1,is_active:true,is_purchasable:true,guests_per_package:2,website_price:"90.00"},{id:2,is_active:true,is_purchasable:true,guests_per_package:4,website_price:"160.00"}]};
const availability={availability_state:"booking_open",sales_enabled:true,remaining_guest_capacity:6,packages:[{id:1,is_purchasable:true,max_purchasable_units:2},{id:2,is_purchasable:true,max_purchasable_units:null}]};
test("period dates require explicit bookable selection; single day resolves automatically",()=>{
 assert.equal(eventDate(landing,""),null);
 assert.equal(eventDate(landing,"2026-12-26"),null);
 assert.equal(eventDate(landing,"2026-12-25"),"2026-12-25");
 assert.equal(eventDate({...landing,schedule_meta:{is_single_day:true,resolved_visit_date:"2026-12-25"}},""),"2026-12-25");
});
test("selection combines package quantities and estimated price with aggregate guest limit",()=>{
 const result=eventSelection(landing,availability,{1:1,2:1});
 assert.equal(result.valid,true);assert.equal(result.guests,6);assert.equal(result.total,250);
 assert.equal(eventSelection(landing,availability,{1:2,2:1}).valid,false);
 assert.equal(eventSelection(landing,availability,{1:8}).rows[0].quantity,2);
});
test("sales and preview gates fail closed; null caps are not zero",()=>{
 assert.equal(eventSelection(landing,availability,{2:1}).valid,true);
 for(const patch of [{purchase_enabled:false},{public_sales_enabled:false},{is_preview:true}])assert.equal(eventSelection({...landing,...patch},availability,{1:1}).valid,false);
 assert.equal(eventSelection(landing,{...availability,sales_enabled:false},{1:1}).valid,false);
 assert.equal(eventSelection(landing,null,{1:1}).valid,false);
});
