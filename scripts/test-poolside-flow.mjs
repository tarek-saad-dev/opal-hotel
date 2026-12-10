import {chooseRoomMapDates} from "./room-map-browser-helpers.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { futureWindow } from "./poolside-preflight.mjs";
import { chromium } from "playwright";
const base=process.env.OPAL_TEST_FRONTEND||"http://127.0.0.1:3001";
const api=process.env.OPAL_API_BASE_URL||"http://127.0.0.1:8000";
assert.match(api,/^http:\/\/127\.0\.0\.1:\d+$/,"Only an isolated loopback API may be mocked");
const browser=await chromium.launch({headless:true});
const artifacts="artifacts/poolside-feature";await mkdir(artifacts,{recursive:true});
const day={id:1,slug:"zalina-luxor-day-experience",name_en:"Day Experience",name_ar:"التجربة النهارية",description_en:"Day visit",description_ar:"زيارة يومية",price_per_guest:"250.00",currency:"EGP",is_active:true};
const stay={id:2,slug_en:"one-bed-bubble",slug_ar:"فقاعة",name_en:"One Bed Bubble",name_ar:"فقاعة سرير واحد",description_en:"Stay overnight",description_ar:"إقامة ليلية",max_guests:2,price_per_night:"700.00",currency:"EGP",is_active:true};
const reference="isolated-test-reference";
let status="pending_payment",creates=0,pays=0,withMockPin=false;
const booking=()=>({...(withMockPin?{gateway:"mock"}:{}),booking_reference:reference,booking_code:"OPL-TEST-1234",product_type:"day_use",status,total:"500.00",currency:"EGP",guests:2,payment_expires_at:new Date(Date.now()+900000).toISOString(),hold_expires_at:null,tickets:status==="confirmed"?[{ticket_code:"TICKET-TEST",type:"day_use",title:"Day",valid_from:"2026-12-01",valid_to:"2026-12-01"}]:[]});
try{
 for(const locale of ["en","ar"]){
  status="pending_payment";withMockPin=false;
  const context=await browser.newContext({viewport:{width:390,height:844}});
  const page=await context.newPage();
  await page.route(api+"/mock-payment",route=>route.fulfill({status:200,contentType:"text/html",body:"<html><body>Mock payment</body></html>"}));
  await page.route(url=>url.href.startsWith(api+"/api/v1/")||url.href===base+"/api/booking/create"||url.href.startsWith(base+"/api/booking/pay/"),async route=>{
    const req=route.request(),url=new URL(req.url());
    const headers={"access-control-allow-origin":"*","access-control-allow-headers":"content-type,accept,accept-language","access-control-allow-methods":"GET,POST,OPTIONS"};
    if(req.method()==="OPTIONS"){await route.fulfill({status:204,headers});return;}
    let data;
    if(url.pathname==="/api/v1/day-use")data=[day];
    else if(url.pathname==="/api/v1/accommodations")data=[stay];
    else if(url.pathname==="/api/v1/accommodations/"+stay.slug_en)data=stay;
    else if(url.pathname==="/api/booking/create"&&req.method()==="POST"){
      const body=req.postDataJSON();
      assert.equal(body.product_type,"day_use");assert.equal(body.day_use_product_id,1);assert.equal(body.guests,2);creates++;data=booking();
    }else if(url.pathname==="/api/v1/bookings/"+reference)data=booking();
    else if(url.pathname==="/api/booking/pay/"+reference&&req.method()==="POST"){assert.deepEqual(req.postDataJSON(),{gateway:"mock"});pays++;status="paid";data={payment_url:api+"/mock-payment"};}
    else {await route.fulfill({status:404,headers,json:{success:false,message:"not found"}});return;}
    await route.fulfill({status:200,headers,json:{success:true,message:"ok",data}});
  });
  await page.goto(base+"/"+locale);
  await page.locator(".premium-booking-form").waitFor();
  assert.equal(await page.locator(".premium-header-cta").getAttribute("href"),"#booking");
  assert.equal(await page.locator(".opal-stay-dock").getAttribute("href"),"#booking");
  await page.getByRole("link",{name:locale==="ar"?"بوابة شركات السياحة":"Travel agency portal",exact:true}).waitFor();
  await page.goto(base+"/"+locale+"/experiences/day-use/"+day.slug);
  await page.getByRole("heading",{name:locale==="ar"?day.name_ar:day.name_en,exact:true}).waitFor();
  await page.screenshot({path:artifacts+"/product-"+locale+".png",fullPage:true,animations:"disabled"});
  await page.getByRole("link",{name:locale==="ar"?"احجز التجربة":"Book this experience"}).click();
  await page.waitForURL("**/booking?*");
  await page.locator('select').filter({has:page.locator('option[value="1"]')}).waitFor();
  assert.equal(await page.locator('select').first().inputValue(),"1");
  const dayEstimate=page.locator("[data-day-estimate]");
  await dayEstimate.waitFor();
  assert.match(await dayEstimate.innerText(),/500\.00/);
  await page.getByRole("button",{name:locale==="ar"?"زيادة عدد الضيوف":"Increase Guests",exact:true}).click();
  assert.match(await dayEstimate.innerText(),/750\.00/);
  await page.getByRole("button",{name:locale==="ar"?"تقليل عدد الضيوف":"Decrease Guests",exact:true}).click();
  assert.match(await dayEstimate.innerText(),/500\.00/);
  assert.equal(await page.locator(".opal-pool-recovery").isVisible(),false);
  const manage=page.getByRole("button",{name:locale==="ar"?/تعديل الضيوف/:/Manage guests/});
  const sheet=page.locator(".opal-guest-sheet");
  const draftCount=sheet.locator('input[type="number"]');
  const apply=sheet.getByRole("button",{name:locale==="ar"?/اعتماد عدد الضيوف/:/Apply guest selection/});
  await manage.click();await sheet.waitFor();
  await draftCount.fill("3");
  assert.match(await dayEstimate.innerText(),/500\.00/,"Draft must not alter committed price");
  await page.keyboard.press("Escape");await sheet.waitFor({state:"detached"});
  assert.equal(await manage.evaluate(el=>document.activeElement===el),true);
  await manage.click();await sheet.waitFor();assert.equal(await draftCount.inputValue(),"2");
  await draftCount.fill("0");assert.equal(await apply.isDisabled(),true);
  await draftCount.fill("3");await apply.click();await sheet.waitFor({state:"detached"});
  assert.match(await dayEstimate.innerText(),/750\.00/);
  await manage.click();await sheet.waitFor();await draftCount.fill("2");
  for(const width of [1440,768,390,320]){
    await page.setViewportSize({width,height:844});
    const rect=await sheet.boundingBox();assert.ok(rect&&rect.x>=-1&&rect.x+rect.width<=width+1);
    assert.equal(await sheet.evaluate(el=>el.scrollWidth>el.clientWidth),false);
    await page.screenshot({path:artifacts+"/guest-sheet-v2-"+locale+"-"+width+".png",animations:"disabled"});
  }
  await apply.click();await sheet.waitFor({state:"detached"});
  await page.setViewportSize({width:390,height:844});
  assert.match(await dayEstimate.innerText(),/500\.00/);
  await page.locator('input[name="guest_name"]').fill("Test Guest");
  await page.locator('input[name="guest_email"]').fill("guest@example.invalid");
  await page.locator('input[name="guest_phone"]').fill("+201000000000");
  await page.getByRole("button",{name:locale==="ar"?"إنشاء الحجز ومراجعة الإجمالي":"Create booking & review total"}).click();
  await page.locator('.opal-pool-status[data-tone="waiting"]').waitFor();
  await page.getByRole("button",{name:locale==="ar"?"المتابعة للدفع":"Continue to payment"}).waitFor();
  // Exercise the payment POST and external navigation. The isolated gateway
  // returns a forged confirmed flag, but API state is still paid.
  for(const width of [1440,768,390,320]){
    await page.setViewportSize({width,height:844});
    await page.evaluate(()=>window.scrollTo(0,0));
    assert.equal(await page.locator(".opal-reservation-header .opal-book-lang").isVisible(),true,"Language switch "+locale+" "+width);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,"checkout overflow "+locale+" "+width);
    if(width<=760){
      const payment=await page.locator(".opal-res-payment").boundingBox(),details=await page.locator(".opal-res-review").boundingBox();
      assert.ok(payment&&details&&payment.y<details.y,"Payment must precede details on mobile");
    }
    await page.screenshot({path:artifacts+"/checkout-v2-"+locale+"-"+width+".png",fullPage:true,animations:"disabled"});
  }
  await page.setViewportSize({width:390,height:844});
  await page.screenshot({path:artifacts+"/payment-pending-"+locale+".png",fullPage:true,animations:"disabled"});
  await page.getByRole("button",{name:locale==="ar"?"المتابعة للدفع":"Continue to payment"}).click();
  await page.waitForURL(api+"/mock-payment");
  await page.goto(base+"/"+locale+"/booking/return?success=true&status=confirmed");
  await page.waitForURL("**/booking?reference=*");
  await page.getByRole("heading",{name:locale==="ar"?"جارٍ التحقق من الدفع":"Payment verification"}).waitFor();
  assert.equal(await page.locator(".opal-pool-pass").count(),0);
  status="confirmed";
  await page.getByRole("button",{name:locale==="ar"?"تحديث الحالة":"Refresh status"}).click();
  await page.locator(".opal-pool-pass svg").waitFor();
  assert.equal(await page.locator(".opal-pool-pass").count(),1);
  for(const width of [1440,768,390,320]){
    await page.setViewportSize({width,height:844});
    await page.evaluate(()=>window.scrollTo(0,0));
    assert.equal(await page.locator(".opal-reservation-header .opal-book-lang").isVisible(),true,"Language switch "+locale+" "+width);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,"confirmation overflow "+locale+" "+width);
    await page.screenshot({path:artifacts+"/confirmation-v2-"+locale+"-"+width+".png",fullPage:true,animations:"disabled"});
  }
  await page.setViewportSize({width:390,height:844});
  await page.screenshot({path:artifacts+"/booking-pass-"+locale+".png",fullPage:true,animations:"disabled"});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.reload();
  await page.locator(".opal-pool-pass svg").waitFor();
  withMockPin=true;
  await page.getByRole("button",{name:locale==="ar"?"تحديث الحالة":"Refresh status"}).click();
  await page.locator(".opal-res-mock-pass").waitFor();
  assert.equal(await page.locator(".opal-pool-pass svg").count(),0);
  assert.equal(await page.getByRole("heading",{name:locale==="ar"?"تم تأكيد الحجز التجريبي":"Test reservation confirmed",exact:true}).count(),1);
  assert.equal(await page.locator(".opal-res-facts").getByText("OPL-TEST-1234",{exact:true}).count(),0);
  for(const width of [1440,768,390,320]){
    await page.setViewportSize({width,height:844});
    await page.evaluate(()=>window.scrollTo(0,0));
    assert.equal(await page.locator(".opal-reservation-header .opal-book-lang").isVisible(),true,"Language switch "+locale+" "+width);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    await page.screenshot({path:artifacts+"/mock-confirmation-v2-"+locale+"-"+width+".png",fullPage:true,animations:"disabled"});
  }
  await page.setViewportSize({width:390,height:844});
  withMockPin=false;
  status="failed";
  await page.getByRole("button",{name:locale==="ar"?"تحديث الحالة":"Refresh status"}).click();
  await page.locator('.opal-pool-status[data-tone="error"]').waitFor();
  assert.equal(await page.locator(".opal-pool-pass").count(),0);
  await context.close();
 }
 assert.equal(creates,2);assert.equal(pays,2);
 // Separate public overnight journey: confirm automatic payload and prove
 // a duplicate physical unit cannot be submitted in manual mode.
 for(const locale of ["en","ar"]){
  const context=await browser.newContext({viewport:{width:390,height:844}});
  const page=await context.newPage(),t=(en,ar)=>locale==="ar"?ar:en;
  let posted=0;
  const window=futureWindow();
  const bubbles=[20,21].map(id=>({id,code:"B"+id,accommodation_type_id:stay.id,status:"available"}));
  await page.route(url=>url.href.startsWith(api+"/api/v1/")||url.href===base+"/api/booking/create"||url.href.startsWith(base+"/api/booking/pay/"),async route=>{
   const req=route.request(),url=new URL(req.url());
   const headers={"access-control-allow-origin":"*","access-control-allow-headers":"content-type,accept,accept-language","access-control-allow-methods":"GET,POST,OPTIONS"};
   if(req.method()==="OPTIONS"){await route.fulfill({status:204,headers});return;}
   let data;
   if(url.pathname==="/api/v1/day-use")data=[day];
   else if(url.pathname==="/api/v1/accommodations")data=[stay];
   else if(url.pathname==="/api/v1/accommodations/"+stay.slug_en+"/availability"){
    assert.equal(url.searchParams.get("check_in"),window.check_in);assert.equal(url.searchParams.get("check_out"),window.check_out);
    data={availability:true,available_bubbles:2,price_per_night:"700.00",total_estimate:"700.00",currency:"EGP",bubbles};
   }else if(url.pathname==="/api/booking/create"&&req.method()==="POST"){
    const body=req.postDataJSON();assert.equal(body.product_type,"bubble_stay");assert.equal(body.guests,3);assert.equal(body.random_assignment,locale==="en");
    assert.deepEqual(body.bubbles,[{accommodation_type_id:2,bubble_id:locale==="en"?null:20,guests:2},{accommodation_type_id:2,bubble_id:null,guests:1}]);
    assert.equal(body.check_in,window.check_in);assert.equal(body.check_out,window.check_out);posted++;
    data={...booking(),status:"pending_payment",product_type:"bubble_stay",guests:3,total:"1400.00"};
   }else if(url.pathname==="/api/v1/bookings/"+reference)data={...booking(),status:"pending_payment",product_type:"bubble_stay",guests:3,total:"1400.00"};
   else{await route.fulfill({status:404,headers,json:{success:false}});return;}
   await route.fulfill({status:200,headers,json:{success:true,data}});
  });
  await page.goto(base+"/"+locale+"/booking?"+new URLSearchParams({product:"bubble_stay",slug:stay.slug_en,checkin:window.check_in,checkout:window.check_out,adults:"2"}));
  await page.getByLabel(t("Accommodation","نوع الإقامة"),{exact:true}).waitFor();
  const roomMap=page.getByRole("link",{name:t(/Choose on hotel map/,/اختر من مخطط الفندق/)});
  assert.match(await roomMap.getAttribute("href"),/party=2/);
  await page.getByRole("button",{name:t("Increase Guests in this room","زيادة ضيوف الغرفة"),exact:true}).waitFor();
  assert.equal(await page.getByRole("button",{name:t("Increase Guests in this room","زيادة ضيوف الغرفة"),exact:true}).isDisabled(),true);
  const roomSheet=page.locator(".opal-guest-sheet");
  await page.getByRole("button",{name:t(/Manage guests/,/تعديل الضيوف/)}).click();
  await roomSheet.waitFor();
  await roomSheet.locator('input[type="number"]').fill("3");
  assert.equal(await roomSheet.getByRole("button",{name:t(/Apply guest selection/,/اعتماد عدد الضيوف/)}).isDisabled(),true,"Room capacity cannot be exceeded");
  await page.keyboard.press("Escape");
  await roomSheet.waitFor({state:"detached"});
  await page.getByRole("button",{name:t("+ Add another room","+ إضافة غرفة أخرى"),exact:true}).click();
  await page.getByLabel(t("Automatically assign all units","اختيار كل الوحدات تلقائيًا")).uncheck();
  const physical=page.getByLabel(t("Choose physical unit","اختر الوحدة الفعلية"),{exact:true});
  await physical.first().selectOption("20");
  await physical.nth(1).waitFor();
  assert.equal(await physical.nth(1).locator('option[value="20"]').isDisabled(),true);
  await physical.nth(1).selectOption("21");
  if(locale==="en")await page.getByLabel(t("Automatically assign all units","اختيار كل الوحدات تلقائيًا")).check();
  else await physical.nth(1).selectOption("");
  await page.locator('input[name="guest_name"]').fill("Test Guest");
  await page.locator('input[name="guest_email"]').fill("guest@example.invalid");
  await page.locator('input[name="guest_phone"]').fill("+201000000000");
  for(const width of [1440,768,390,320]){
    await page.setViewportSize({width,height:844});
    await page.evaluate(()=>window.scrollTo(0,0));
    assert.equal(await page.locator(".opal-reservation-header .opal-book-lang").isVisible(),true,"Language switch "+locale+" "+width);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,"selection overflow "+locale+" "+width);
    await page.screenshot({path:artifacts+"/selection-v2-"+locale+"-"+width+".png",fullPage:true,animations:"disabled"});
  }
  await page.setViewportSize({width:390,height:844});
  await page.screenshot({path:artifacts+"/overnight-units-"+locale+".png",fullPage:true,animations:"disabled"});
  await page.getByRole("button",{name:t("Create booking & review total","إنشاء الحجز ومراجعة الإجمالي"),exact:true}).click();
  await page.getByRole("heading",{name:t("Complete your payment","أكمل الدفع"),exact:true}).waitFor();
  assert.equal(posted,1);
  await context.close();
 }
 // Exact-room map handoff, including a race where the selected room disappears before POST.
 for(const locale of ["en","ar"]){
  const context=await browser.newContext({viewport:{width:390,height:844}});
  const page=await context.newPage(),t=(en,ar)=>locale==="ar"?ar:en;
  const window=futureWindow(),unit={id:901,code:"R-01",accommodation_type_id:stay.id,status:"available"};
  const other={id:902,code:"R-02",accommodation_type_id:stay.id,status:"available"};
  const product={...stay,bubbles_count:2,bubbles:[unit,other]};
  let removed=false,posted=0,checks=0;
  await page.route(url=>url.href.startsWith(api+"/api/v1/")||url.href===base+"/api/booking/create"||url.href.startsWith(base+"/api/booking/pay/"),async route=>{
   const req=route.request(),url=new URL(req.url());
   const headers={"access-control-allow-origin":"*","access-control-allow-headers":"content-type,accept,accept-language","access-control-allow-methods":"GET,POST,OPTIONS"};
   if(req.method()==="OPTIONS"){await route.fulfill({status:204,headers});return;}
   let data;
   if(url.pathname==="/api/v1/day-use")data=[day];
   else if(url.pathname==="/api/v1/accommodations")data=[product];
   else if(url.pathname==="/api/v1/accommodations/"+stay.slug_en+"/availability"){
    checks++;
    // The map automatically requests the default stay before dates are edited.
    if(url.searchParams.get("check_in")!==window.check_in||url.searchParams.get("check_out")!==window.check_out||!["1","2"].includes(url.searchParams.get("guests"))){await route.fulfill({status:200,headers,json:{success:true,data:{availability:false,available_bubbles:0,price_per_night:"700.00",total_estimate:"700.00",currency:"EGP",bubbles:[]}}});return;}
    data={availability:true,available_bubbles:removed?1:2,price_per_night:"700.00",total_estimate:"700.00",currency:"EGP",bubbles:removed?[other]:[unit,other]};
   }else if(url.pathname==="/api/booking/create"&&req.method()==="POST"){
    assert.equal(removed,false,"Never post a booking when the exact room is unavailable");
    const body=req.postDataJSON();
    assert.equal(body.random_assignment,false);
    assert.deepEqual(body.bubbles,[{accommodation_type_id:stay.id,bubble_id:901,guests:2}]);
    assert.equal(body.check_in,window.check_in);assert.equal(body.check_out,window.check_out);
    posted++;data={...booking(),status:"pending_payment",product_type:"bubble_stay"};
   }else if(url.pathname==="/api/v1/bookings/"+reference)data={...booking(),status:"pending_payment",product_type:"bubble_stay"};
   else{await route.fulfill({status:404,headers,json:{success:false}});return;}
   await route.fulfill({status:200,headers,json:{success:true,data}});
  });
  await Promise.all([
   page.waitForResponse(r=>r.url()===api+"/api/v1/accommodations"&&r.status()===200),
   page.goto(base+"/"+locale+"/rooms-map?type=single")
  ]);
  // Exercise the same controls the guest uses.
  await page.waitForFunction(()=>Boolean(document.querySelector('input[name="checkin"]')?.value));
  await chooseRoomMapDates(page,locale,window.check_in,window.check_out);
  await page.locator('[data-room-number="1"][data-room-status="available"]').click();
  assert.equal(await page.locator("[data-guest-count]").innerText(),"1");
  await page.locator("[data-party-size]").fill("2");
  await page.getByRole("button",{name:t("Add guest to room 1","زيادة ضيوف غرفة 1"),exact:true}).click();
  assert.equal(await page.locator("[data-guest-count]").innerText(),"2");
  await page.getByRole("button",{name:t("Continue to review","متابعة للمراجعة"),exact:true}).click();
  await page.locator('[data-guided-step="3"] [data-room-estimate]').waitFor();
  await page.getByRole("link",{name:t(/Continue with room 1/,/تابع حجز الغرفة 1/)}).click();
  await page.locator('[data-exact-room="1"]').waitFor();
  assert.equal(new URL(page.url()).searchParams.get("unitId"),"901");
  assert.equal(await page.locator(".opal-pool-assignment").count(),0);
  assert.equal(await page.getByLabel(t("Accommodation","نوع الإقامة"),{exact:true}).isDisabled(),true);
  const submit=page.getByRole("button",{name:t("Create booking & review total","إنشاء الحجز ومراجعة الإجمالي"),exact:true});
  for(const [name,value] of [["guest_name","Test Guest"],["guest_email","guest@example.invalid"],["guest_phone","+201000000000"]])await page.locator('input[name="'+name+'"]').fill(value);
  await page.waitForFunction(()=>!document.querySelector('button[type="submit"].opal-book-primary')?.disabled);
  removed=true;
  await submit.click();
  await page.getByRole("alert").filter({hasText:t("This room is no longer available.","الغرفة لم تعد متاحة.")}).waitFor();
  assert.equal(posted,0);
  const bookingUrl=page.url();
  removed=false;
  await page.goto(bookingUrl);
  await page.locator('[data-exact-room="1"]').waitFor();
  for(const [name,value] of [["guest_name","Test Guest"],["guest_email","guest@example.invalid"],["guest_phone","+201000000000"]])await page.locator('input[name="'+name+'"]').fill(value);
  await submit.click();
  await page.getByRole("heading",{name:t("Complete your payment","أكمل الدفع"),exact:true}).waitFor();
  assert.equal(posted,1);assert.ok(checks>=5);
  await context.close();
 }
 // Multi-room map -> checkout: preserve independent guest counts and exact IDs.
 for(const locale of ["en","ar"]){
  const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage(),t=(en,ar)=>locale==="ar"?ar:en;
  const dates=futureWindow(),a={id:901,code:"R-01",accommodation_type_id:stay.id,status:"active"},b={id:903,code:"R-03",accommodation_type_id:3,status:"active"};
  const products=[{...stay,bubbles:[a],bubbles_count:1},{...stay,id:3,slug_en:"double-room",name_en:"Double Room",name_ar:"غرفة مزدوجة",max_guests:4,bubbles:[b],bubbles_count:1}];
  let removed=false,posted=0;
  await page.route(url=>url.href.startsWith(api+"/api/v1/")||url.href===base+"/api/booking/create"||url.href.startsWith(base+"/api/booking/pay/"),async route=>{
   const req=route.request(),url=new URL(req.url()),headers={"access-control-allow-origin":"*","access-control-allow-headers":"content-type,accept,accept-language","access-control-allow-methods":"GET,POST,OPTIONS"};
   if(req.method()==="OPTIONS"){await route.fulfill({status:204,headers});return;}
   let data;
   if(url.pathname==="/api/v1/day-use")data=[day];
   else if(url.pathname==="/api/v1/accommodations")data=products;
   else if(products.some(p=>url.pathname==="/api/v1/accommodations/"+p.slug_en+"/availability")){
    const p=products.find(p=>url.pathname==="/api/v1/accommodations/"+p.slug_en+"/availability"),count=Number(url.searchParams.get("guests"));
    const available=removed&&p.id===3?[]:p.bubbles;
    data={availability:available.length>0,available_bubbles:available.length,bubbles:available,price_per_night:"700.00",total_estimate:(count*700).toFixed(2),currency:"EGP"};
   }else if(url.pathname==="/api/booking/create"&&req.method()==="POST"){
    assert.equal(removed,false);
    const body=req.postDataJSON();assert.equal(body.random_assignment,false);assert.equal(body.guests,3);
    assert.equal(body.check_in,dates.check_in);assert.equal(body.check_out,dates.check_out);
    assert.deepEqual(body.bubbles,[{accommodation_type_id:stay.id,bubble_id:a.id,guests:1},{accommodation_type_id:3,bubble_id:b.id,guests:2}]);
    posted++;data={...booking(),status:"pending_payment",product_type:"bubble_stay",guests:3,total:"2100.00"};
   }else if(url.pathname==="/api/v1/bookings/"+reference)data={...booking(),status:"pending_payment",product_type:"bubble_stay",guests:3,total:"2100.00"};
   else{await route.fulfill({status:404,headers,json:{success:false}});return;}
   await route.fulfill({status:200,headers,json:{success:true,data}});
  });
  await page.goto(base+"/"+locale+"/rooms-map?type=single");
  await page.waitForFunction(()=>Boolean(document.querySelector('input[name="checkin"]')?.value));
  await chooseRoomMapDates(page,locale,dates.check_in,dates.check_out);
  await page.locator('[data-room-number="1"][data-room-status="available"]').click();
  await page.locator("[data-party-size]").fill("3");
  await page.locator('[data-room-number="3"][data-room-status="available"]').click();
  await page.waitForFunction(()=>document.querySelector("footer")?.textContent?.includes("2100.00"));
  assert.equal(await page.locator("[data-guest-count]").innerText(),"3");
  await page.getByRole("button",{name:t("Continue to review","متابعة للمراجعة"),exact:true}).click();
  await page.getByRole("link",{name:t("Continue with rooms (2)","تابع حجز الغرف (2)"),exact:true}).click();
  await page.locator('[data-cart-room="1"]').waitFor();await page.locator('[data-cart-room="3"]').waitFor();
  assert.equal(new URL(page.url()).searchParams.get("rooms"),"1:901:1,3:903:2");
  await page.locator("[data-cart-total]").waitFor();
  assert.match(await page.locator("[data-cart-total]").innerText(),/2100\.00/);
  // Explicit return-to-map restores all room numbers, occupancy and dates, then re-quotes.
  await page.getByRole("link",{name:t("Return to room layout","العودة للمخطط"),exact:true}).click();
  await page.locator('[data-room-number="1"][aria-pressed="true"]').waitFor();
  await page.locator('[data-room-number="3"][aria-pressed="true"]').waitFor();
  assert.equal(await page.locator("[data-guest-count]").innerText(),"3");
  await page.waitForFunction(d=>document.querySelector('input[name="checkin"]')?.value===d.check_in&&document.querySelector('input[name="checkout"]')?.value===d.check_out,dates);
  await page.waitForFunction(()=>document.querySelector("footer")?.textContent?.includes("2100.00"));
  await page.getByRole("button",{name:t("Continue to review","متابعة للمراجعة"),exact:true}).click();
  await page.getByRole("link",{name:t("Continue with rooms (2)","تابع حجز الغرف (2)"),exact:true}).click();
  await page.locator("[data-cart-total]").waitFor();

  const submit=page.getByRole("button",{name:t("Create booking & review total","إنشاء الحجز ومراجعة الإجمالي"),exact:true});
  const fill=async()=>{for(const [name,value] of [["guest_name","Test Guest"],["guest_email","guest@example.invalid"],["guest_phone","+201000000000"]])await page.locator('input[name="'+name+'"]').fill(value);};
  await fill();removed=true;await submit.click();
  await page.getByRole("alert").filter({hasText:t("Room availability changed","تغير توافر الغرف")}).waitFor();
  assert.equal(posted,0);
  removed=false;await page.reload();await page.locator("[data-cart-total]").waitFor();await fill();await submit.click();
  await page.getByRole("heading",{name:t("Complete your payment","أكمل الدفع"),exact:true}).waitFor();assert.equal(posted,1);
  await context.close();
 }
 // A reference lookup from the generic booking page must use the actual product.
 for(const locale of ["en","ar"]){
  const context=await browser.newContext({viewport:{width:390,height:844}});
  const page=await context.newPage();
  const eventRef="isolated-unified-event-reference";
  await page.route(url=>url.href.startsWith(api+"/api/v1/")||url.href===base+"/api/booking/create"||url.href.startsWith(base+"/api/booking/pay/"),async route=>{
   const req=route.request(),url=new URL(req.url());
   const headers={"access-control-allow-origin":"*","access-control-allow-headers":"content-type,accept,accept-language","access-control-allow-methods":"GET,POST,OPTIONS"};
   if(req.method()==="OPTIONS"){await route.fulfill({status:204,headers});return;}
   assert.equal(req.method(),"GET","Reference recovery must never create or pay for a booking");
   let data;
   if(url.pathname==="/api/v1/day-use")data=[day];
   else if(url.pathname==="/api/v1/accommodations")data=[stay];
   else if(url.pathname==="/api/v1/bookings/"+eventRef)data={...booking(),booking_reference:eventRef,product_type:"event",status:"confirmed",requires_payment:false,zero_total_confirmed:true,total:"0.00",ticket_fulfillment_status:"completed",event_booking_items:[],visit_date:"2026-12-25"};
   else{await route.fulfill({status:404,headers,json:{success:false}});return;}
   await route.fulfill({status:200,headers,json:{success:true,data}});
  });
  await page.goto(base+"/"+locale+"/booking");
  await page.getByRole("button",{name:locale==="ar"?/لديك حجز سابق/:/Already booked/}).click();
  await page.locator(".opal-pool-recovery input").fill(eventRef);
  await page.locator(".opal-pool-recovery button[type=submit]").click();
  await page.waitForURL("**/booking/status?reference="+eventRef);
  await page.getByRole("heading",{name:locale==="ar"?"تم تأكيد الحجز":"Booking confirmed",exact:true}).waitFor();
  assert.equal(await page.getByRole("img",{name:locale==="ar"?"رمز الحجز لموظفي الفندق":"Booking QR code for hotel staff"}).count(),0);
  await context.close();
 }
 console.log("Poolside isolated bilingual detail / booking / status flow passed");
}finally{await browser.close();}
