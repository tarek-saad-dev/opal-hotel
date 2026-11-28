import assert from "node:assert/strict";
import { chromium } from "playwright";
const base="http://127.0.0.1:3002",api="http://127.0.0.1:8000";
const room={id:15,slug_en:"opal-garden-room",slug_ar:"غرفة-الحديقة",name_en:"Fixture Garden Room",name_ar:"غرفة الحديقة التجريبية",description_en:"Test room",description_ar:"غرفة اختبار",max_guests:2,price_per_night:"850.00",currency:"EGP",is_active:true,bubbles_count:19};
const browser=await chromium.launch({headless:true});
try{
 for(const locale of ["en","ar"]){
  const ar=locale==="ar",context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage();
  let empty=false,requests=0;
  await page.route(api+"/api/v1/**",async route=>{
   assert.equal(route.request().method(),"GET","Closed catalog must not make booking writes");
   requests++;
   const path=new URL(route.request().url()).pathname;
   const data=path.endsWith("/day-use")?[]:path.endsWith("/accommodations")?(empty?[]:[room]):room;
   await route.fulfill({status:200,headers:{"access-control-allow-origin":"*"},json:{success:true,data}});
  });
  await page.goto(base+"/"+locale);
  const section=page.locator("#rooms");
  await section.getByRole("link",{name:ar?room.name_ar:room.name_en,exact:true}).waitFor();
  assert.match(await section.innerText(),/19/);
  assert.doesNotMatch(await section.innerText(),/40 rooms|40 غرفة/);
  assert.equal(await section.getByRole("link",{name:ar?"احجز الآن":"Book now"}).count(),0);
  await section.getByRole("link",{name:ar?room.name_ar:room.name_en,exact:true}).click();
  await page.getByRole("heading",{name:ar?room.name_ar:room.name_en,exact:true}).waitFor();
  assert.equal(await page.getByRole("link",{name:ar?"احجز التجربة":"Book this experience"}).count(),0);
  await page.goto(base+"/"+locale+"/booking");
  await page.getByRole("heading",{name:ar?"الحجز الإلكتروني غير متاح حاليًا":"Online booking is temporarily unavailable"}).waitFor();
  empty=true;
  await page.goto(base+"/"+locale);
  await section.getByText(ar?"لا توجد تجارب متاحة حاليًا.":"No experiences available right now.").first().waitFor();
  assert.doesNotMatch(await section.innerText(),/40 rooms|40 غرفة|19 rooms in the current catalog/);
  assert.ok(requests>=5);
  await context.close();
 }
 console.log("READONLY CATALOG EN/AR PASS");
}finally{await browser.close();}
