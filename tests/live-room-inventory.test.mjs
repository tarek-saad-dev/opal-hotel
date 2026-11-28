import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";

const read=file=>readFileSync(new URL("../"+file,import.meta.url),"utf8");
const js=ts.transpileModule(read("src/lib/room-display.ts"),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {countPhysicalRooms,roomDisplayText}=await import("data:text/javascript;base64,"+Buffer.from(js).toString("base64"));
const type=(id,bubbles,is_active=true)=>({id,is_active,bubbles});
const unit=(id,type,status="available")=>({id,accommodation_type_id:type,status});
test("physical room total counts actual rooms, not room types, date availability or day use",()=>{
  assert.equal(countPhysicalRooms([type(1,[unit(10,1),unit(11,1,"maintenance")]),type(2,[unit(20,2)]),type(3,[unit(30,3)],false)]),3);
  assert.equal(countPhysicalRooms([type(1,[])]),0);
  assert.equal(countPhysicalRooms([]),0);
});
test("incomplete or inconsistent inventory is not displayed as a count",()=>{
  assert.equal(countPhysicalRooms([type(1,undefined)]),null);
  assert.equal(countPhysicalRooms([type(1,[unit(10,1)]),type(2,[unit(10,2)])]),null);
  assert.equal(countPhysicalRooms([type(1,[unit(10,2)])]),null);
});
test("guest copy uses Room while booking identifiers stay unchanged",()=>{
  assert.equal(roomDisplayText("Two Bed Bubble"),"Two Bed Room");
  assert.equal(roomDisplayText("BUBBLES"),"ROOMS");
  assert.equal(roomDisplayText("فقاعة سرير واحد"),"غرفة سرير واحد");
  assert.match(read("src/components/PoolsideBooking.tsx"),/product_type:"bubble_stay"[^\n]+bubbles:selectedAllocations/);
  assert.match(read("src/lib/opal-api.ts"),/available_bubbles:number/);
});
test("public homepage has no legacy room catalog fallback or fixed count",()=>{
  const shell=read("src/components/HotelExperience.tsx");
  assert.match(shell,/<PoolsideCatalog/);
  assert.doesNotMatch(shell,/<PremiumRooms/);
  assert.doesNotMatch(read("src/lib/hotel-content.ts"),/40\s+(?:air-conditioned\s+)?rooms|40\s+غرفة|الأربعون|Six room types/);
  assert.doesNotMatch(read("src/components/BookingExperience.tsx"),/roomTypes\.map/);
});
