import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
const source=readFileSync(new URL("../src/lib/opal-api.ts",import.meta.url),"utf8");
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {apiOrigin,makeOpalApi,OpalApiError,paymentDestination,poolsideConnection,isConfirmed,shouldPoll,eventPurchaseEnabled}=await import("data:text/javascript;base64,"+Buffer.from(js).toString("base64"));
const origin="http://127.0.0.1:8000";

test("origin and payment URL restrictions",()=>{
  assert.equal(apiOrigin(origin+"/"),origin);
  assert.throws(()=>apiOrigin(origin+"/api/v1"));
  assert.throws(()=>apiOrigin("https://user:pass@example.com"));
  assert.throws(()=>paymentDestination("javascript:alert(1)","paymob",origin));
  assert.throws(()=>paymentDestination("http://example.com/pay","mock",origin));
  assert.throws(()=>paymentDestination("https://example.com/pay","mock",origin));
  assert.throws(()=>paymentDestination("http://example.com/pay","paymob",origin));
  assert.throws(()=>paymentDestination("https://user:pass@example.com/pay","paymob",origin));
  assert.equal(paymentDestination(origin+"/mock-pay?txn=test","mock",origin),origin+"/mock-pay?txn=test");
});
test("payment status is not confirmation",()=>{
  assert.equal(isConfirmed("paid"),false);
  assert.equal(shouldPoll("paid"),true);
  assert.equal(isConfirmed("confirmed"),true);
  assert.equal(shouldPoll("expired"),false);
});
test("request routes, locale, payload and no caching",async()=>{
  const old=globalThis.fetch;const calls=[];
  globalThis.fetch=async(url,options)=>{calls.push({url,options});return Response.json({success:true,data:{}});};
  try{
    const api=makeOpalApi(origin,"ar");
    const body={product_type:"day_use",guests:2,guest_name:"Example",guest_email:"guest@example.com",guest_phone:"12345678",visit_date:"2026-12-01",day_use_product_id:7};
    await api.create(body);await api.availability("two-bed-bubble","2026-12-01","2026-12-03",2);await api.pay("opaque/ref","mock");
    assert.equal(calls[0].url,origin+"/api/v1/bookings");
    assert.deepEqual(JSON.parse(calls[0].options.body),body);
    assert.equal(calls[0].options.headers["Accept-Language"],"ar");
    assert.equal(calls[0].options.cache,"no-store");
    assert.equal(calls[1].url,origin+"/api/v1/accommodations/two-bed-bubble/availability?check_in=2026-12-01&check_out=2026-12-03&guests=2");
    assert.equal(calls[2].url,origin+"/api/v1/bookings/opaque%2Fref/pay");
    assert.deepEqual(JSON.parse(calls[2].options.body),{gateway:"mock"});
  }finally{globalThis.fetch=old;}
});
test("error envelopes and rate limits remain distinguishable",async()=>{
  const old=globalThis.fetch;
  try{
    globalThis.fetch=async()=>Response.json({success:false,message:"Validation failed.",errors:{guest_email:["Invalid email"]}},{status:422});
    await assert.rejects(makeOpalApi(origin,"en").ping(),e=>e instanceof OpalApiError&&e.status===422&&e.fields.guest_email[0]==="Invalid email");
    globalThis.fetch=async()=>Response.json({success:false},{status:429,headers:{"Retry-After":"12"}});
    await assert.rejects(makeOpalApi(origin,"en").ping(),e=>e.status===429&&e.retryAfter===12);
    globalThis.fetch=async()=>Response.json({success:false});
    await assert.rejects(makeOpalApi(origin,"en").ping(),e=>e.status===502);
  }finally{globalThis.fetch=old;}
});

test("invalid gateway settings fail closed for both public and agency callers",()=>{
 assert.deepEqual(poolsideConnection(origin,"mock"),{origin,gateway:"mock"});
 assert.deepEqual(poolsideConnection("https://api.hotel.example.org","paymob"),{origin:"https://api.hotel.example.org",gateway:"paymob"});
 assert.equal(poolsideConnection("https://api.hotel.example.org","mock").origin,"");
 assert.equal(poolsideConnection("https://api.hotel.example.org","typo").origin,"");
 assert.equal(poolsideConnection("https://YOUR-STAGING-HOST.example","paymob").origin,"");
 assert.equal(poolsideConnection("http://api.hotel.example.org","paymob").origin,"");
});

test("event routes, disabled announcement and allowlisted booking payload",async()=>{
 const old=globalThis.fetch;const calls=[];
 globalThis.fetch=async(url,options)=>{calls.push({url,options});return Response.json({success:true,data:null});};
 try{
  const api=makeOpalApi(origin,"ar");
  assert.equal(await api.eventAnnouncement(),null);
  await api.eventLanding("special/night");
  await api.eventAvailability("special/night","2026-12-25");
  await api.eventAvailability("special/night");
  await api.createEvent({product_type:"event",event_edition_id:10,visit_date:"2026-12-25",packages:[{package_id:11,quantity:2,unit_price:"1"}],guest_name:"Example",guest_email:"guest@example.com",guest_phone:"12345678",guests:100,total:"1"});
  await api.publicBooking("opaque/ref");
  assert.equal(calls[0].url,origin+"/api/v1/events/announcement");
  assert.equal(calls[1].url,origin+"/api/v1/events/editions/special%2Fnight");
  assert.equal(calls[2].url,origin+"/api/v1/events/editions/special%2Fnight/availability?visit_date=2026-12-25");
  assert.equal(calls[3].url,origin+"/api/v1/events/editions/special%2Fnight/availability");
  assert.equal(calls[4].url,origin+"/api/v1/bookings");
  assert.deepEqual(JSON.parse(calls[4].options.body),{product_type:"event",event_edition_id:10,visit_date:"2026-12-25",packages:[{package_id:11,quantity:2}],guest_name:"Example",guest_email:"guest@example.com",guest_phone:"12345678"});
  assert.equal(calls[5].url,origin+"/api/v1/bookings/opaque%2Fref");
  assert.ok(calls.every(x=>x.options.cache==="no-store"&&x.options.headers["Accept-Language"]==="ar"));
 }finally{globalThis.fetch=old;}
});
test("event purchase gate respects landing, preview and availability permissions",()=>{
 const landing={availability_state:"booking_open",is_preview:false,public_sales_enabled:true,purchase_enabled:true};
 const availability={availability_state:"booking_open",sales_enabled:true};
 assert.equal(eventPurchaseEnabled(landing,availability),true);
 for(const patch of [{is_preview:true},{public_sales_enabled:false},{purchase_enabled:false},{availability_state:"cancelled"},{availability_state:"archived"}]){
  assert.equal(eventPurchaseEnabled({...landing,...patch},availability),false);
 }
 assert.equal(eventPurchaseEnabled(landing,{...availability,sales_enabled:false}),false);
 assert.equal(eventPurchaseEnabled(landing,{...availability,availability_state:"sold_out"}),false);
});
test("event domain errors preserve the backend message without a field envelope",async()=>{
 const old=globalThis.fetch;
 try{
  globalThis.fetch=async()=>Response.json({success:false,message:"Insufficient package capacity"},{status:422});
  await assert.rejects(makeOpalApi(origin,"en").eventAnnouncement(),e=>e instanceof OpalApiError&&e.status===422&&e.domainMessage==="Insufficient package capacity");
 }finally{globalThis.fetch=old;}
});

test("preview tokens are scoped to preview requests and never sent to public endpoints",async()=>{
 const old=globalThis.fetch;const calls=[];
 globalThis.fetch=async(url,options)=>{calls.push({url,options});return Response.json({success:true,data:{}});};
 try{
  const api=makeOpalApi(origin,"en");
  await api.eventLandingPreview("synthetic-token");
  await api.eventAnnouncementPreview("card","synthetic-token");
  await api.eventAnnouncementPreview("banner","synthetic-token");
  await api.eventAnnouncement();
  assert.deepEqual(calls.map(x=>x.url),["/events/preview/landing","/events/preview/card","/events/preview/banner","/events/announcement"].map(x=>origin+"/api/v1"+x));
  assert.ok(calls.slice(0,3).every(x=>x.options.headers["X-Event-Preview-Token"]==="synthetic-token"&&x.options.cache==="no-store"));
  assert.equal(calls[3].options.headers["X-Event-Preview-Token"],undefined);
 }finally{globalThis.fetch=old;}
});
