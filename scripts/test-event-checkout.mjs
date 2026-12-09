import assert from "node:assert/strict";
import {mkdir} from "node:fs/promises";
import {chromium} from "playwright";
const base=process.env.OPAL_TEST_FRONTEND||"http://127.0.0.1:3001";
const api=process.env.OPAL_API_BASE_URL||"http://127.0.0.1:8000";
assert.match(api,/^http:\/\/127\.0\.0\.1:\d+$/);
const browser=await chromium.launch({headless:true});
const artifacts="artifacts/poolside-feature";await mkdir(artifacts,{recursive:true});
const date=new Date(Date.now()+7*86400000).toISOString().slice(0,10);
const reference="isolated-event-reference",code="OPL-EVENT-1234",slug="fixture-event",path="/api/v1/tickets/"+code;
const schedule={event_start_date:date,event_end_date:date,is_single_day:true,is_multi_day:false,visit_date_required:false,resolved_visit_date:date,duration_days:1,timezone:"Africa/Cairo"};
const day={visit_date:date,bookable:true,capacity_mode:"limited",capacity_source:"default",unlimited:false,effective_capacity:4,remaining:4,sold_out:false,is_past:false,unavailability_reason:null};
try{
 for(const locale of ["en","ar"]){
  const free=locale==="ar",t=(en,ar)=>locale==="ar"?ar:en;
  const pkg={id:8,name_en:"Couple",name_ar:"ثنائي",description_en:null,description_ar:null,guests_per_package:2,website_price:free?"0.00":"100.00",image_url:null,is_purchasable:true,remaining_units:2,max_purchasable_units:2,is_active:true};
  const landing={availability_state:"booking_open",slug,event_edition_id:7,name_en:"Fixture Event",name_ar:"فعالية اختبار",description_en:"Fixture event description",description_ar:"وصف فعالية الاختبار",cover_url:api+"/fixture-event-poster.svg",gallery:[{url:api+"/fixture-event-poster.svg",sort_order:0},{url:api+"/fixture-event-poster.svg",sort_order:1}],event_starts_at:date+"T17:00:00Z",event_ends_at:date+"T20:00:00Z",admission_opens_at:null,admission_closes_at:null,sales_opens_at:null,sales_closes_at:null,currency:"EGP",packages:[pkg],remaining_guest_capacity:4,unlimited:false,schedule_meta:schedule,date_availability:[day],public_sales_enabled:true,purchase_enabled:true,is_preview:false};
  let announcementType="card",cardMode="open",created=0,pays=0,status=free?"confirmed":"pending_payment",distribute=false,lookupFails=false;
  const booking=()=>({booking_reference:reference,booking_code:code,product_type:"event",status,operational_status:status,total:pkg.website_price,currency:"EGP",guests:2,hold_expires_at:new Date(Date.now()+600000).toISOString(),payment_expires_at:new Date(Date.now()+600000).toISOString(),valid_from:date,valid_to:date,visit_date:date,event_edition_id:7,event_booking_items:[{package_id:8,package_name_en:pkg.name_en,package_name_ar:pkg.name_ar,quantity_purchased:1,quantity_active:1,guests_per_package:2,applied_unit_price:pkg.website_price,line_subtotal:pkg.website_price}],requires_payment:!free&&status==="pending_payment",zero_total_confirmed:free,payment:free?null:{status:status==="confirmed"?"paid":"pending"},tickets_count:status==="confirmed"?1:0,ticket_fulfillment_status:status==="confirmed"?"completed":null,...(distribute?{credential:{type:"booking",booking_code:code,lookup_path:path,qr_payload_url:api+path}}:{})});
  const context=await browser.newContext({viewport:{width:390,height:844}});
  const page=await context.newPage();
  // Synthetic artwork only: wide and portrait-safe containment is exercised without real media.
  const poster=api+"/fixture-event-poster.svg";
  await page.route(poster,route=>cardMode==="missing-image"?route.fulfill({status:404}):route.fulfill({status:200,contentType:"image/svg+xml",body:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 500"><rect width="300" height="500" fill="#29463e"/><rect x="10" y="10" width="280" height="480" fill="none" stroke="#fff" stroke-width="4"/><text x="150" y="250" fill="#fff" text-anchor="middle" font-size="28">FIXTURE ONLY</text></svg>'}));
  await page.route(api+"/mock-event-payment",route=>route.fulfill({status:200,contentType:"text/html",body:"<html><body>Mock event payment</body></html>"}));
  await page.route(url=>url.href.startsWith(api+"/api/v1/")||url.href===base+"/api/booking/create"||url.href.startsWith(base+"/api/booking/pay/"),async route=>{
   const req=route.request(),url=new URL(req.url());
   const headers={"access-control-allow-origin":"*","access-control-allow-headers":"content-type,accept,accept-language","access-control-allow-methods":"GET,POST,OPTIONS"};
   if(req.method()==="OPTIONS"){await route.fulfill({status:204,headers});return;}
   let data;
   if(url.pathname==="/api/v1/events/announcement")data={type:announcementType,title_en:"Fixture Event",title_ar:"فعالية اختبار",description_en:"A featured experience",description_ar:"تجربة مميزة",image_url:poster,event_edition_id:7,edition_slug:slug,landing_path:"/events/"+slug};
   else if(url.pathname==="/api/v1/events/editions/"+slug)data=cardMode==="closed"?{...landing,availability_state:"sales_closed",purchase_enabled:false,public_sales_enabled:false}:landing;
   else if(url.pathname==="/api/v1/events/editions/"+slug+"/availability"){assert.equal(url.searchParams.get("visit_date"),date);data={availability_state:"booking_open",remaining_guest_capacity:4,unlimited:false,visit_date:date,schedule_meta:schedule,date_availability:[day],packages:[{id:8,is_purchasable:true,max_purchasable_units:2,remaining_units:2}],sales_enabled:true};}
   else if(url.pathname==="/api/booking/create"&&req.method()==="POST"){assert.deepEqual(req.postDataJSON(),{product_type:"event",event_edition_id:7,packages:[{package_id:8,quantity:1}],visit_date:date,guest_name:"Fixture Guest",guest_email:"guest@example.invalid",guest_phone:"+201000000000"});created++;data=booking();}
   else if(url.pathname==="/api/v1/bookings/"+reference){if(lookupFails){await route.fulfill({status:503,headers,json:{success:false}});return;}data=booking();}
   else if(url.pathname==="/api/booking/pay/"+reference&&req.method()==="POST"){assert.equal(free,false);assert.deepEqual(req.postDataJSON(),{gateway:"mock"});pays++;data={payment_url:api+"/mock-event-payment"};}
   else {await route.fulfill({status:404,headers,json:{success:false}});return;}
   await route.fulfill({status:200,headers,json:{success:true,data}});
  });
  // Public card visual/interaction acceptance, with fixture API only.
  await page.goto(base+"/"+locale);
  const card=page.locator('[data-event-announcement="card"]');
  await card.getByRole("heading",{name:t("Fixture Event","فعالية اختبار")}).waitFor();
  const book=card.getByRole("link",{name:t("Book now","احجز الآن"),exact:true});
  const details=card.getByRole("link",{name:t("View event","تفاصيل الفعالية"),exact:true});
  await book.waitFor();
  assert.deepEqual(await book.evaluate(el=>({background:getComputedStyle(el).backgroundColor,color:getComputedStyle(el).color})),{background:"rgb(250, 248, 242)",color:"rgb(22, 41, 34)"});
  assert.equal(await book.getAttribute("href"),"/"+locale+"/events/"+slug+"#event-packages");
  assert.equal(await details.getAttribute("href"),"/"+locale+"/events/"+slug);
  await card.locator("img").scrollIntoViewIfNeeded();
  await card.locator("img").evaluate(img=>img.decode());
  for(const width of [1440,768,390,320]){
   await page.setViewportSize({width,height:900});
   await card.scrollIntoViewIfNeeded();
   await page.waitForFunction(()=>document.querySelector("[data-event-card-reveal]")?.getAttribute("data-event-card-reveal")==="revealed");
   const audit=await card.evaluate(el=>{
    const r=el.getBoundingClientRect(),img=el.querySelector("img");
    return {left:r.left,right:r.right,width:innerWidth,doc:document.documentElement.scrollWidth,fit:getComputedStyle(img).objectFit,loaded:img.naturalWidth>0,dir:getComputedStyle(el).direction,radius:getComputedStyle(el).borderRadius,links:[...el.querySelectorAll("a")].map(a=>a.getBoundingClientRect().height)};
   });
   const heroLayout=await card.evaluate(el=>{const h=el.closest(".premium-hero"),copy=h?.querySelector(".premium-hero-copy"),r=el.getBoundingClientRect(),c=copy?.getBoundingClientRect(),hr=h?.getBoundingClientRect();return {inside:!!h,within:!!hr&&r.bottom<=hr.bottom+1,side:!!c&&(r.left>=c.right-1||r.right<=c.left+1),stack:!!c&&r.top>=c.bottom-1};});
   assert.ok(heroLayout.inside&&heroLayout.within&&(width>=1024?heroLayout.side:heroLayout.stack),JSON.stringify(heroLayout));
   assert.ok(audit.left>=-1&&audit.right<=audit.width+1&&audit.doc<=audit.width+1,JSON.stringify(audit));
   assert.equal(audit.fit,"contain");assert.equal(audit.loaded,true);assert.equal(audit.dir,locale==="ar"?"rtl":"ltr");
   assert.ok(audit.links.every(h=>h>=44),JSON.stringify(audit));
   await card.screenshot({path:artifacts+"/event-card-"+locale+"-"+width+".png",animations:"disabled"});
   await page.locator(".premium-hero").screenshot({path:artifacts+"/event-hero-"+locale+"-"+width+".png",animations:"disabled"});
  }
  await page.emulateMedia({reducedMotion:"reduce"});
  assert.equal(await card.evaluate(el=>getComputedStyle(el).animationName),"none");
  await page.emulateMedia({reducedMotion:"no-preference"});
  await page.setViewportSize({width:390,height:844});
  cardMode="closed";await page.reload();await card.getByText(t("Sales closed","أُغلق الحجز"),{exact:true}).waitFor();assert.equal(await book.count(),0);assert.equal(await details.count(),1);
  cardMode="missing-image";await page.reload();await book.waitFor();await card.scrollIntoViewIfNeeded();await card.locator("img").waitFor({state:"detached"});assert.equal(await details.count(),1);
  assert.equal(created,0);assert.equal(pays,0);
  // Banner uses the same approved public edition, not a second booking implementation.
  cardMode="open";announcementType="banner";
  await page.reload();
  const banner=page.locator('[data-event-announcement="banner"]');
  const bannerBook=banner.getByRole("link",{name:t("Book now","احجز الآن"),exact:true});
  const bannerDetails=banner.getByRole("link",{name:t("View event","تفاصيل الفعالية"),exact:true});
  await bannerBook.waitFor();await bannerDetails.waitFor();
  assert.equal(await card.count(),0);
  assert.equal(await bannerBook.getAttribute("href"),"/"+locale+"/events/"+slug+"#event-packages");
  await banner.locator("img").evaluate(img=>img.decode());
  await page.emulateMedia({reducedMotion:"reduce"});
  for(const width of [1440,1024,768,390,320]){
   await page.setViewportSize({width,height:900});
   // The motion preference can change the height of the decorative chapter
   // sequence. Let hydration, responsive fonts and layout settle, then reset
   // the viewport (not a synthetic banner position).
   await page.waitForFunction(()=>document.querySelector(".opal-kinetic-root")?.getAttribute("data-kinetic-motion")==="reduced");
   await page.evaluate(async()=>{await document.fonts.ready;await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));window.scrollTo({top:0,left:0,behavior:"instant"});await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));});
   await page.waitForFunction(()=>window.scrollY===0);
   const audit=await banner.evaluate(el=>{
    const r=el.getBoundingClientRect(),header=document.querySelector(".premium-header").getBoundingClientRect(),copy=document.querySelector(".premium-hero-copy").getBoundingClientRect(),image=el.querySelector("img"),links=[...el.querySelectorAll("a")];
    const doc=document.documentElement.scrollWidth;
    const overflow=doc>innerWidth+1?[...document.querySelectorAll("body *")].filter(n=>{const b=n.getBoundingClientRect();return b.width>0&&(b.right>innerWidth+1||b.left< -1)&&getComputedStyle(n).position!=="fixed";}).slice(0,24).map(n=>({tag:n.tagName,cls:typeof n.className==="string"?n.className.slice(0,150):"",left:Math.round(n.getBoundingClientRect().left),right:Math.round(n.getBoundingClientRect().right),scroll:n.scrollWidth})):null;
    return {viewport:innerWidth,doc,left:r.left,right:r.right,top:r.top,headerBottom:header.bottom,scrollY:window.scrollY,overflow,inside:!!el.closest(".premium-hero"),belowHeader:r.top>=header.bottom-1,aboveCopy:r.bottom<=copy.top+1,within:r.left>=-1&&r.right<=innerWidth+1&&document.documentElement.scrollWidth<=innerWidth+1,fit:getComputedStyle(image).objectFit,dir:getComputedStyle(el).direction,links:links.every(a=>a.getBoundingClientRect().height>=44&&a.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})),primary:getComputedStyle(links[0]).backgroundColor,animation:getComputedStyle(el).animationName};
   });
   assert.ok(audit.inside&&audit.belowHeader&&audit.aboveCopy&&audit.within&&audit.links,JSON.stringify(audit));
   assert.equal(audit.fit,"contain");assert.equal(audit.dir,locale==="ar"?"rtl":"ltr");assert.equal(audit.primary,"rgb(250, 248, 242)");assert.equal(audit.animation,"none");
   await banner.screenshot({path:artifacts+"/event-banner-"+locale+"-"+width+".png",animations:"disabled"});
   await page.locator(".premium-hero").screenshot({path:artifacts+"/event-banner-hero-"+locale+"-"+width+".png",animations:"disabled"});
  }
  cardMode="closed";await page.reload();await banner.getByText(t("Sales closed","أُغلق الحجز"),{exact:true}).waitFor();assert.equal(await bannerBook.count(),0);assert.equal(await bannerDetails.count(),1);
  cardMode="missing-image";await page.reload();await bannerBook.waitFor();await banner.locator("img").waitFor({state:"detached"});assert.equal(await bannerDetails.count(),1);
  assert.equal(created,0);assert.equal(pays,0);
  await page.emulateMedia({reducedMotion:"no-preference"});
  cardMode="open";announcementType="card";
  await page.goto(base+"/"+locale+"/events/"+slug);
  await page.locator(".event-landing-hero h1").waitFor();
  await page.locator(".event-package-card").waitFor();
  await page.locator(".event-countdown").waitFor();
  const landingHero=page.locator(".event-landing-hero");
  const primary=landingHero.getByRole("link",{name:t("Explore packages","اختر باقتك"),exact:true});
  const secondary=landingHero.getByRole("link",{name:t("Discover the experience","اكتشف التجربة"),exact:true});
  await primary.waitFor();await secondary.waitFor();
  assert.deepEqual(await primary.evaluate(el=>({background:getComputedStyle(el).backgroundColor,color:getComputedStyle(el).color})),{background:"rgb(250, 248, 242)",color:"rgb(22, 41, 34)"});
  assert.equal(await page.locator(".event-landing").evaluate(el=>getComputedStyle(el).getPropertyValue("--event-accent").trim()).then(v=>v.toLowerCase()),"#e7d3b6");
  // Verify the normal-motion CTA stays painted before taking settled captures.
  assert.equal(await primary.evaluate(el=>{let n=el;while(n){const c=getComputedStyle(n);if(c.visibility==="hidden"||Number(c.opacity)<.95)return false;n=n.parentElement;}return true;}),true);
  await page.emulateMedia({reducedMotion:"reduce"});

  await page.getByRole("button",{name:t("Increase Couple","زيادة ثنائي")}).waitFor();
  for(const width of [1440,768,390,320]){
   await page.setViewportSize({width,height:900});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   await page.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
   for(const link of [primary,secondary]){
    const audit=await link.evaluate(el=>{const r=el.getBoundingClientRect(),h=el.closest(".event-landing-hero").getBoundingClientRect();return {painted:el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}),height:r.height,within:r.left>=-1&&r.right<=innerWidth+1&&r.top>=h.top&&r.bottom<=h.bottom};});
    assert.ok(audit.painted&&audit.within&&audit.height>=44,JSON.stringify(audit));
   }
   await landingHero.screenshot({path:artifacts+"/event-landing-hero-"+locale+"-"+width+".png",animations:"disabled"});
   await page.locator("#event-packages").screenshot({path:artifacts+"/event-landing-packages-"+locale+"-"+width+".png",animations:"disabled"});
  }
  await page.setViewportSize({width:390,height:844});
  await primary.click();await page.waitForURL("**#event-packages");
  assert.equal(await page.locator("#event-packages").isVisible(),true);
  await page.emulateMedia({reducedMotion:"no-preference"});
  await page.locator(".event-gallery-open").first().click();
  await page.locator(".event-gallery-dialog[open]").waitFor();
  await page.keyboard.press("Escape");await page.locator(".event-gallery-dialog[open]").waitFor({state:"detached"});
  await page.getByRole("button",{name:t("Increase Couple","زيادة ثنائي")}).click();
  await page.locator('input[name="guest_name"]').fill("Fixture Guest");
  await page.locator('input[name="guest_email"]').fill("guest@example.invalid");
  await page.locator('input[name="guest_phone"]').fill("+201000000000");
  await page.getByRole("button",{name:t("Review confirmed price & continue","تأكيد السعر والمتابعة")}).click();
  await page.waitForURL("**/booking/status?reference=*");
  const pay=page.getByRole("button",{name:t("Continue to payment","المتابعة للدفع")});
  const qr=page.getByRole("img",{name:t("Booking QR code for hotel staff","رمز الحجز لموظفي الفندق")});
  if(!free){
   await pay.waitFor();
   for(const width of [1440,768,390,320]){
    await page.setViewportSize({width,height:844});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,"Event checkout overflow "+locale+" "+width);
    await page.screenshot({path:artifacts+"/event-checkout-v2-"+locale+"-"+width+".png",fullPage:true,animations:"disabled"});
   }
   await page.setViewportSize({width:390,height:844});
   await pay.click();await page.waitForURL(api+"/mock-event-payment");
   lookupFails=true;
   await page.goto(base+"/"+locale+"/booking/return?success=true&status=confirmed");
   await page.getByRole("button",{name:"Retry",exact:true}).waitFor();
   assert.match(page.url(),/\/booking\/return/);
   lookupFails=false;
   await page.getByRole("button",{name:"Retry",exact:true}).click();
   await page.waitForURL("**/booking/status?reference=*");
   await page.getByRole("heading",{name:"Awaiting payment",exact:true}).waitFor();
   assert.equal(await qr.count(),0);
   status="confirmed";
   await page.getByRole("button",{name:"Refresh status",exact:true}).click();
  }
  await page.getByRole("heading",{name:t("Booking confirmed","تم تأكيد الحجز"),exact:true}).waitFor();
  assert.equal(await pay.count(),0);assert.equal(await qr.count(),0);
  distribute=true;
  await page.getByRole("button",{name:t("Refresh status","تحديث حالة الحجز"),exact:true}).click();
  await qr.waitFor();
  for(const width of [1440,768,390,320]){
   await page.setViewportSize({width,height:844});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,"Event pass overflow "+locale+" "+width);
   await page.screenshot({path:artifacts+"/event-pass-v2-"+locale+"-"+width+".png",fullPage:true,animations:"disabled"});
  }
  await page.setViewportSize({width:390,height:844});
  await page.screenshot({path:artifacts+"/event-pass-"+locale+".png",fullPage:true,animations:"disabled"});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  distribute=false;
  await page.reload();
  await page.getByRole("heading",{name:t("Booking confirmed","تم تأكيد الحجز"),exact:true}).waitFor();
  assert.equal(await qr.count(),0);assert.equal(created,1);assert.equal(pays,free?0:1);
  await context.close();
 }
 console.log("Event paid/free checkout and QR authorization passed in isolated browser fixtures.");
}finally{await browser.close();}
