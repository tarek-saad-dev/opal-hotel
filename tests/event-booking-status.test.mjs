import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
const source=readFileSync(new URL("../src/lib/event-booking-status.ts",import.meta.url),"utf8");
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {eventCanPay,eventPaymentDeadline,eventQrPayload,eventShouldPoll}=await import("data:text/javascript;base64,"+Buffer.from(js).toString("base64"));
const origin="https://api.opalpoolside.com";
const now=Date.parse("2026-12-25T12:00:00Z");
const pending={product_type:"event",booking_reference:"opaque-ref",booking_code:"OPL-EXAMPLE",status:"pending_payment",total:"100.00",requires_payment:true,zero_total_confirmed:false,payment:{status:"pending"},payment_expires_at:"2026-12-25T12:15:00Z",hold_expires_at:"2026-12-25T12:10:00Z"};
test("payment needs a positive amount, explicit backend permission and an unexpired hold",()=>{
 assert.equal(eventCanPay(pending,true,now),true);
 assert.equal(eventPaymentDeadline(pending),Date.parse(pending.hold_expires_at));
 assert.equal(eventCanPay(pending,true,Date.parse(pending.hold_expires_at)),false);
 assert.equal(eventCanPay(pending,false,now),false);
 for(const patch of [{requires_payment:false},{total:"0.00"},{total:"bad"},{zero_total_confirmed:true},{status:"confirmed"},{status:"expired"},{status:"paid"},{payment:{status:"paid"}},{payment:{status:"refunded"}},{payment_expires_at:null},{hold_expires_at:"bad"}])assert.equal(eventCanPay({...pending,...patch},true,now),false);
 assert.equal(eventCanPay({...pending,status:"failed",payment:{status:"failed"}},true,now),true);
});
const credential={type:"booking",booking_code:pending.booking_code,lookup_path:"/api/v1/tickets/"+pending.booking_code,qr_payload_url:origin+"/api/v1/tickets/"+pending.booking_code};
const confirmed={...pending,status:"confirmed",requires_payment:false,ticket_fulfillment_status:"completed"};
test("booking code alone is never a QR credential",()=>{
 assert.equal(eventQrPayload(confirmed,origin),null);
 assert.equal(eventQrPayload({...confirmed,credential},origin),credential.qr_payload_url);
 for(const patch of [{status:"pending_payment"},{status:"cancelled"},{status:"checked_out"},{ticket_fulfillment_status:"pending"}])assert.equal(eventQrPayload({...confirmed,credential,...patch},origin),null);
});
test("credential identity and destination must match the authoritative booking and API",()=>{
 for(const patch of [{type:"unit"},{booking_code:"OPL-OTHER"},{lookup_path:"/api/v1/tickets/other"},{qr_payload_url:"https://evil.example/api/v1/tickets/OPL-EXAMPLE"},{qr_payload_url:credential.qr_payload_url+"?extra=1"},{qr_payload_url:credential.qr_payload_url+"#x"}])assert.equal(eventQrPayload({...confirmed,credential:{...credential,...patch}},origin),null);
});
test("event polling is bounded and stops at terminal or paid states",()=>{
 assert.equal(eventShouldPoll(pending,1),true);
 assert.equal(eventShouldPoll(pending,30),false);
 for(const status of ["confirmed","paid","failed","expired","cancelled"])assert.equal(eventShouldPoll({...pending,status},1),false);
});
