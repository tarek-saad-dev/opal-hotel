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
  let empty=false,fail=false,failAvailability=false,availabilityGate;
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
   else if(path==="/api/v1/accommodations")data=empty?[]:fullInventory;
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
  await page.locator('[data-room-number="1"]').waitFor();
  assert.equal(await page.locator("[data-room-number]").count(),20);
  assert.equal(await page.locator('[data-room-number]:enabled').count(),2);
  assert.equal(await page.locator('[data-room-number="1"]').getAttribute("data-room-status"),"unknown");
  await page.locator('[data-room-number="1"]').click();
  await page.getByRole("heading",{name:ar?"غرفة 01":"Room 01",exact:true}).waitFor();
  const mobileDetails=page.getByRole("button",{name:ar?"عرض التفاصيل":"View details",exact:false});
  await mobileDetails.waitFor();
  await mobileDetails.click();
  await page.waitForFunction(()=>document.activeElement?.tagName==="ASIDE");
  await page.getByRole("button",{name:ar?"إلغاء اختيار الغرفة":"Clear room selection",exact:true}).click();
  await page.waitForFunction(()=>document.activeElement?.getAttribute("data-room-number")==="1");
  assert.equal(await page.locator("[data-selection-dock]").count(),0);
  await page.locator('[data-room-number="1"]').click();
  await page.getByRole("button",{name:ar?"تعديل التواريخ":"Edit dates",exact:true}).click();
  const editDialog=page.getByRole("dialog",{name:ar?"اختر تاريخ الوصول والمغادرة":"Choose your check-in and check-out dates"});
  await editDialog.waitFor();
  await page.keyboard.press("Escape");
  await editDialog.waitFor({state:"hidden"});
  await page.emulateMedia({reducedMotion:"reduce"});
  assert.equal(await page.locator("[data-selection-title]").evaluate(el=>getComputedStyle(el).animationName),"none");
  assert.equal(await page.locator("[data-selection-dock]").evaluate(el=>getComputedStyle(el).animationName),"none");
  await page.emulateMedia({reducedMotion:"no-preference"});

  await page.waitForFunction(()=>Boolean(document.querySelector('input[name="checkin"]')?.value));
  const initial=await page.locator('input[name="checkin"]').inputValue();
  const arrival=new Date(initial+"T12:00:00Z");arrival.setUTCDate(arrival.getUTCDate()+3);
  const departure=new Date(arrival);departure.setUTCDate(departure.getUTCDate()+2);
  await chooseRoomMapDates(page,locale,arrival.toISOString().slice(0,10),departure.toISOString().slice(0,10));
  const addGuest=page.getByRole("button",{name:ar?"زيادة عدد الضيوف":"Add guest",exact:true});
  const removeGuest=page.getByRole("button",{name:ar?"تقليل عدد الضيوف":"Remove guest",exact:true});
  assert.equal(await removeGuest.isDisabled(),true);
  await addGuest.click();
  assert.equal(await page.locator("[data-guest-count]").innerText(),"2");
  await removeGuest.click();
  assert.equal(await page.locator("[data-guest-count]").innerText(),"1");

  let releaseAvailability;
  availabilityGate=new Promise(resolve=>{releaseAvailability=resolve;});
  await page.getByRole("button",{name:ar?"تحقق من التوافر":"Check availability",exact:true}).click();
  await page.locator('[data-room-plan][aria-busy="true"]').waitFor();
  assert.equal(await page.locator('button[data-checking="true"]').isDisabled(),true);
  assert.equal(await page.locator('[data-room-number="1"]').getAttribute("data-room-status"),"unknown");
  await page.emulateMedia({reducedMotion:"reduce"});
  assert.equal(await page.locator('button[data-checking="true"] span').evaluate(el=>getComputedStyle(el).animationName),"none");
  await page.emulateMedia({reducedMotion:"no-preference"});
  releaseAvailability();
  availabilityGate=undefined;

  await page.locator('[data-room-number="1"][data-room-status="available"]').waitFor();
  assert.equal(await page.locator("[data-room-plan]").getAttribute("aria-busy"),"false");
  await page.locator('[data-room-number="2"][data-room-status="unavailable"]').waitFor();
  const quote=page.locator("[data-room-estimate]");
  await quote.waitFor();
  assert.match(await quote.innerText(),/1734\.50/,"Use API stay total, not nightly rate multiplied locally");
  assert.match(await page.locator("aside").innerText(),/875\.00/);
  await page.locator('[data-room-number="2"]').click();
  assert.equal(await quote.count(),0,"Do not quote an unavailable room");
  await page.getByRole("button",{name:ar?"عرض الغرف المتاحة":"Show available rooms",exact:true}).click();
  assert.equal(await page.locator('[data-room-number]:enabled').count(),1);
  assert.equal(await page.locator('[data-room-number][aria-pressed="true"]').count(),0,"Do not silently replace the chosen room");
  await page.getByRole("checkbox",{name:ar?"المتاح فقط":"Available only"}).uncheck();
  await page.locator('[data-room-number="1"]').click();
  await quote.waitFor();
  // A changed guest count must immediately invalidate a previous availability check.
  const requestCount=requests.filter(r=>r.path.endsWith("/availability")).length;
  await addGuest.click();
  await page.locator('[data-room-number="1"][data-room-status="unknown"]').waitFor();
  assert.equal(await quote.count(),0,"Do not display a stale estimate after guest changes");
  assert.equal(requests.filter(r=>r.path.endsWith("/availability")).length,requestCount);
  await removeGuest.click();
  await page.getByRole("button",{name:ar?"تحقق من التوافر":"Check availability",exact:true}).click();
  await page.locator('[data-room-number="1"][data-room-status="available"]').waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.screenshot({path:artifacts+"/room-map-"+locale+"-mobile.png",fullPage:true,animations:"disabled"});
  for(const viewport of [{width:1440,height:900},{width:1366,height:768}]){
   await page.setViewportSize(viewport);
   await page.evaluate(async()=>{await document.fonts.ready;window.scrollTo({top:0,behavior:"instant"});});
   await page.waitForFunction(()=>window.scrollY===0);
   await page.locator("[data-room-plan]").waitFor();
   const rect=await page.locator("[data-room-plan]").boundingBox();
   assert.ok(rect&&rect.y>=0&&rect.y+rect.height<=viewport.height+1&&rect.height>=330,"Full readable map should fit in first desktop viewport: "+JSON.stringify({viewport,rect}));
   const roomBoxes=await page.locator("[data-room-number]").evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect();return {top:r.top,bottom:r.bottom,width:r.width,height:r.height};}));
   assert.ok(roomBoxes.every(r=>r.top>=0&&r.bottom<=viewport.height+1&&r.width>=40&&r.height>=27),"All 20 room buttons should be visible and legible: "+JSON.stringify({viewport,roomBoxes}));
   assert.equal(await mobileDetails.isVisible(),false);
   await page.locator("#room-map-checkin").click();
   const calendar=page.getByRole("dialog",{name:ar?"اختر تاريخ الوصول والمغادرة":"Choose your check-in and check-out dates"});
   await calendar.waitFor();
   const calendarBox=await calendar.boundingBox();
   assert.ok(calendarBox&&calendarBox.x>=0&&calendarBox.x+calendarBox.width<=viewport.width+1,"Calendar must stay inside desktop width");
   await page.screenshot({path:artifacts+"/room-map-calendar-"+locale+"-"+viewport.width+".png",animations:"disabled"});
   await page.keyboard.press("Escape");
   await calendar.waitFor({state:"hidden"});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   await page.screenshot({path:artifacts+"/room-map-"+locale+"-"+viewport.width+".png",animations:"disabled"});
  }
  await page.getByRole("group",{name:ar?"نوع الغرفة":"Room type"}).getByRole("button",{name:ar?/^الكل/:/^All/}).click();
  assert.equal(await page.locator("[data-room-number]:enabled").count(),20);
  await page.locator('[data-room-number="12"]').click();
  await page.getByRole("heading",{name:ar?"غرفة 12":"Room 12",exact:true}).waitFor();
  await page.screenshot({path:artifacts+"/room-map-"+locale+"-all-types.png",animations:"disabled"});
  failAvailability=true;
  await page.getByRole("button",{name:ar?"تحقق من التوافر":"Check availability",exact:true}).click();
  await page.getByText(ar?"تعذّر تأكيد التوافر":"Could not verify availability",{exact:true}).waitFor();
  assert.equal(await quote.count(),0);
  failAvailability=false;
  await page.getByRole("button",{name:ar?"إعادة التحقق من التوافر":"Retry availability",exact:true}).click();
  await page.locator('[data-room-number="12"][data-room-status="available"]').waitFor();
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
