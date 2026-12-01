import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
const source=readFileSync(new URL("../src/lib/agency-booking-policy.ts",import.meta.url),"utf8");
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {agencyCanPay,agencyPaymentDeadline}=await import("data:text/javascript;base64,"+Buffer.from(js).toString("base64"));
const now=Date.parse("2026-12-01T12:00:00Z");
const booking={product_type:"bubble_stay",status:"pending_payment",can_pay:true,total:"100.00",payment_expires_at:"2026-12-01T12:20:00Z",hold_expires_at:"2026-12-01T12:10:00Z"};
test("agency payment requires explicit permission, supported product and a positive total",()=>{
 assert.equal(agencyCanPay(booking,now),true);
 for(const patch of [{can_pay:false},{can_pay:undefined},{product_type:"event"},{total:"0.00"},{total:"bad"},{status:"confirmed"},{payment:{status:"paid"}}])assert.equal(agencyCanPay({...booking,...patch},now),false);
});
test("agency payment uses earliest authoritative deadline and fails closed",()=>{
 assert.equal(agencyPaymentDeadline(booking),Date.parse(booking.hold_expires_at));
 assert.equal(agencyCanPay(booking,Date.parse(booking.hold_expires_at)),false);
 assert.equal(agencyCanPay({...booking,payment_expires_at:null,hold_expires_at:null},now),false);
 assert.equal(agencyCanPay({...booking,hold_expires_at:"invalid"},now),false);
});
