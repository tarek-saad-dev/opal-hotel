import assert from "node:assert/strict";
import {createServer} from "node:http";
import {spawn} from "node:child_process";
import {once} from "node:events";
import {mkdtemp,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";

const tmp=await mkdtemp(join(tmpdir(),"opal-sandbox-probe-"));
const fixturePath=join(tmp,"rooms.json");
const fixture={product_type:"bubble_stay",guest_name:"OPAL TEST ONLY",guest_email:"opal-test@example.invalid",guest_phone:"+200000000000",guests:1,check_in:"2027-01-10",check_out:"2027-01-11",random_assignment:false,bubbles:[{accommodation_type_id:1,bubble_id:2,guests:1}]};
const calls=[];
let scenario="normal",origin;
const ref="fixture-only-reference";
const server=createServer(async(req,res)=>{
 const chunks=[];for await(const chunk of req)chunks.push(chunk);
 const body=chunks.length?JSON.parse(Buffer.concat(chunks).toString()):null;
 const path=req.url,method=req.method;
 calls.push({path,method,body});
 const ok=data=>{res.writeHead(200,{"Content-Type":"application/json"});res.end(JSON.stringify({success:true,data}));};
 if(path==="/api/v1/ping"){if(scenario==="redirect"){res.writeHead(302,{Location:origin+"/must-not-follow"});return res.end();}return ok({});}
 if(path==="/api/v1/accommodations")return ok([]);
 if(path==="/api/v1/bookings"&&method==="POST"){
  const gateway=scenario==="missing-create"?{}:scenario==="conflicting-create"?{gateway:"mock",payment_gateway:"paymob"}:{gateway:"mock"};
  return ok({booking_reference:ref,product_type:"bubble_stay",status:"pending_payment",total:scenario==="zero-total"?"0.00":"100.00",...gateway});
 }
 if(path==="/api/v1/bookings/"+ref&&method==="GET"){
  const gateway=scenario==="missing-lookup"?{}:{payment:{gateway:"mock"}};
  return ok({booking_reference:ref,status:"pending_payment",total:scenario==="changed-total"?"200.00":"100.00",...gateway});
 }
 if(path==="/api/v1/bookings/"+ref+"/pay"&&method==="POST")
  return ok({payment_url:scenario==="foreign-checkout"?"https://untrusted.invalid/checkout":origin+"/mock-pay?txn=fixture"});
 res.writeHead(404);res.end();
});
const script=fileURLToPath(new URL("./probe-sandbox-booking.mjs",import.meta.url));
async function run(args,env={}){
 const child=spawn(process.execPath,[script,...args],{env:{...process.env,OPAL_SANDBOX_ORIGIN:origin,OPAL_SANDBOX_ISOLATION_CONFIRMED:"false",...env},stdio:["ignore","pipe","pipe"]});
 let output="";child.stdout.on("data",d=>output+=d);child.stderr.on("data",d=>output+=d);
 const [code]=await once(child,"close");return {code,output};
}
function count(method,path){return calls.filter(c=>c.method===method&&c.path===path).length;}
try{
 await writeFile(fixturePath,JSON.stringify(fixture),{mode:0o600});
 server.listen(0,"127.0.0.1");await once(server,"listening");origin="http://127.0.0.1:"+server.address().port;
 let r=await run(["--read-only"]);assert.equal(r.code,0,r.output);assert.match(r.output,/SANDBOX_READ_ONLY_PASS/);assert.equal(calls.length,2);assert.ok(calls.every(c=>c.method==="GET"));
 calls.length=0;
 r=await run(["--create-mock",fixturePath]);assert.equal(r.code,1,r.output);assert.equal(calls.length,0);
 for(const blocked of ["https://api.opalpoolside.com","http://127.0.0.1:3418","http://127.0.0.1:3419"]){
  r=await run(["--read-only"],{OPAL_SANDBOX_ORIGIN:blocked});assert.equal(r.code,1,r.output);assert.equal(calls.length,0);
 }
 scenario="redirect";r=await run(["--read-only"]);assert.equal(r.code,1,r.output);assert.equal(calls.length,1);assert.equal(calls[0].path,"/api/v1/ping");
 const writeEnv={OPAL_SANDBOX_ISOLATION_CONFIRMED:"true"};
 for(const bad of ["missing-create","conflicting-create","zero-total","missing-lookup","changed-total","foreign-checkout"]){
  scenario=bad;calls.length=0;
  r=await run(["--create-mock",fixturePath],writeEnv);assert.equal(r.code,1,bad+": "+r.output);
  assert.equal(count("POST","/api/v1/bookings"),1,"No automatic retry: "+bad);
  assert.equal(count("POST","/api/v1/bookings/"+ref+"/pay"),bad==="foreign-checkout"?1:0,"Payment guard: "+bad);
 }
 scenario="normal";calls.length=0;
 r=await run(["--create-mock",fixturePath],writeEnv);assert.equal(r.code,0,r.output);assert.match(r.output,/SANDBOX_CREATE_LOOKUP_PAY_INIT_PASS/);
 assert.equal(count("POST","/api/v1/bookings"),1);assert.equal(count("GET","/api/v1/bookings/"+ref),1);assert.equal(count("POST","/api/v1/bookings/"+ref+"/pay"),1);
 assert.ok(calls.filter(c=>c.method==="POST").every(c=>c.body.gateway==="mock"));
 console.log("SANDBOX_PROBE_SELFTEST_PASS: read-only, isolation opt-in, blocked production origins, redirect refusal, malformed pins, nonpositive/changed totals, no retries, trusted Mock checkout. Loopback fixture only.");
}finally{
 if(server.listening)await new Promise(resolve=>server.close(resolve));
 await rm(tmp,{recursive:true,force:true});
}
