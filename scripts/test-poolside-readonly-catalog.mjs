import {chooseRoomMapDates} from "./room-map-browser-helpers.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
const artifacts="artifacts/poolside-feature";await mkdir(artifacts,{recursive:true});
const base="http://127.0.0.1:3002",api="http://127.0.0.1:8000";
const room={id:15,slug_en:"single-room",slug_ar:"غرفة-الحديقة",name_en:"Single Room",name_ar:"غرفة فردية",description_en:"Test room",description_ar:"غرفة اختبار",max_guests:2,price_per_night:"850.00",currency:"EGP",is_active:true,bubbles_count:2,bubbles:[{id:81,code:"R-01",status:"active",accommodation_type_id:15},{id:82,code:"R-02",status:"active",accommodation_type_id:15}]};
const otherRooms=[["double",3,9,16,4],["triple",10,20,17,6]].map(([kind,first,last,id,capacity])=>({
 ...room,id,slug_en:kind+"-room",name_en:kind==="double"?"Double Room":"Triple Room",name_ar:kind==="double"?"غرفة مزدوجة":"غرفة ثلاثية",max_guests:capacity,bubbles_count:last-first+1,bubbles:Array.from({length:last-first+1},(_,i)=>({id:100+first+i,code:"R-"+String(first+i).padStart(2,"0"),status:"active",accommodation_type_id:id}))
}));
const fullInventory=[room,...otherRooms];
const browser=await chromium.launch({headless:true});
try{
 for(const locale of ["en","ar"]){
  const ar=locale==="ar",context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage();
  let empty=false,partial=false,fail=false,failAvailability=false,availabilityGate;
  let releaseInitial;
  const initialGate=new Promise(resolve=>{releaseInitial=resolve;});
  const requests=[];
  await page.route(api+"/api/v1/**",async route=>{
   const method=route.request().method();
   const path=new URL(route.request().url()).pathname;
   requests.push({method,path,empty});
   if(method!=="GET"){await route.fulfill({status:405,json:{success:false}});return;}
   await initialGate;
   if(path.endsWith('/availability')&&availabilityGate)await availabilityGate;
   if(fail||(failAvailability&&path.endsWith("/availability"))){await route.fulfill({status:503,headers:{"access-control-allow-origin":"*"},json:{success:false}});return;}
   let data;
   if(path==="/api/v1/day-use")data=[];
   else if(path==="/api/v1/accommodations")data=empty?[]:partial?[room,{...room,id:25,slug_en:"garden-retreat",name_en:"Garden retreat",name_ar:"إقامة الحديقة",bubbles_count:1,bubbles:[{id:250,code:"G-01",status:"active",accommodation_type_id:25}]}]:fullInventory;
   else if(path==="/api/v1/accommodations/"+room.slug_en&&!empty)data=room;
   else if(path==="/api/v1/accommodations/"+room.slug_en+"/availability")data={availability:true,available_bubbles:1,price_per_night:"875.00",total_estimate:"1734.50",currency:"EGP",bubbles:[room.bubbles[0]]};
   else if(otherRooms.some(p=>path==="/api/v1/accommodations/"+p.slug_en+"/availability")){const p=otherRooms.find(p=>path==="/api/v1/accommodations/"+p.slug_en+"/availability");const available=p.bubbles.filter((_,i)=>i%3!==1);data={availability:true,available_bubbles:available.length,price_per_night:"850.00",total_estimate:"850.00",currency:"EGP",bubbles:available};}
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

  const t=(en,arabic)=>ar?arabic:en;
  const step=n=>page.locator('[data-guided-step="'+n+'"]');
  const next=page.getByRole("button",{name:t("Show available rooms","عرض الغرف المتاحة"),exact:true});
  const review=page.getByRole("button",{name:t("Continue to review","متابعة للمراجعة"),exact:true});
  const back=page.getByRole("button",{name:t("Back","رجوع"),exact:true});
  const quote=page.locator("[data-room-estimate]");
  await step(1).waitFor();
  assert.equal(await page.locator("[data-room-plan]").count(),0);
  assert.equal(await page.locator("aside").count(),0);
  await page.waitForFunction(()=>Boolean(document.querySelector('input[name="checkin"]')?.value));
  const initial=await page.locator('input[name="checkin"]').inputValue();
  const arrival=new Date(initial+"T12:00:00Z");arrival.setUTCDate(arrival.getUTCDate()+3);
  const departure=new Date(arrival);departure.setUTCDate(departure.getUTCDate()+2);
  await chooseRoomMapDates(page,locale,arrival.toISOString().slice(0,10),departure.toISOString().slice(0,10));
  const addGuest=page.getByRole("button",{name:t("Add guest","زيادة عدد الضيوف"),exact:true});
  const removeGuest=page.getByRole("button",{name:t("Remove guest","تقليل عدد الضيوف"),exact:true});
  assert.equal(await removeGuest.isDisabled(),true);
  await addGuest.click();
  assert.equal(await page.locator("[data-guest-count]").innerText(),"2");
  await removeGuest.click();
  assert.equal(await page.locator("[data-guest-count]").innerText(),"1");
  await page.screenshot({path:artifacts+"/guided-stay-"+locale+"-mobile.png",animations:"disabled"});
  let releaseAvailability;
  availabilityGate=new Promise(resolve=>{releaseAvailability=resolve;});
  await next.click();
  await step(2).waitFor();
  await page.locator('[data-room-plan][aria-busy="true"]').waitFor();
  assert.equal(await review.isDisabled(),true);
  assert.equal(await page.locator('[data-room-number]:enabled').count(),0);
  releaseAvailability();availabilityGate=undefined;
  const r1=page.locator('[data-room-number="1"]'),r2=page.locator('[data-room-number="2"]');
  await page.locator('[data-room-number="1"][data-room-status="available"]').waitFor();
  assert.equal(await r2.isDisabled(),true);
  assert.equal(await page.locator("[data-room-number]").count(),20);
  assert.equal(await page.locator('[data-room-number]:enabled').count(),1);
  assert.equal(await page.locator('input[name="checkin"]').count(),0);
  await r1.click();
  assert.equal(await review.isEnabled(),true);
  await page.screenshot({path:artifacts+"/guided-map-"+locale+"-mobile.png",animations:"disabled"});
  await review.click();await step(3).waitFor();
  await quote.waitFor();
  assert.match(await quote.innerText(),/1734\.50/,"Use exact API stay total");
  assert.match(await step(3).innerText(),/875\.00/);
  assert.equal(await page.getByRole("button",{name:t("Booking not open","الحجز غير متاح حاليًا"),exact:true}).isDisabled(),true);
  await page.screenshot({path:artifacts+"/guided-review-"+locale+"-mobile.png",fullPage:true,animations:"disabled"});
  await back.click();await step(2).waitFor();
  assert.equal(await r1.getAttribute("aria-pressed"),"true");
  await page.getByRole("button",{name:t("List","القائمة"),exact:true}).click();
  assert.equal(await page.locator("[data-room-plan]").count(),0);
  assert.equal(await page.locator('[data-list-room="1"]').getAttribute("aria-pressed"),"true");
  assert.equal(await page.locator('[data-list-room="2"]').isDisabled(),true);
  await page.getByRole("button",{name:t("Map","المخطط"),exact:true}).click();
  await page.getByRole("button",{name:t("Zoom in","تكبير"),exact:true}).click();
  await page.locator('[data-zoom="1.5"]').waitFor();
  assert.ok(await page.locator("[data-zoom]").evaluate(el=>el.scrollWidth>el.clientWidth||el.scrollHeight>el.clientHeight));
  await page.getByRole("button",{name:t("Reset zoom","إعادة الحجم"),exact:true}).click();
  await page.locator('[data-zoom="1"]').waitFor();
  for(const viewport of [{width:1440,height:900},{width:1366,height:768},{width:1728,height:882}]){
   await page.setViewportSize(viewport);
   await page.evaluate(async()=>{await document.fonts.ready;window.scrollTo({top:0,behavior:"instant"});});
   const rect=await page.locator("[data-room-plan]").boundingBox();
   const footer=await page.locator("footer").boundingBox();
   assert.ok(rect&&footer&&rect.height>=430&&rect.y+rect.height<=footer.y+2,"Readable map above footer: "+JSON.stringify({viewport,rect,footer}));
   assert.ok(await page.locator("[data-room-number]").evaluateAll(nodes=>nodes.every(n=>{const r=n.getBoundingClientRect();return r.width>=55&&r.height>=38;})));
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   assert.ok(footer.y+footer.height<=viewport.height+1);
   const zoomBox=await page.getByRole("group",{name:t("Map zoom","تكبير المخطط")}).boundingBox();
   assert.ok(zoomBox&&zoomBox.y+zoomBox.height<=footer.y+1,"Map controls must not be obscured by the action bar");
   assert.ok(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight+2),"Desktop map screen should not require page scrolling");
   await page.screenshot({path:artifacts+"/guided-map-"+locale+"-"+viewport.width+".png",animations:"disabled"});
  }
  await page.emulateMedia({reducedMotion:"reduce"});
  assert.equal(await r1.evaluate(el=>getComputedStyle(el).transitionProperty),"none","Room transitions must be disabled even when global reduced-motion CSS sets a minimal duration");
  await page.emulateMedia({reducedMotion:"no-preference"});
  await back.click();await step(1).waitFor();
  assert.equal(await quote.count(),0);
  assert.equal(await page.locator('input[name="checkin"]').inputValue(),arrival.toISOString().slice(0,10));
  const requestCount=requests.filter(r=>r.path.endsWith("/availability")).length;
  await addGuest.click();await removeGuest.click();
  assert.equal(requests.filter(r=>r.path.endsWith("/availability")).length,requestCount);
  failAvailability=true;
  await next.click();
  await page.getByText(t("Availability could not be verified","تعذّر تأكيد التوافر"),{exact:true}).first().waitFor();
  assert.equal(await page.locator('[data-room-number]:enabled').count(),0);
  failAvailability=false;
  await page.getByRole("button",{name:t("Retry availability","إعادة التحقق من التوافر"),exact:true}).click();
  await page.locator('[data-room-number="1"][data-room-status="available"]').waitFor();
  assert.equal(await page.locator('[data-room-number][aria-pressed="true"]').count(),0);
  assert.equal(await review.isDisabled(),true);
  await page.getByRole("group",{name:t("Room type","نوع الغرفة")}).getByRole("button",{name:t("All","الكل"),exact:true}).click();
  await page.locator('[data-room-number="12"]').click();
  await review.click();await step(3).waitFor();
  await page.getByRole("heading",{name:t("Room 12","غرفة 12"),exact:true}).waitFor();
  await page.screenshot({path:artifacts+"/guided-review-"+locale+"-desktop.png",animations:"disabled"});
  const detailUrl=base+"/"+locale+"/experiences/overnight/"+room.slug_en;
  await page.goto(detailUrl);
  await page.getByRole("heading",{level:1,name:ar?room.name_ar:room.name_en,exact:true}).waitFor();
  assert.equal(await page.getByRole("link",{name:ar?"احجز التجربة":"Book this experience"}).count(),0);
  await page.goto(base+"/"+locale+"/booking");
  await page.getByRole("heading",{name:ar?"الحجز الإلكتروني غير متاح حاليًا":"Online booking is temporarily unavailable"}).waitFor();
  partial=true;
  await page.goto(base+"/"+locale);
  await section.locator('[data-catalog-state="ready"]').waitFor();
  assert.equal(await section.locator("a[data-room-kind]").count(),1,"Only verified layout types may appear");
  assert.equal(await section.getByRole("link",{name:ar?"إقامة الحديقة":"Garden retreat",exact:true}).count(),1,"Unmapped backend product remains discoverable");
  assert.equal(await section.locator('a[data-room-kind="double"],a[data-room-kind="triple"]').count(),0);
  partial=false;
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
