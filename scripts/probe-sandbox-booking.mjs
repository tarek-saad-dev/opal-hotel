#!/usr/bin/env node
// Operator-only HTTP contract probe. No production host, no real Paymob,
// no redirect following, no retry. Run only against a verified isolated
// Laravel instance with synthetic DB, inventory, queue and notification sinks.
import {readFile} from "node:fs/promises";
import assert from "node:assert/strict";

const args=process.argv.slice(2);
const write=args[0]==="--create-mock";
let ref;
try {
  assert.ok(((args.length===1&&args[0]==="--read-only")||(args.length===2&&write))&&(!write||process.env.OPAL_SANDBOX_ISOLATION_CONFIRMED==="true"),
    "Use --read-only OR --create-mock <fixture.json>; writes require explicit sandbox isolation confirmation.");
  const origin=new URL(process.env.OPAL_SANDBOX_ORIGIN??"");
  assert.ok(origin.protocol==="http:"&&origin.hostname==="127.0.0.1"&&origin.port&&Number(origin.port)>=1024&&
    !["3418","3419"].includes(origin.port)&&!origin.username&&!origin.password&&origin.pathname==="/"&&!origin.search&&!origin.hash,
    "Only an explicit private loopback sandbox origin is accepted, not the live API or frontend port.");
  const root=origin.origin;
  const object=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
  function pin(record) {
    if(!object(record))return null;
    const fields=[record.gateway,record.payment_gateway,object(record.payment)?record.payment.gateway:undefined].filter(x=>x!==null&&x!==undefined);
    return fields.length&&fields.every(x=>x===fields[0]&&(x==="mock"||x==="paymob"))?fields[0]:null;
  }
  const positiveTotal=value=>typeof value==="string"&&/^\d+(?:\.\d+)?$/.test(value)&&/[1-9]/.test(value);
  async function call(path,method="GET",body) {
    const res=await fetch(root+"/api/v1"+path,{method,redirect:"error",cache:"no-store",signal:AbortSignal.timeout(15000),
      headers:{Accept:"application/json",...(body===undefined?{}:{"Content-Type":"application/json"})},body:body===undefined?undefined:JSON.stringify(body)});
    const json=await res.json().catch(()=>null);
    console.log(method,path.replace(/\/bookings\/[^/]+/,"/bookings/[private-reference]"),"HTTP",res.status);
    return {res,json};
  }
  const ping=await call("/ping");
  assert.ok(ping.res.ok,"Sandbox ping failed.");
  const catalog=await call("/accommodations");
  assert.ok(catalog.res.ok&&catalog.json?.success===true&&Array.isArray(catalog.json.data),"Sandbox accommodation contract failed.");
  console.log("CATALOG_TYPES:",catalog.json.data.length);
  if(!write) {
    console.log("SANDBOX_READ_ONLY_PASS");
    console.log("No write or isolation claim: verify sandbox storage/queue/notifications separately.");
  } else {
    const fixture=JSON.parse(await readFile(args[1],"utf8"));
    assert.ok(object(fixture)&&fixture.product_type==="bubble_stay"&&fixture.guest_name==="OPAL TEST ONLY"&&fixture.guest_email==="opal-test@example.invalid"&&fixture.guest_phone==="+200000000000"&&fixture.gateway===undefined&&
      Number.isSafeInteger(fixture.guests)&&fixture.guests>0&&Array.isArray(fixture.bubbles)&&fixture.bubbles.length>0&&
      /^\d{4}-\d{2}-\d{2}$/.test(fixture.check_in)&&/^\d{4}-\d{2}-\d{2}$/.test(fixture.check_out)&&fixture.check_out>fixture.check_in,
      "Use a synthetic Rooms fixture with dates and sandbox inventory IDs; no real guest details or caller gateway.");
    assert.ok(Object.keys(fixture).every(k=>["product_type","guests","guest_name","guest_email","guest_phone","check_in","check_out","random_assignment","bubbles"].includes(k)),"Unexpected fixture field.");
    assert.ok(fixture.bubbles.every(b=>object(b)&&Object.keys(b).every(k=>["accommodation_type_id","bubble_id","guests"].includes(k))&&Number.isSafeInteger(b.accommodation_type_id)&&Number.isSafeInteger(b.bubble_id)&&Number.isSafeInteger(b.guests)&&b.guests>0)&&
      fixture.bubbles.reduce((sum,b)=>sum+b.guests,0)===fixture.guests&&fixture.random_assignment===false,
      "Use explicit sandbox room allocation IDs and matching guest counts.");
    // Once POST has been sent, any error is uncertain. Never retry automatically.
    console.log("CREATE_ATTEMPT: one synthetic Mock booking; no retry.");
    const created=await call("/bookings","POST",{...fixture,gateway:"mock"});
    const data=created.json?.data;
    if(typeof data?.booking_reference==="string"&&/^[A-Za-z0-9._~-]{1,256}$/.test(data.booking_reference)&&![".",".."].includes(data.booking_reference))ref=data.booking_reference;
    assert.ok(created.res.ok&&created.json?.success===true&&ref&&data.product_type==="bubble_stay","Create did not return a verifiable reservation. Inspect sandbox before retrying.");
    assert.equal(pin(data),"mock","Create response missing or conflicting pinned Mock provider.");
    assert.equal(data.status,"pending_payment","Expected a payable test reservation.");
    assert.ok(positiveTotal(data.total),"Expected a positive decimal-string booking total.");
    const path="/bookings/"+encodeURIComponent(ref);
    const lookup=await call(path);
    assert.ok(lookup.res.ok&&lookup.json?.success===true&&lookup.json.data?.booking_reference===ref,"Booking lookup mismatch.");
    assert.equal(pin(lookup.json.data),"mock","Lookup missing or conflicting pinned Mock provider.");
    assert.equal(lookup.json.data.status,"pending_payment","Unexpected lookup state.");
    assert.equal(lookup.json.data.total,data.total,"Booking total changed or was omitted during lookup.");
    assert.ok(positiveTotal(lookup.json.data.total),"Expected positive booking total in lookup.");
    const payment=await call(path+"/pay","POST",{gateway:"mock"});
    assert.ok(payment.res.ok&&payment.json?.success===true&&typeof payment.json.data?.payment_url==="string","Mock payment initiation failed.");
    const checkout=new URL(payment.json.data.payment_url);
    assert.ok(checkout.origin===root&&!checkout.username&&!checkout.password,"Mock checkout must stay in the isolated sandbox.");
    console.log("SANDBOX_CREATE_LOOKUP_PAY_INIT_PASS");
    console.log("PRIVATE_SANDBOX_REFERENCE:",ref);
    console.log("Complete Mock checkout manually inside the sandbox; do not paste the reference or checkout token into public logs.");
    console.log("Payment confirmation and isolation are not yet verified.");
  }
} catch(e) {
  console.error("SANDBOX_CONTRACT_BLOCKED:",e instanceof Error&&e.name==="AssertionError"?e.message:"Request or fixture failed; inspect sandbox locally.");
  if(ref)console.error("PRIVATE_SANDBOX_REFERENCE:",ref);
  console.error("Do not retry creation automatically. No real Paymob call was attempted by this probe.");
  process.exitCode=1;
}
