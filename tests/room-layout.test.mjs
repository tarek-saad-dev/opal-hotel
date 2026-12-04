import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
const source=readFileSync(new URL("../src/lib/room-layout.ts",import.meta.url),"utf8");
const exports={};
new Function("exports",ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(exports);
const {roomPlan,roomKinds,roomMediaKey,matchRoomTypes,mapAvailableUnits,roomNumberFromCode}=exports;
test("owner schematic preserves all 20 room positions and counts",()=>{
 assert.deepEqual(roomPlan.map(r=>r.number),Array.from({length:20},(_,i)=>i+1));
 assert.deepEqual(roomKinds.map(k=>roomPlan.filter(r=>r.kind===k).length),[2,7,11]);
 const r=n=>roomPlan[n-1];
 assert.equal(r(1).x,r(9).x);assert.ok(r(1).y>r(9).y);
 assert.equal(r(9).y,r(13).y);assert.ok(r(13).x<r(10).x);
 assert.equal(r(14).x,r(20).x);assert.ok(r(14).y<r(20).y);assert.ok(r(14).x<r(13).x);
 assert.equal(new Set(roomKinds.map(roomMediaKey)).size,3);
});
test("room type matching never uses capacity or ambiguous names",()=>{
 const p={id:9,is_active:true,slug_en:"one-bed-bubble",name_en:"Single Room",max_guests:2};
 assert.equal(matchRoomTypes([p]).single,p);
 assert.deepEqual(matchRoomTypes([{...p,slug_en:"unknown",name_en:"Other"}]),{});
 assert.deepEqual(matchRoomTypes([p,{...p,id:10}]),{});
});
test("physical room codes are not inferred from unit ids, order or duplicate numbers",()=>{
 const p={id:81,code:"ROOM-01",accommodation_type_id:15};
 assert.equal(roomNumberFromCode("ROOM-01"),1);
 assert.equal(roomNumberFromCode("B20"),20);
 for(let n=1;n<=20;n++)assert.equal(roomNumberFromCode("R-"+String(n).padStart(2,"0")),n);
 for(const code of ["R-00","R-21","R-101","XR-01","R-01-extra"])assert.equal(roomNumberFromCode(code),null);
 assert.equal(roomNumberFromCode("room-101"),null);
 assert.equal(mapAvailableUnits([p],"single",15).get(1),p);
 assert.equal(mapAvailableUnits([{...p,code:"unknown"}],"single",15).size,0);
 assert.equal(mapAvailableUnits([{...p,code:"ROOM-03"}],"single",15).size,0);
 assert.equal(mapAvailableUnits([p,{...p,id:82}],"single",15).size,0);
 assert.equal(mapAvailableUnits([p,{...p,code:"ROOM-02"}],"single",15).size,0);
 assert.equal(mapAvailableUnits([p],"single",99).size,0);
});

test("exact room handoff rejects substituted unit, wrong type, and invalid query",()=>{
 const {parseExactRoom,exactRoomUnit,exactRoomBookingPath}=exports;
 const requested=parseExactRoom("1","901");
 assert.deepEqual(requested,{number:1,id:901});
 for(const [n,id] of [["0","901"],["21","901"],["1","0"],["1","9007199254740992"],[["1"],"901"]])assert.equal(parseExactRoom(n,id),null);
 const unit={id:901,code:"R-01",accommodation_type_id:15};
 const product={id:15,is_active:true,slug_en:"single-room",name_en:"Single Room",bubbles:[unit]};
 const result={availability:true,available_bubbles:1,bubbles:[unit]};
 assert.equal(exactRoomUnit(product,result,requested),unit);
 assert.equal(exactRoomUnit(product,{...result,bubbles:[{...unit,id:902}]},requested),undefined);
 assert.equal(exactRoomUnit(product,{...result,bubbles:[{...unit,code:"ROOM-02"}]},requested),undefined);
 assert.equal(exactRoomUnit(product,{...result,availability:false},requested),undefined);
 assert.equal(exactRoomUnit({...product,slug_en:"double-room",name_en:"Double Room"},result,requested),undefined);
 const q=new URL(exactRoomBookingPath("ar",product,requested,"2027-01-01","2027-01-02",2),"https://example.invalid").searchParams;
 assert.equal(q.get("roomNumber"),"1");assert.equal(q.get("unitId"),"901");assert.equal(q.get("adults"),"2");
});

test("room money labels preserve exact API decimals and reject malformed quotes",()=>{
 const {roomMoneyLabel}=exports;
 assert.equal(roomMoneyLabel("1734.50","EGP"),"EGP 1734.50");
 assert.equal(roomMoneyLabel("875.00","EGP"),"EGP 875.00");
 assert.equal(roomMoneyLabel("0","EGP"),"EGP 0");
 for(const value of [null,875,NaN,"","-1.00","1e3","1.234","1,000","Infinity"," 875.00"])assert.equal(roomMoneyLabel(value,"EGP"),null);
 for(const currency of [null,"egp","EG","EGP ","<script>"])assert.equal(roomMoneyLabel("875.00",currency),null);
});

test("map cart handoff preserves all 20 exact room IDs and individual guests",()=>{
 const {parseExactRoomCart,encodeExactRoomCart,exactRoomCartBookingPath}=exports;
 const rows=Array.from({length:20},(_,i)=>({number:i+1,id:900+i,guests:i%2+1}));
 const url=new URL(exactRoomCartBookingPath("en",rows,"2027-01-01","2027-01-03"),"https://example.invalid");
 assert.deepEqual(parseExactRoomCart(url.searchParams.get("rooms")),rows);
 assert.equal(url.searchParams.get("checkin"),"2027-01-01");
 assert.equal(url.searchParams.get("checkou"+"t"),"2027-01-03");
 for(const raw of ["","1:10:1,1:11:2","1:10:1,2:10:1","21:10:1","1:0:1","1:10:0","1:10:9","1:10:1:extra","1:9007199254740992:1",["1:10:1"]])assert.equal(parseExactRoomCart(raw),null);
 assert.equal(encodeExactRoomCart(rows).split(",").length,20);
});

test("room-map draft preserves dates and all 20 guest allocations without IDs or personal data",()=>{
 const {parseRoomMapDraft,roomMapDraftPath}=exports;
 const rows=Array.from({length:20},(_,i)=>({number:i+1,guests:i%8+1,id:100+i,price:"999.00",email:"never@example.invalid"}));
 const url=new URL(roomMapDraftPath("ar",rows,"2027-01-01","2027-01-03"),"https://example.invalid");
 assert.equal(url.pathname,"/ar/rooms-map");
 assert.deepEqual([...url.searchParams.keys()],["draft","checkin","checkout"]);
 assert.deepEqual(parseRoomMapDraft(url.searchParams.get("draft")),rows.map(({number,guests})=>({number,guests})));
 assert.equal(url.searchParams.get("checkin"),"2027-01-01");
 assert.equal(url.searchParams.get("checkout"),"2027-01-03");
 assert.deepEqual(parseRoomMapDraft(""),[]);
 for(const raw of ["1:2,1:3","21:1","1:0","1:9","1:2:3","01:2","1:2,",["1:2"],"a".repeat(101)])assert.equal(parseRoomMapDraft(raw),null);
});

test("party size is bounded by all room allocations, not the single-room limit",()=>{
 const {parsePartySize,roomMapDraftPath,MAX_PARTY_GUESTS}=exports;
 assert.equal(parsePartySize("25"),25);
 assert.equal(parsePartySize(String(MAX_PARTY_GUESTS)),MAX_PARTY_GUESTS);
 for(const value of ["","0","161","999","-1","1.5","025",["25"]])assert.equal(parsePartySize(value),null);
 const q=new URL(roomMapDraftPath("ar",[{number:1,guests:2}],"2027-01-01","2027-01-02",25),"https://example.invalid").searchParams;
 assert.equal(q.get("party"),"25");
});
