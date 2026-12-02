import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
const source=readFileSync(new URL("../src/lib/room-cart.ts",import.meta.url),"utf8");
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {toggleRoom,roomCartTotal}=await import("data:text/javascript;base64,"+Buffer.from(js).toString("base64"));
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
