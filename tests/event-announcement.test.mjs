import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
const source=readFileSync(new URL("../src/lib/event-announcement.ts",import.meta.url),"utf8");
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {announcementView,announcementDetails}=await import("data:text/javascript;base64,"+Buffer.from(js).toString("base64"));
const origin="https://api.opalpoolside.com";
const sample={type:"card",title_en:"Event",title_ar:"فعالية",description_en:null,description_ar:"وصف",image_url:origin+"/media/assets/1",edition_slug:"special",landing_path:"/events/special",event_edition_id:1};
test("null and malformed announcements are hidden",()=>{
 assert.equal(announcementView(null,"en",origin),null);
 for(const patch of [{type:"unknown"},{title_en:""},{landing_path:"https://evil.example/events/special"},{landing_path:"//evil.example/events/special"},{landing_path:"/events/other"},{landing_path:"/events/%2e%2e",edition_slug:".."}])assert.equal(announcementView({...sample,...patch},"en",origin),null);
});
test("announcement uses localized text and a same-site destination",()=>{
 const result=announcementView(sample,"ar",origin);
 assert.equal(result.title,"فعالية");
 assert.equal(result.href,"/ar/events/special");
 assert.equal(result.image,sample.image_url);
 assert.equal(announcementView({...sample,type:"banner",landing_path:"/en/events/special"},"ar",origin).type,"banner");
});
test("unsafe image origins are ignored without hiding valid event",()=>{
 for(const image_url of ["https://evil.example/image","javascript:alert(1)","https://user:pass@api.opalpoolside.com/media/assets/1"])assert.equal(announcementView({...sample,image_url},"en",origin).image,null);
});

test("announcement details cannot authorize booking without matching public edition and all sales gates",()=>{
 const view=announcementView(sample,"en",origin);
 const data={slug:"special",event_edition_id:1,is_preview:false,availability_state:"booking_open",public_sales_enabled:true,purchase_enabled:true,schedule_meta:{visit_date_required:false,is_multi_day:false},packages:[{is_active:true,is_purchasable:true}],event_starts_at:"2026-12-20T17:00:00Z"};
 assert.equal(announcementDetails(view,data,"en",true).canBook,true);
 const banner=announcementView({...sample,type:"banner"},"en",origin);
 assert.equal(announcementDetails(banner,{...data,event_ends_at:"2026-12-20T20:00:00Z"},"en",true).canBook,true);
 assert.ok(announcementDetails(banner,{...data,event_ends_at:"2026-12-20T20:00:00Z"},"en",true).end);
 assert.equal(announcementDetails(banner,data,"en",false).canBook,false);
 assert.equal(announcementDetails(view,data,"en",false).canBook,false);
 for(const patch of [{public_sales_enabled:false},{purchase_enabled:false},{packages:[]},{schedule_meta:{visit_date_required:true,is_multi_day:false}}])assert.equal(announcementDetails(view,{...data,...patch},"en",true).canBook,false);
 for(const patch of [{slug:"other"},{event_edition_id:2},{is_preview:true}])assert.equal(announcementDetails(view,{...data,...patch},"en",true),null);
});

test("status-only, malformed and preview detail responses do not add purchase actions",()=>{
 const view=announcementView(sample,"en",origin);
 for(const data of [null,42,{slug:"special",event_edition_id:1,availability_state:"cancelled"},{slug:"special",event_edition_id:1,is_preview:false,packages:[],availability_state:"cancelled"}])assert.equal(announcementDetails(view,data,"en",true),null);
});
