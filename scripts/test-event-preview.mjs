import assert from "node:assert/strict";
import {createServer} from "node:http";
const base=process.env.OPAL_TEST_FRONTEND||"http://127.0.0.1:3001";
const origin=process.env.OPAL_API_BASE_URL||"http://127.0.0.1:8000";
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
const token="fixture-preview-only",seen=[];
const announcement={type:"card",title_en:"Draft fixture announcement",title_ar:"إعلان اختبار",description_en:null,description_ar:null,image_url:null,event_edition_id:7,edition_slug:"fixture",landing_path:"/events/fixture",is_preview:true,preview_scope:"card"};
const landing={availability_state:"booking_open",slug:"fixture",event_edition_id:7,name_en:"Draft fixture landing",name_ar:"معاينة اختبار",description_en:null,description_ar:null,cover_url:null,gallery:[],event_starts_at:null,event_ends_at:null,admission_opens_at:null,admission_closes_at:null,sales_opens_at:null,sales_closes_at:null,currency:"EGP",packages:[],remaining_guest_capacity:null,unlimited:true,schedule_meta:{is_single_day:false,is_multi_day:true},date_availability:[],public_sales_enabled:false,purchase_enabled:false,is_preview:true,preview_scope:"landing"};
const server=createServer((req,res)=>{
 const scope=req.url.split("/").pop();seen.push({path:req.url,token:req.headers["x-event-preview-token"]});
 res.setHeader("Content-Type","application/json");res.setHeader("Cache-Control","private, no-store");
 if(req.headers["x-event-preview-token"]!==token){res.statusCode=403;res.end(JSON.stringify({success:false}));return;}
 res.end(JSON.stringify({success:true,data:scope==="landing"?landing:{...announcement,type:scope,preview_scope:scope}}));
});
await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(Number(new URL(origin).port),"127.0.0.1",resolve);});
try{
 for(const path of ["/en/events/preview/landing","/ar/events/preview/card","/events/preview/banner"]){
  const response=await fetch(base+path+"?preview_token="+token);
  assert.equal(response.status,200);
  assert.match(response.headers.get("cache-control")??"",/no-store/i);
  assert.match(response.headers.get("x-robots-tag")??"",/noindex/i);
  assert.equal(response.headers.get("referrer-policy"),"no-referrer");
  const html=await response.text();
  assert.match(html,/PRIVATE PREVIEW|معاينة خاصة/);
  assert.doesNotMatch(html,/<input[^>]+name="guest_name"/);
  if(path.includes("/preview/banner")){assert.match(html,/data-event-announcement="banner"/);assert.doesNotMatch(html,/<a[^>]+href="[^"]*#event-packages"/); }
 }
 assert.deepEqual(seen.map(x=>x.path),["/api/v1/events/preview/landing","/api/v1/events/preview/card","/api/v1/events/preview/banner"]);
 assert.ok(seen.every(x=>x.token===token));
 const missing=await fetch(base+"/en/events/preview/card");assert.match(await missing.text(),/A valid preview link is required/);
 assert.equal(seen.length,3);
 const expired=await fetch(base+"/en/events/preview/card?preview_token=expired-fixture");assert.match(await expired.text(),/invalid or expired/);
 console.log("Private event previews passed isolated server-side checks.");
}finally{await new Promise(resolve=>server.close(resolve));}
