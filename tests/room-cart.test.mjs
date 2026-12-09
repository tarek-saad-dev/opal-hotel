import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
const source=readFileSync(new URL("../src/lib/room-cart.ts",import.meta.url),"utf8");
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {dayUseEstimate,toggleRoom,roomCartTotal,toggleCartRoom,togglePartyRoom,changeCartGuests,totalCartGuests}=await import("data:text/javascript;base64,"+Buffer.from(js).toString("base64"));
test("select every physical room independently, without duplicate rooms",()=>{
 let selected=[];
 for(let n=1;n<=20;n++)selected=toggleRoom(selected,n);
 assert.equal(selected.length,20);
 assert.deepEqual(toggleRoom(selected,3),selected.filter(n=>n!==3));
 for(const n of [0,21,1.5,NaN])assert.deepEqual(toggleRoom(selected,n),selected);
});
test("sum authoritative estimates without floating-point rounding or mixed currencies",()=>{
 const q=(value,currency="USD")=>({total_estimate:value,currency});
 assert.deepEqual(roomCartTotal([q("1734.50"),q("850.00")]),{amount:"2584.50",currency:"USD"});
 assert.deepEqual(roomCartTotal([q("0.10"),q("0.2"),q("3")]),{amount:"3.30",currency:"USD"});
 assert.equal(roomCartTotal([]),null);
 for(const value of [undefined,q("-2"),q("1e3"),q("1.234"),q("100","EGP")])assert.equal(roomCartTotal([q("1.00"),value]),null);
});

test("party total derives from room allocations; capacity enforced independently",()=>{
 let cart=toggleCartRoom([],1);
 assert.equal(totalCartGuests(cart),1);
 cart=changeCartGuests(cart,1,20,2);
 assert.equal(totalCartGuests(cart),2);
 cart=toggleCartRoom(cart,5);
 cart=changeCartGuests(cart,5,3,4);
 assert.deepEqual(cart,[{number:1,guests:2},{number:5,guests:4}]);
 assert.equal(totalCartGuests(cart),6);
 cart=changeCartGuests(cart,5,1,4);
 assert.equal(totalCartGuests(cart),6);
 cart=toggleCartRoom(cart,1);
 assert.equal(totalCartGuests(cart),4);
 cart=toggleCartRoom(cart,1);
 assert.equal(totalCartGuests(cart),5);
 assert.equal(totalCartGuests(changeCartGuests(cart,1,-2,2)),5);
});

test("25-person party fills selected rooms by their individual capacities",()=>{
 let cart=[];
 const caps=[2,4,4,4,4,4,3];
 for(let i=0;i<caps.length;i++)cart=togglePartyRoom(cart,i+1,25,caps[i]);
 assert.deepEqual(cart.map(r=>r.guests),[2,4,4,4,4,4,3]);
 assert.equal(totalCartGuests(cart),25);
 cart=togglePartyRoom(cart,3,25,4);
 assert.equal(totalCartGuests(cart),21);
 cart=togglePartyRoom(cart,10,25,3);
 assert.equal(totalCartGuests(cart),24);
 cart=togglePartyRoom(cart,11,25,3);
 assert.equal(cart.at(-1).guests,1);
 assert.equal(totalCartGuests(cart),25);
 assert.deepEqual(togglePartyRoom(cart,0,25,3),cart);
});

test("Day Use estimates multiply the catalog decimal rate without rounding and reject invalid input",()=>{
 assert.deepEqual(dayUseEstimate("0.10","USD",3),{amount:"0.30",currency:"USD"});
 assert.deepEqual(dayUseEstimate("250.00","EGP",25),{amount:"6250.00",currency:"EGP"});
 assert.deepEqual(dayUseEstimate("0","USD",1),{amount:"0.00",currency:"USD"});
 for(const count of [0,-1,1.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1])assert.equal(dayUseEstimate("250","EGP",count),null);
 for(const rate of [null,"-10","1e3","1.234",100])assert.equal(dayUseEstimate(rate,"USD",1),null);
 assert.equal(dayUseEstimate("250","INVALID",2),null);
});
