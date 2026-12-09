import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
const source=readFileSync(new URL("../src/lib/booking-control.ts",import.meta.url),"utf8");
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {defaultBookingControl,validateBookingControl,effectiveBookingControl,bookingChannels}=await import("data:text/javascript;base64,"+Buffer.from(js).toString("base64"));
const runtime={enabled:true,agency:true,origin:"https://api.hotel.example.org",gateway:"paymob"};
test("booking control defaults closed and validates exact channel schema",()=>{
 const value=defaultBookingControl();
 assert.deepEqual(validateBookingControl(value),value);
 assert.ok(bookingChannels.every(k=>!value.channels[k]));
 assert.throws(()=>validateBookingControl({...value,gateway:"unknown"}));
 assert.throws(()=>validateBookingControl({...value,channels:{...value.channels,event:"true"}}));
 assert.throws(()=>validateBookingControl({...value,channels:{...value.channels,unknown:true}}));
});
test("each channel can open without opening other channels",()=>{
 for(const key of bookingChannels){
  const value=defaultBookingControl();value.channels[key]=true;
  assert.deepEqual(effectiveBookingControl(value,runtime).channels,value.channels);
 }
});
test("emergency flags, disconnected backend and unconfigured gateway fail closed",()=>{
 const value=defaultBookingControl();for(const key of bookingChannels)value.channels[key]=true;
 const closed=defaultBookingControl().channels;
 assert.deepEqual(effectiveBookingControl(value,{...runtime,enabled:false,agency:false}).channels,closed);
 assert.deepEqual(effectiveBookingControl(value,{...runtime,origin:""}).channels,closed);
 const mismatch=effectiveBookingControl({...value,gateway:"mock"},runtime);
 assert.deepEqual(mismatch.channels,closed);assert.equal(mismatch.gatewayReady,false);
 assert.equal(effectiveBookingControl(value,{...runtime,enabled:false}).channels.agency,true);
 assert.equal(effectiveBookingControl(value,{...runtime,agency:false}).channels.day_use,true);
});
test("legacy runtime behavior is preserved until a policy is saved",()=>{
 assert.ok(Object.values(effectiveBookingControl(null,runtime).channels).every(Boolean));
});
test("explicitly managed runtime starts closed without a saved policy",()=>{
 assert.deepEqual(effectiveBookingControl(null,{...runtime,managed:true}).channels,defaultBookingControl().channels);
 const value=defaultBookingControl();value.channels.event=true;
 assert.deepEqual(effectiveBookingControl(value,{...runtime,managed:true}).channels,value.channels);
});
test("mock remains restricted to the isolated configured gateway",()=>{
 const value=defaultBookingControl("mock");value.channels.day_use=true;
 assert.equal(effectiveBookingControl(value,{...runtime,gateway:"mock",origin:"http://127.0.0.1:8000"}).channels.day_use,true);
 assert.equal(effectiveBookingControl(value,runtime).channels.day_use,false);
});

test("CMS selected gateway becomes active only with explicit switching and mock authorization",()=>{
 const saved=defaultBookingControl("mock");saved.channels.bubble_stay=true;
 const flags={...runtime,managed:true,switchEnabled:true,mockAccess:true};
 assert.equal(effectiveBookingControl(saved,flags).gateway,"mock");
 assert.equal(effectiveBookingControl(saved,flags).channels.bubble_stay,true);
 assert.equal(effectiveBookingControl(saved,{...flags,mockAccess:false}).channels.bubble_stay,false);
 assert.equal(effectiveBookingControl(saved,{...flags,enabled:false}).channels.bubble_stay,false);
 assert.equal(effectiveBookingControl(saved,{...flags,switchEnabled:false}).channels.bubble_stay,false);
 assert.equal(effectiveBookingControl({...saved,gateway:"paymob"},{...flags,mockAccess:false}).channels.bubble_stay,true);
});

test("Zalina-style provenance requires a matching explicit runtime mode ceiling",()=>{
 const saved=defaultBookingControl("mock");saved.channels.bubble_stay=true;
 const flags={...runtime,managed:true,switchEnabled:true,mockAccess:true,provenance:true};
 assert.equal(effectiveBookingControl(saved,{...flags,modeCeiling:"mock"}).channels.bubble_stay,true);
 assert.equal(effectiveBookingControl(saved,{...flags,modeCeiling:"paymob"}).channels.bubble_stay,false);
 assert.equal(effectiveBookingControl(saved,{...flags,modeCeiling:null}).channels.bubble_stay,false);
 assert.equal(effectiveBookingControl(saved,{...flags,modeCeiling:"mock",mockAccess:false}).channels.bubble_stay,false);
 assert.equal(effectiveBookingControl(saved,{...flags,modeCeiling:"mock",switchEnabled:false}).channels.bubble_stay,false);
 const live={...saved,gateway:"paymob"};
 assert.equal(effectiveBookingControl(live,{...flags,modeCeiling:"mock"}).channels.bubble_stay,false);
 assert.equal(effectiveBookingControl(live,{...flags,modeCeiling:"paymob"}).channels.bubble_stay,true);
});
