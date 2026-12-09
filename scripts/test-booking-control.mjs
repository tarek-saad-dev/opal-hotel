import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {createServer} from "node:http";
import {mkdtemp,rm,readFile,writeFile,stat} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {once} from "node:events";

const base="http://127.0.0.1:3004",root=await mkdtemp(join(tmpdir(),"opal-booking-control-"));
const password="fixture-booking-password-only",channels=["day_use","bubble_stay","event","agency"];
const closed=Object.fromEntries(channels.map(k=>[k,false]));
const calls=[];const provenance=process.argv.includes("--provenance");const switching=provenance||process.argv.includes("--switching");let pinned="mock",agencyPinned="mock";
// Failure injection stays in this loopback fixture, never in the production API.
let createShape="gateway",lookupShape="gateway",agencyCreateShape="gateway",agencyLookupShape="gateway",paymentShape="normal";
function gatewayFields(gateway,shape){
 switch(shape){
  case "missing":return {};
  case "conflicting":return {gateway,payment_gateway:gateway==="mock"?"paymob":"mock"};
  case "wrong":return {gateway:gateway==="mock"?"paymob":"mock"};
  case "invalid":return {gateway:"cash"};
  case "payment_gateway":return {payment_gateway:gateway};
  case "nested":return {payment:{gateway}};
  default:return {gateway};
 }
}
if(provenance){createShape="missing";lookupShape="missing";agencyCreateShape="missing";agencyLookupShape="missing";}
let upstream,child;
const server=createServer(async(req,res)=>{
 const url=new URL(req.url,"http://127.0.0.1"),chunks=[];
 for await(const chunk of req)chunks.push(chunk);
 const body=chunks.length?JSON.parse(Buffer.concat(chunks).toString()):null;
 calls.push({path:url.pathname,body,method:req.method});
 const send=(status,data)=>{res.writeHead(status,{"Content-Type":"application/json"});res.end(JSON.stringify(data));};
 const ok=data=>send(200,{success:true,data});
 if(url.pathname==="/api/v1/bookings"&&req.method==="POST"){if(switching)pinned=body.gateway;return ok({booking_reference:"fixture-reference",product_type:body.product_type,...(switching?gatewayFields(pinned,createShape):{})});}
 if(url.pathname==="/api/v1/bookings/unknown-reference"&&req.method==="GET")return ok({booking_reference:"unknown-reference",status:"confirmed",booking_code:"OPL-TEST-PRIVATE",credential:{qr_payload_url:"private"},tickets:[{ticket_code:"private"}]});
 if(url.pathname==="/api/v1/bookings/fixture-reference"&&req.method==="GET")return ok({booking_reference:"fixture-reference",...gatewayFields(pinned,lookupShape)});
 if(url.pathname==="/api/v1/bookings/fixture-reference/pay"&&req.method==="POST"){
  assert.equal(body.gateway,switching?pinned:"mock");return ok({payment_url:paymentShape==="foreign"?"https://untrusted.invalid/mock-payment":body.gateway==="mock"?upstream+"/mock-payment":"https://pay.example.invalid/checkout"});
 }
 if(url.pathname==="/api/v1/agency/login")return ok({agency:{id:1,name:"Fixture agency"},actor:{id:1,type:"agency",name:"Fixture actor"},capabilities:{},token:"isolated-test-token"});
 if(url.pathname==="/api/v1/agency/bookings"&&req.method==="POST"){
  assert.equal(req.headers.authorization,"Bearer isolated-test-token");if(switching)agencyPinned=body.gateway;return ok({booking_reference:"agency-fixture",...(switching?gatewayFields(agencyPinned,agencyCreateShape):{})});
 }
 if(url.pathname==="/api/v1/agency/bookings/agency-fixture"&&req.method==="GET")return ok({booking_reference:"agency-fixture",...gatewayFields(agencyPinned,agencyLookupShape)});
 if(url.pathname==="/api/v1/agency/bookings/agency-fixture/pay"&&req.method==="POST"){assert.equal(body.gateway,agencyPinned);return ok({payment_url:body.gateway==="mock"?upstream+"/mock-payment":"https://pay.example.invalid/checkout"});}
 if(url.pathname==="/api/v1/agency/bookings"&&req.method==="GET")return ok([]);
 return send(404,{success:false});
});
const request=(path,method="GET",body,headers={})=>fetch(base+path,{method,headers:{Origin:base,"Content-Type":"application/json",...headers},body:body===undefined?undefined:JSON.stringify(body)});
const cookie=response=>response.headers.get("set-cookie").split(";")[0];
const control="/api/admin/cms/booking-control",create="/api/booking/create",pay="/api/booking/pay/fixture-reference";
const publicBody=product_type=>({product_type,guest_name:"Fixture Guest",guest_email:"guest@example.invalid",guest_phone:"+201000000000",...(product_type==="day_use"?{guests:1,visit_date:"2026-12-24",day_use_product_id:1}:product_type==="bubble_stay"?{guests:1,check_in:"2026-12-24",check_out:"2026-12-25",random_assignment:true,bubbles:[{accommodation_type_id:1,bubble_id:null,guests:1}]}:{event_edition_id:1,packages:[{package_id:1,quantity:1}]})});
try{
 server.listen(0,"127.0.0.1");await once(server,"listening");
 upstream="http://127.0.0.1:"+server.address().port;
 child=spawn(process.execPath,["node_modules/next/dist/bin/next","start","-H","127.0.0.1","-p","3004"],{env:{...process.env,OPAL_CMS_DATA_DIR:root,OPAL_CMS_ADMIN_PASSWORD:password,OPAL_CMS_SESSION_SECRET:"fixture-booking-secret-not-production-0123456789",OPAL_CMS_PUBLIC_ORIGIN:base,OPAL_AGENCY_PUBLIC_ORIGIN:base,OPAL_API_BASE_URL:upstream,OPAL_PAYMENT_GATEWAY:"mock",OPAL_CMS_BOOKING_CONTROL:"true",OPAL_CMS_GATEWAY_SWITCH:switching?"true":"false",OPAL_BOOKING_PROVENANCE:provenance?"true":"false",OPAL_BOOKING_MODE_CEILING:provenance?"mock":"",OPAL_BOOKING_ENABLED:"true",OPAL_AGENCY_ENABLED:"true",OPAL_BOOKING_MAINTENANCE:"false"},stdio:"inherit"});
 let ready=false;
 for(let i=0;i<60;i++){if(child.exitCode!==null)throw Error("Fixture server stopped");try{if((await request("/api/admin/cms/session")).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,500));}
 assert.ok(ready);
 assert.equal((await request(control)).status,401);
 const login=await request("/api/admin/cms/login","POST",{password});
 assert.equal(login.status,200);
 const headers={Cookie:cookie(login)};
 let snapshot=await (await request(control,"GET",undefined,headers)).json();
 assert.equal(snapshot.managed,true);assert.equal(snapshot.configured,false);assert.deepEqual(snapshot.effective,closed);
 async function save(next,gateway="mock"){
  const response=await request(control,"PUT",{expectedRevision:snapshot.control.revision,control:{...snapshot.control,channels:next,gateway}},headers);
  assert.equal(response.status,200);snapshot=await response.json();assert.equal(snapshot.configured,true);return snapshot;
 }
 async function checkPublic(expected){
  for(const type of channels.slice(0,3)){
   const before=calls.length,response=await request(create,"POST",publicBody(type));
   assert.equal(response.status,expected[type]?200:403,type+" state");
   if(!expected[type]){assert.equal((await response.json()).code,"BOOKING_CHANNEL_CLOSED");assert.equal(calls.length,before,"Closed channel reached backend");}
   else assert.equal(calls.length,before+1,"Open channel was not forwarded");
  }
 }
 if(provenance){
  const next={...closed,bubble_stay:true,agency:true};
  await save(next,"mock");assert.deepEqual(snapshot.effective,next);assert.equal(snapshot.modeCeiling,"mock");
  const mockHeaders={...headers,"X-Opal-Booking-Gateway":"mock"};
  const status="/api/booking/status/fixture-reference",agencyCreate="/api/agency/bookings",agencyPay="/api/agency/bookings/agency-fixture/pay";
  let before=calls.length;
  assert.equal((await request(create,"POST",publicBody("bubble_stay"),{"X-Opal-Booking-Gateway":"mock"})).status,403);assert.equal(calls.length,before);
  const first=await request(create,"POST",publicBody("bubble_stay"),mockHeaders);
  assert.equal(first.status,200);assert.equal((await first.json()).data.gateway,"mock");
  const persisted=join(root,"booking-provenance.json"),raw=await readFile(persisted,"utf8");
  assert.ok(!raw.includes("fixture-reference"));assert.equal((await stat(persisted)).mode&0o777,0o600);
  assert.equal(JSON.parse(raw)[0].gateway,"mock");assert.equal(JSON.parse(raw)[0].digest.length,64);
  assert.equal((await request(status)).status,403);
  const stored=await request(status,"GET",undefined,headers);assert.equal(stored.status,200);assert.equal((await stored.json()).data.gateway,"mock");
  const unknown=await request("/api/booking/status/unknown-reference","GET",undefined,headers);assert.equal(unknown.status,200);
  const unverified=(await unknown.json()).data;assert.equal(unverified.provenance_unverified,true);assert.equal(unverified.booking_code,"");assert.deepEqual(unverified.tickets,[]);assert.equal(unverified.credential,undefined);
  const payment=await request(pay,"POST",{gateway:"mock"},headers);assert.equal(payment.status,200);assert.equal((await payment.json()).data.gateway,"mock");
  assert.equal((await request(pay,"POST",{gateway:"mock"})).status,403);
  before=calls.filter(x=>x.path.endsWith("/pay")).length;
  assert.equal((await request("/api/booking/pay/unknown-reference","POST",{gateway:"mock"},headers)).status,409);
  lookupShape="conflicting";assert.equal((await request(pay,"POST",{gateway:"mock"},headers)).status,409);lookupShape="missing";
  assert.equal(calls.filter(x=>x.path.endsWith("/pay")).length,before);
  const agencyLogin=await request("/api/agency/login","POST",{email:"agency@example.invalid",password:"fixture"});assert.equal(agencyLogin.status,200);
  const agencyHeaders={Cookie:headers.Cookie+"; "+cookie(agencyLogin)};
  const agency=await request(agencyCreate,"POST",{...publicBody("day_use"),expected_gateway:"mock"},agencyHeaders);
  assert.equal(agency.status,200);assert.equal((await agency.json()).data.gateway,"mock");
  const agencyGet=await request("/api/agency/bookings/agency-fixture","GET",undefined,agencyHeaders);assert.equal(agencyGet.status,200);assert.equal((await agencyGet.json()).data.gateway,"mock");
  assert.equal((await request(agencyPay,"POST",{},agencyHeaders)).status,200);
  // Explicit server mode ceiling prevents the CMS from turning on real payments.
  await save(next,"paymob");assert.deepEqual(snapshot.effective,closed);assert.equal(snapshot.gatewayReady,false);
  before=calls.length;
  assert.equal((await request(create,"POST",publicBody("bubble_stay"),{...headers,"X-Opal-Booking-Gateway":"paymob"})).status,403);assert.equal(calls.length,before);
  await save(closed,"mock");assert.equal((await request(pay,"POST",{gateway:"paymob"},headers)).status,200);assert.equal(calls.at(-1).body.gateway,"mock");
  // Storage corruption is fail-closed before forwarding a create or a pay.
  await save(next,"mock");const saved=await readFile(persisted,"utf8");await writeFile(persisted,"invalid");
  before=calls.length;
  assert.equal((await request(create,"POST",publicBody("bubble_stay"),mockHeaders)).status,503);
  assert.equal((await request(pay,"POST",{gateway:"mock"},headers)).status,409);assert.equal(calls.length,before);
  await writeFile(persisted,saved);
  // Duplicate reference from upstream is uncertain; never issue a retry.
  before=calls.length;
  assert.equal((await request(create,"POST",publicBody("bubble_stay"),mockHeaders)).status,503);assert.equal(calls.length,before+1);
  await save(closed,"mock");
  console.log("ZALINA_PROVENANCE_FIXTURE_PASS: missing backend gateway, hashed durable public/agency pins, fixed server ceiling, owner-only mock, unknown/contradictory pins, admission suppression, closed sales recovery, corrupt storage refusal and no automatic retry.");
 }else if(switching){
  const next={...closed,bubble_stay:true,agency:true};
  await save(next,"mock");assert.deepEqual(snapshot.effective,next);assert.equal(snapshot.activeGateway,"mock");
  const mockHeaders={...headers,"X-Opal-Booking-Gateway":"mock"};
  let before=calls.length;
  assert.equal((await request(create,"POST",publicBody("bubble_stay"),{"X-Opal-Booking-Gateway":"mock"})).status,403);assert.equal(calls.length,before);
  assert.equal((await request(create,"POST",publicBody("day_use"),mockHeaders)).status,403);
  assert.equal((await request(create,"POST",publicBody("bubble_stay"),{...headers,"X-Opal-Booking-Gateway":"paymob"})).status,409);
  assert.equal((await request(create,"POST",publicBody("bubble_stay"),mockHeaders)).status,200);assert.equal(calls.at(-1).body.gateway,"mock");
  const agencyLogin=await request("/api/agency/login","POST",{email:"agency@example.invalid",password:"fixture"});assert.equal(agencyLogin.status,200);
  const agencyHeaders={Cookie:headers.Cookie+"; "+cookie(agencyLogin)};
  assert.equal((await request("/api/agency/bookings","POST",{...publicBody("day_use"),expected_gateway:"mock"},agencyHeaders)).status,200);assert.equal(agencyPinned,"mock");
  await save(next,"paymob");assert.equal(snapshot.activeGateway,"paymob");assert.deepEqual(snapshot.effective,next);
  assert.equal((await request(create,"POST",publicBody("bubble_stay"),mockHeaders)).status,409);
  const oldPayment=await request(pay,"POST",{gateway:"paymob"},headers);assert.equal(oldPayment.status,200);assert.equal((await oldPayment.json()).data.gateway,"mock");assert.equal(calls.at(-1).body.gateway,"mock");
  const agencyPay=await request("/api/agency/bookings/agency-fixture/pay","POST",{},agencyHeaders);assert.equal(agencyPay.status,200);assert.equal((await agencyPay.json()).data.gateway,"mock");
  assert.equal((await request(pay,"POST",{gateway:"paymob"})).status,403);
  assert.equal((await request(create,"POST",publicBody("bubble_stay"),{"X-Opal-Booking-Gateway":"paymob"})).status,200);assert.equal(calls.at(-1).body.gateway,"paymob");
  await save(next,"mock");
  const livePayment=await request(pay,"POST",{gateway:"mock"},headers);assert.equal(livePayment.status,200);assert.equal((await livePayment.json()).data.gateway,"paymob");
  // A real Laravel resource that omits or contradicts the pin is not
  // compatible with active switching. Do not fabricate a pin from CMS mode.
  for(const shape of ["missing","conflicting","wrong","invalid"]){
   createShape=shape;
   const count=calls.length;
   assert.equal((await request(create,"POST",publicBody("bubble_stay"),mockHeaders)).status,502,"Public create: "+shape);
   assert.equal(calls.length,count+1,"Ambiguous create must not auto-retry");
   agencyCreateShape=shape;
   const agencyCount=calls.length;
   assert.equal((await request("/api/agency/bookings","POST",{...publicBody("day_use"),expected_gateway:"mock"},agencyHeaders)).status,502,"Agency create: "+shape);
   assert.equal(calls.length,agencyCount+1,"Ambiguous agency create must not auto-retry");
  }
  createShape="gateway";agencyCreateShape="gateway";
  for(const shape of ["missing","conflicting","invalid"]){
   lookupShape=shape;agencyLookupShape=shape;
   const beforePay=calls.filter(c=>c.path.endsWith("/pay")).length;
   assert.equal((await request(pay,"POST",{gateway:"mock"},headers)).status,409,"Public lookup: "+shape);
   assert.equal((await request("/api/agency/bookings/agency-fixture/pay","POST",{},agencyHeaders)).status,409,"Agency lookup: "+shape);
   assert.equal(calls.filter(c=>c.path.endsWith("/pay")).length,beforePay,"Unknown pin must not initiate payment");
  }
  for(const shape of ["payment_gateway","nested","gateway"]){
   createShape=shape;lookupShape=shape;agencyCreateShape=shape;agencyLookupShape=shape;
   assert.equal((await request(create,"POST",publicBody("bubble_stay"),mockHeaders)).status,200,"Public create accepted alias: "+shape);
   assert.equal((await request(pay,"POST",{gateway:"paymob"},headers)).status,200,"Public pay accepted alias: "+shape);
   assert.equal((await request("/api/agency/bookings","POST",{...publicBody("day_use"),expected_gateway:"mock"},agencyHeaders)).status,200,"Agency create accepted alias: "+shape);
   assert.equal((await request("/api/agency/bookings/agency-fixture/pay","POST",{},agencyHeaders)).status,200,"Agency pay accepted alias: "+shape);
  }
  paymentShape="foreign";
  assert.equal((await request(pay,"POST",{gateway:"mock"},headers)).status,502,"Foreign Mock checkout origin rejected");
  paymentShape="normal";
  await save(closed,"mock");
  console.log("Contract rejection matrix passed: missing/conflicting/invalid pins, wrong create gateway, accepted aliases, no automatic create retries, no payment on ambiguous lookup, and foreign Mock checkout rejection.");
  console.log("CMS active gateway switching, stale-tab protection, mock admin access and backend-pinned public and agency payments passed.");
 }else{
 await checkPublic(closed);
 const agencyLogin=await request("/api/agency/login","POST",{email:"agency@example.invalid",password:"fixture"});
 assert.equal(agencyLogin.status,200);
 const agencyHeaders={Cookie:cookie(agencyLogin)};
 const agencyCreate=()=>request("/api/agency/bookings","POST",publicBody("day_use"),agencyHeaders);
 assert.equal((await agencyCreate()).status,403);
 for(const key of channels){
  const next={...closed,[key]:true};
  await save(next);assert.deepEqual(snapshot.effective,next);
  await checkPublic(next);
  const before=calls.length,agency=await agencyCreate();
  assert.equal(agency.status,next.agency?200:403);
  assert.equal(calls.length,before+(next.agency?1:0));
 }
 // Closing sales does not remove existing agency access or change the configured payment mode.
 await save(closed);
 assert.equal((await request("/api/agency/bookings","GET",undefined,agencyHeaders)).status,200);
 const before=calls.length;
 assert.equal((await request(pay,"POST",{gateway:"paymob"})).status,409);
 assert.equal(calls.length,before);
 assert.equal((await request(pay,"POST",{gateway:"mock"},{Origin:"https://untrusted.invalid"})).status,403);
 assert.equal(calls.length,before);
 assert.equal((await request(pay,"POST",{gateway:"mock"})).status,200);
 assert.equal(calls.length,before+1);
 // Requesting a different mode must close new sales without converting an old payment.
 const allOpen=Object.fromEntries(channels.map(k=>[k,true]));
 await save(allOpen,"paymob");assert.equal(snapshot.gatewayReady,false);assert.deepEqual(snapshot.effective,closed);
 await checkPublic(closed);assert.equal((await agencyCreate()).status,403);
 assert.equal((await request(pay,"POST",{gateway:"mock"})).status,200);
 await save(closed,"mock");
 const stale={expectedRevision:snapshot.control.revision-1,control:snapshot.control};
 assert.equal((await request(control,"PUT",stale,headers)).status,409);
 assert.equal((await request(control,"PUT",stale,{...headers,Origin:"https://untrusted.invalid"})).status,403);
 console.log("Booking control: authenticated managed defaults, four independent channel transitions, direct create rejection, existing payment, gateway mismatch and revision guards passed.");
 }
}finally{
 if(child&&child.exitCode===null){child.kill("SIGTERM");await once(child,"exit");}
 await new Promise(resolve=>server.close(resolve));
 await rm(root,{recursive:true,force:true});
}
