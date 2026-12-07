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
 // Exercise the actual Next server (not a browser-intercepted API fixture).
 // The closed test frontend must reject creation before forwarding upstream.
 for(const product_type of ["day_use","bubble_stay","event"]){
  const response=await fetch(base+"/api/booking/create",{method:"POST",headers:{Origin:base,"Content-Type":"application/json"},body:JSON.stringify({product_type})});
  assert.equal(response.status,403,"Closed server must reject "+product_type+" creation");
  assert.equal((await response.json()).code,"BOOKING_CHANNEL_CLOSED");
 }
 const wrongGateway=await fetch(base+"/api/booking/pay/fixture-reference",{method:"POST",headers:{Origin:base,"Content-Type":"application/json"},body:JSON.stringify({gateway:"paymob"})});
 assert.equal(wrongGateway.status,409,"Stale or mismatched gateway must be rejected before upstream payment");
 for(const locale of ["en","ar"]){
  const ar=locale==="ar",context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true}),page=await context.newPage();
  let empty=false,partial=false,fail=false,failAvailability=false,availabilityGate;
  let releaseDay;
  const dayGate=new Promise(resolve=>{releaseDay=resolve;});
  let releaseInitial;
  const initialGate=new Promise(resolve=>{releaseInitial=resolve;});
  const requests=[];
  await page.route(api+"/api/v1/**",async route=>{
   const method=route.request().method();
   const path=new URL(route.request().url()).pathname;
   requests.push({method,path,empty,guests:new URL(route.request().url()).searchParams.get("guests")});
   if(method!=="GET"){await route.fulfill({status:405,json:{success:false}});return;}
   await initialGate;
   if(path==="/api/v1/day-use")await dayGate;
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
  assert.equal(await page.locator(".premium-hero-button").getAttribute("href"),"/"+locale+"/rooms-map");
  assert.deepEqual(await section.locator("a[data-room-kind]").evaluateAll(links=>links.map(a=>a.getAttribute("href"))),Array(3).fill("/"+locale+"/rooms-map"));
  releaseDay();
  assert.match(await section.innerText(),/850\.00/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await section.screenshot({path:artifacts+"/catalog-populated-"+locale+".png",animations:"disabled"});
  assert.doesNotMatch(await section.innerText(),/40 rooms|40 غرفة/);
  assert.equal(await section.getByRole("link",{name:ar?"احجز الآن":"Book now"}).count(),0);
  await page.setViewportSize({width:1440,height:1000});
  const boxes=await section.locator("a[data-room-kind]").evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().top));
  assert.ok(boxes.every(y=>Math.abs(y-boxes[0])<2),"Three room types share one desktop row: "+JSON.stringify(boxes));
  // A staggered interior must never translate the clickable card itself.
  assert.ok(await section.locator("a[data-room-kind]").evaluateAll(nodes=>nodes.every(n=>getComputedStyle(n).transform==="none")),"Room links retain their click geometry during reveal");
  await page.setViewportSize({width:390,height:844});
  await Promise.all([page.waitForURL(base+"/"+locale+"/rooms-map"),section.getByRole("link",{name:ar?room.name_ar:room.name_en,exact:true}).click()]);

  const t=(en,arabic)=>ar?arabic:en;
  assert.equal(requests.filter(r=>r.path==="/api/v1/accommodations").length,1,"Reuse room catalog during same-locale client navigation");
  const step=n=>page.locator('[data-guided-step="'+n+'"]');
  const review=page.getByRole("button",{name:t("Continue to review","متابعة للمراجعة"),exact:true});
  const back=page.getByRole("button",{name:t("Back","رجوع"),exact:true});
  const quote=page.locator("[data-room-estimate]");
  await step(2).waitFor();
  await page.waitForFunction(()=>Boolean(document.querySelector('input[name="checkin"]')?.value));
  const initial=await page.locator('input[name="checkin"]').inputValue();
  const arrival=new Date(initial+"T12:00:00Z");arrival.setUTCDate(arrival.getUTCDate()+3);
  const departure=new Date(arrival);departure.setUTCDate(departure.getUTCDate()+2);
  let releaseAvailability;
  availabilityGate=new Promise(resolve=>{releaseAvailability=resolve;});
  await chooseRoomMapDates(page,locale,arrival.toISOString().slice(0,10),departure.toISOString().slice(0,10));
  await page.locator('[data-room-plan][aria-busy="true"]').waitFor();
  assert.equal(await review.isDisabled(),true);
  releaseAvailability();availabilityGate=undefined;
  const r1=page.locator('[data-room-number="1"]'),r2=page.locator('[data-room-number="2"]'),r12=page.locator('[data-room-number="12"]');
  await page.locator('[data-room-number="1"][data-room-status="available"]').waitFor();
  assert.equal(await r2.isDisabled(),true);
  assert.equal(await page.locator("[data-room-number]").count(),20);
  const filters=page.getByRole("group",{name:t("Room type","نوع الغرفة")});
  assert.equal(await filters.getByRole("button",{name:t("All","الكل"),exact:true}).getAttribute("aria-pressed"),"true");
  // A real touch gesture beginning on the fitted plan must scroll the document.
  await page.evaluate(()=>window.scrollTo(0,0));
  const cdp=await context.newCDPSession(page);
  const mapBox=await page.locator("[data-room-plan]").boundingBox();
  assert.ok(mapBox);
  const x=Math.round(mapBox.x+mapBox.width/2),y=Math.round(Math.min(mapBox.y+mapBox.height*.75,650));
  assert.ok(y>mapBox.y+20&&y<mapBox.y+mapBox.height,"Gesture starts inside map");
  const startY=await page.evaluate(()=>scrollY);
  await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y}]});
  for(let i=1;i<=8;i++){await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x,y:y-i*22}]});await page.waitForTimeout(16);}
  await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
  await page.waitForFunction(before=>scrollY>before+20,startY);
  await cdp.detach();
  assert.equal(await page.locator('[data-room-number][aria-pressed="true"]').count(),0);
  const originalColor=await r1.evaluate(el=>getComputedStyle(el).backgroundColor);
  const requestCount=requests.filter(r=>r.path.endsWith("/availability")).length;
  assert.equal(await page.locator("[data-guest-count]").innerText(),"0");
  await r1.click();await r12.click();
  assert.equal(await page.locator("[data-guest-count]").innerText(),"2");
  assert.equal(await r1.getAttribute("aria-pressed"),"true");
  assert.equal(await r12.getAttribute("aria-pressed"),"true");
  assert.equal(await r1.evaluate(el=>getComputedStyle(el).backgroundColor),originalColor);
  await page.waitForFunction(()=>document.querySelector("footer")?.textContent?.includes("2584.50"));
  assert.equal(requests.filter(r=>r.path.endsWith("/availability")).length,requestCount,"Adding a room with an existing quote requires no extra request");
  await filters.getByRole("button",{name:t("Single","فردية"),exact:true}).click();
  assert.equal(await r12.getAttribute("aria-pressed"),"true");
  await page.getByRole("button",{name:t("Add guest to room 1","زيادة ضيوف غرفة 1"),exact:true}).click();
  await page.waitForFunction(()=>document.querySelector("footer")?.textContent?.includes("2584.50"));
  assert.equal(await page.locator("[data-guest-count]").innerText(),"3");
  assert.equal(await page.getByRole("button",{name:t("Add guest to room 1","زيادة ضيوف غرفة 1"),exact:true}).isDisabled(),true);
  assert.equal(await r12.getAttribute("aria-pressed"),"true");
  await filters.getByRole("button",{name:t("All","الكل"),exact:true}).click();
  const addGuest12=page.getByRole("button",{name:t("Add guest to room 12","زيادة ضيوف غرفة 12"),exact:true});
  for(let i=0;i<3;i++)await addGuest12.click();
  assert.equal(await page.locator("[data-guest-count]").innerText(),"6");
  await page.locator("[data-party-size]").fill("6");
  const previousDates=[await page.locator('input[name="checkin"]').inputValue(),await page.locator('input[name="checkout"]').inputValue()];
  await page.getByRole("link",{name:ar?"English":"العربية",exact:true}).click();
  await page.locator('[data-room-number="1"][aria-pressed="true"]').waitFor();
  await page.locator('[data-room-number="12"][aria-pressed="true"]').waitFor();
  assert.equal(await page.locator("[data-guest-count]").innerText(),"6");
  await page.waitForFunction(d=>document.querySelector('input[name="checkin"]')?.value===d[0]&&document.querySelector('input[name="checkout"]')?.value===d[1],previousDates);
  assert.equal(await page.locator("[data-party-size]").inputValue(),"6");
  await page.getByRole("link",{name:ar?"العربية":"English",exact:true}).click();
  await page.locator('[data-room-number="12"][aria-pressed="true"]').waitFor();
  await page.waitForFunction(d=>document.querySelector('input[name="checkin"]')?.value===d[0]&&document.querySelector('input[name="checkout"]')?.value===d[1],previousDates);
  assert.equal(await page.locator("[data-guest-count]").innerText(),"6");

  await page.waitForFunction(()=>document.querySelector("footer")?.textContent?.includes("2584.50"));
  assert.equal(await page.locator('[data-room-number="3"]').getAttribute("data-room-status"),"available","Party size must not disable unrelated rooms");
  assert.equal(await r12.getAttribute("aria-pressed"),"true");
  const newDeparture=new Date(departure);newDeparture.setUTCDate(newDeparture.getUTCDate()+1);
  failAvailability=true;
  await chooseRoomMapDates(page,locale,arrival.toISOString().slice(0,10),newDeparture.toISOString().slice(0,10));
  await page.getByText(t("Availability could not be verified","تعذّر تأكيد التوافر"),{exact:true}).first().waitFor();
  assert.equal(await r1.getAttribute("aria-pressed"),"true");
  assert.equal(await r12.getAttribute("aria-pressed"),"true");
  assert.equal(await review.isDisabled(),true);
  assert.doesNotMatch(await page.locator("footer").innerText(),/2584\.50/);
  failAvailability=false;
  await page.getByRole("button",{name:t("Retry availability","إعادة التحقق من التوافر"),exact:true}).click();
  await page.waitForFunction(()=>document.querySelector("footer")?.textContent?.includes("2584.50"));
  await page.getByRole("button",{name:t("Remove room 12","إزالة غرفة 12"),exact:true}).click();
  assert.equal(await review.isDisabled(),true,"Removing rooms must not reduce the requested party");
  await page.locator("[data-party-size]").fill("2");
  await page.waitForFunction(()=>document.querySelector("footer")?.textContent?.includes("1734.50"));
  assert.equal(await page.locator("[data-guest-count]").innerText(),"2");
  await page.screenshot({path:artifacts+"/guided-map-"+locale+"-mobile.png",animations:"disabled",fullPage:true});
  await review.click();await step(3).waitFor();await quote.waitFor();
  assert.match(await quote.innerText(),/1734\.50/);
  assert.equal(await page.getByRole("button",{name:t("Booking not open","الحجز غير متاح حاليًا"),exact:true}).isDisabled(),true);
  await back.click();await step(2).waitFor();
  assert.equal(await r1.getAttribute("aria-pressed"),"true");
  await page.getByRole("button",{name:t("List","القائمة"),exact:true}).click();
  assert.equal(await page.locator('[data-list-room="1"]').getAttribute("aria-pressed"),"true");
  await page.getByRole("button",{name:t("Map","المخطط"),exact:true}).click();
  for(const viewport of [{width:1440,height:900},{width:1366,height:768},{width:1728,height:882}]){
   await page.setViewportSize(viewport);
   const rect=await page.locator("[data-room-plan]").boundingBox();
   assert.ok(rect&&rect.height>=330,"Keep the plan readable inside viewport");
   const geometry=await page.evaluate(()=>{const map=document.querySelector("[data-room-plan]").getBoundingClientRect(),footer=document.querySelector("footer").getBoundingClientRect(),cart=document.querySelector("[data-room-cart]"),row=cart.querySelector("[data-room-cart-item]"),zoom=document.querySelector("[data-map-zoom]").getBoundingClientRect();return {mapBottom:map.bottom,footerTop:footer.top,footerBottom:footer.bottom,height:innerHeight,rowHeight:row.getBoundingClientRect().height,zoomBottom:zoom.bottom,mapTop:map.top};});
   assert.ok(geometry.footerBottom<=geometry.height+2,"Footer fits viewport");
   assert.ok(geometry.mapBottom<=geometry.footerTop+2,"Map remains above actions");
   assert.ok(geometry.rowHeight<180,"One room must not stretch vertically");
   assert.ok(geometry.zoomBottom<=geometry.mapTop+2,"Zoom stays outside room map");
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   await page.screenshot({path:artifacts+"/guided-map-"+locale+"-"+viewport.width+".png",animations:"disabled",fullPage:true});
  }
  await page.emulateMedia({reducedMotion:"reduce"});
  assert.equal(await r1.evaluate(el=>getComputedStyle(el).transitionProperty),"none");
  await page.emulateMedia({reducedMotion:"no-preference"});
  await review.click();await step(3).waitFor();
  await page.screenshot({path:artifacts+"/guided-review-"+locale+"-desktop.png",animations:"disabled"});
  await back.click();await step(2).waitFor();
  await page.getByRole("button",{name:t("Remove room 1","إزالة غرفة 1"),exact:true}).click();
  const beforePartyRequests=requests.filter(r=>r.path.endsWith("/availability")).length;
  await page.locator("[data-party-size]").fill("25");
  assert.equal(await page.locator("[data-party-size]").inputValue(),"25");
  assert.equal(await r1.isDisabled(),false);
  assert.equal(requests.filter(r=>r.path.endsWith("/availability")).length,beforePartyRequests);
  for(const number of [1,3,5,6,10,12]){
   await page.locator('[data-room-number="'+number+'"][data-room-status="available"]').click();
   if(number!==12)assert.equal(await review.isDisabled(),true);
  }
  assert.equal(await page.locator("[data-guest-count]").innerText(),"25");
  await page.waitForFunction(()=>document.querySelector("[data-party-complete=true]")&&document.querySelector("footer button:not([disabled])"));
  assert.ok(requests.filter(r=>r.path.endsWith("/availability")).every(r=>Number(r.guests)>=1&&Number(r.guests)<=6),"Never send the total party size to a room availability endpoint");
  await page.locator("[data-party-size]").fill("24");assert.equal(await review.isDisabled(),true,"Over-allocation must prevent review");
  await page.locator("[data-party-size]").fill("25");
  await page.screenshot({path:artifacts+"/guided-party-25-"+locale+".png",animations:"disabled",fullPage:true});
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
  await page.locator(".premium-hero-button").click();
  await page.waitForURL(base+"/"+locale+"/rooms-map");
  await page.locator("[data-room-plan]").waitFor();
  assert.ok(requests.every(r=>r.method==="GET"),"No write requests in read-only mode");
  await context.close();
 }
 console.log("READONLY CATALOG EN/AR PASS");
}finally{await browser.close();}
