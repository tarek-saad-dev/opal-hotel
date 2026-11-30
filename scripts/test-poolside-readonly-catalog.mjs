import assert from "node:assert/strict";
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
const artifacts="artifacts/poolside-feature";await mkdir(artifacts,{recursive:true});
const base="http://127.0.0.1:3002",api="http://127.0.0.1:8000";
const room={id:15,slug_en:"single-room",slug_ar:"غرفة-الحديقة",name_en:"Single Room",name_ar:"غرفة فردية",description_en:"Test room",description_ar:"غرفة اختبار",max_guests:2,price_per_night:"850.00",currency:"EGP",is_active:true,bubbles_count:2,bubbles:[{id:81,code:"ROOM-01",status:"active",accommodation_type_id:15},{id:82,code:"ROOM-02",status:"active",accommodation_type_id:15}]};
const browser=await chromium.launch({headless:true});
try{
 for(const locale of ["en","ar"]){
  const ar=locale==="ar",context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage();
  let empty=false,fail=false;
  let releaseInitial;
  const initialGate=new Promise(resolve=>{releaseInitial=resolve;});
  const requests=[];
  await page.route(api+"/api/v1/**",async route=>{
   const method=route.request().method();
   const path=new URL(route.request().url()).pathname;
   requests.push({method,path,empty});
   if(method!=="GET"){await route.fulfill({status:405,json:{success:false}});return;}
   await initialGate;
   if(fail){await route.fulfill({status:503,headers:{"access-control-allow-origin":"*"},json:{success:false}});return;}
   let data;
   if(path==="/api/v1/day-use")data=[];
   else if(path==="/api/v1/accommodations")data=empty?[]:[room];
   else if(path==="/api/v1/accommodations/"+room.slug_en&&!empty)data=room;
   else if(path==="/api/v1/accommodations/"+room.slug_en+"/availability")data={availability:true,available_bubbles:1,price_per_night:"850.00",total_estimate:"850.00",currency:"EGP",bubbles:[room.bubbles[0]]};
   else {await route.fulfill({status:404,headers:{"access-control-allow-origin":"*"},json:{success:false}});return;}
   await route.fulfill({status:200,headers:{"access-control-allow-origin":"*"},json:{success:true,data}});
  });
  await page.goto(base+"/"+locale);
  const section=page.locator("#rooms");
  await section.locator('[data-catalog-state="loading"]').waitFor();
  releaseInitial();
  assert.equal(await page.locator(".premium-booking-form").count(),0);
  assert.equal(await page.locator(".premium-header-cta").getAttribute("href"),"#rooms");
  assert.equal(await page.locator(".opal-stay-dock").getAttribute("href"),"#rooms");
  await section.getByRole("link",{name:ar?room.name_ar:room.name_en,exact:true}).waitFor();
  await page.locator(".premium-hamburger").click();
  const menu=page.locator("#premium-mobile-menu");
  await menu.waitFor();
  assert.equal(await menu.locator(".premium-menu-booking").getAttribute("href"),"#rooms");
  await menu.locator(".premium-menu-booking").click();
  await page.waitForURL(base+"/"+locale+"#rooms");
  await menu.waitFor({state:"detached"});
  assert.equal(await section.locator("a[data-room-kind]").count(),3);
  assert.match(await section.innerText(),/850\.00/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await section.screenshot({path:artifacts+"/catalog-populated-"+locale+".png",animations:"disabled"});
  assert.doesNotMatch(await section.innerText(),/40 rooms|40 غرفة/);
  assert.equal(await section.getByRole("link",{name:ar?"احجز الآن":"Book now"}).count(),0);
  await page.setViewportSize({width:1440,height:1000});
  const boxes=await section.locator("a[data-room-kind]").evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().top));
  assert.ok(boxes.every(y=>Math.abs(y-boxes[0])<2),"Three room types share one desktop row");
  await page.setViewportSize({width:390,height:844});
  await Promise.all([page.waitForURL(base+"/"+locale+"/rooms-map?type=single"),section.getByRole("link",{name:ar?room.name_ar:room.name_en,exact:true}).click()]);
  await page.locator('[data-room-number="1"]').waitFor();
  assert.equal(await page.locator("[data-room-number]").count(),20);
  assert.equal(await page.locator('[data-room-number]:enabled').count(),2);
  assert.equal(await page.locator('[data-room-number="1"]').getAttribute("data-room-status"),"unknown");
  await page.locator('[data-room-number="1"]').click();
  await page.getByRole("heading",{name:ar?"غرفة 01":"Room 01",exact:true}).waitFor();
  const dates=page.locator('input[type="date"]');
  const min=await dates.first().getAttribute("min");
  assert.ok(min);
  const next=new Date(min+"T12:00:00Z");next.setUTCDate(next.getUTCDate()+1);
  await dates.first().fill(min);await dates.nth(1).fill(next.toISOString().slice(0,10));
  await page.getByRole("button",{name:ar?"تحقق من التوافر":"Check availability",exact:true}).click();
  await page.locator('[data-room-number="1"][data-room-status="available"]').waitFor();
  await page.locator('[data-room-number="2"][data-room-status="unavailable"]').waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.screenshot({path:artifacts+"/room-map-"+locale+".png",fullPage:true,animations:"disabled"});
  const detailUrl=base+"/"+locale+"/experiences/overnight/"+room.slug_en;
  await page.goto(detailUrl);
  await page.getByRole("heading",{level:1,name:ar?room.name_ar:room.name_en,exact:true}).waitFor();
  assert.equal(await page.getByRole("link",{name:ar?"احجز التجربة":"Book this experience"}).count(),0);
  await page.goto(base+"/"+locale+"/booking");
  await page.getByRole("heading",{name:ar?"الحجز الإلكتروني غير متاح حاليًا":"Online booking is temporarily unavailable"}).waitFor();
  empty=true;
  // Wait for the new empty response, not the Day Use empty message that was already present.
  await Promise.all([
   page.waitForResponse(r=>r.url()===api+"/api/v1/accommodations"&&r.status()===200),
   page.goto(base+"/"+locale)
  ]);
  await section.locator('[data-catalog-state="empty"]').waitFor();
  assert.equal(await section.getByRole("heading",{level:3}).count(),1);
  const discover=section.getByRole("link",{name:ar?/اكتشف الفندق|استكشف معرض الصور/:/Discover the hotel|Explore the gallery/});
  assert.equal(await discover.count(),1);
  const target=await discover.getAttribute("href");
  assert.ok(target?.startsWith("#"));
  assert.equal(await page.locator(target).count(),1);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await section.screenshot({path:artifacts+"/catalog-empty-"+locale+"-mobile.png",animations:"disabled"});
  await page.setViewportSize({width:1440,height:1000});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await section.screenshot({path:artifacts+"/catalog-empty-"+locale+"-desktop.png",animations:"disabled"});
  assert.equal(await section.getByRole("link",{name:ar?room.name_ar:room.name_en,exact:true}).count(),0);
  assert.doesNotMatch(await section.innerText(),/40 rooms|40 غرفة|2 rooms in the current catalog/);
  for(const path of ["/api/v1/day-use","/api/v1/accommodations"]){
   assert.ok(requests.some(r=>r.path===path&&!r.empty),"Initial catalog request: "+path);
   assert.ok(requests.some(r=>r.path===path&&r.empty),"Refreshed empty catalog request: "+path);
  }
  assert.ok(requests.some(r=>r.path==="/api/v1/accommodations/"+room.slug_en));
  fail=true;
  await page.reload();
  await section.locator('[data-catalog-state="error"]').waitFor();
  await section.getByRole("alert").waitFor();
  fail=false;
  await section.getByRole("button",{name:ar?"إعادة المحاولة":"Retry",exact:true}).click();
  await section.locator('[data-catalog-state="empty"]').waitFor();
  assert.ok(requests.every(r=>r.method==="GET"),"No write requests in read-only mode");
  await context.close();
 }
 console.log("READONLY CATALOG EN/AR PASS");
}finally{await browser.close();}
