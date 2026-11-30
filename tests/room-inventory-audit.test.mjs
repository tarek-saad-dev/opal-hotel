import test from "node:test";
import assert from "node:assert/strict";
import {auditInventory} from "../scripts/audit-room-inventory.mjs";
const fixture=()=>[
 ["single",1,2],["double",3,9],["triple",10,20]
].map(([kind,start,end],index)=>({id:index+1,slug_en:kind+"-room",name_en:kind+" Room",is_active:true,bubbles_count:end-start+1,bubbles:Array.from({length:end-start+1},(_,i)=>({id:100+start+i,code:"ROOM-"+String(start+i).padStart(2,"0"),accommodation_type_id:index+1,status:"active"}))}));
test("accepts exact 20-room layout with explicit codes and correct counts",()=>{
 const result=auditInventory(fixture());
 assert.deepEqual(result.issues,[]);
 assert.deepEqual(result.rows.map(r=>r.room),Array.from({length:20},(_,i)=>i+1));
 assert.equal(result.rows[11].unit_id,112);
});
test("rejects missing, duplicate, misclassified and extra active inventory",()=>{
 const rooms=fixture();
 rooms[1].bubbles[0].code="ROOM-01";
 rooms[2].bubbles[0].id=101;
 rooms[0].bubbles_count=9;
 rooms.push({...rooms[0],id:4,slug_en:"unknown-room",name_en:"Other"});
 const result=auditInventory(rooms);
 assert.ok(result.issues.some(i=>i.includes("count differs")));
 assert.ok(result.issues.some(i=>i.includes("ambiguous unit codes")));
 assert.ok(result.issues.some(i=>i.includes("Duplicate unit ID")));
 assert.ok(result.issues.some(i=>i.includes("exactly 3 active")));
});
test("rejects empty and ambiguous types without guessing unit identity",()=>{
 assert.equal(auditInventory([]).rows.length,0);
 const rooms=fixture();
 rooms.push({...rooms[0],id:4});
 assert.ok(auditInventory(rooms).issues.some(i=>i.includes("single: missing or ambiguous")));
});
