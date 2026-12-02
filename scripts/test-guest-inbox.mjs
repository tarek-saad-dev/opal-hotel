import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {once} from "node:events";
import {chromium} from "playwright";
const base="http://127.0.0.1:3003";
const root=await mkdtemp(join(tmpdir(),"opal-inbox-integration-"));
const password="fixture-password-not-production";
let child,browser;
try{
 child=spawn(process.execPath,["node_modules/next/dist/bin/next","start","-H","127.0.0.1","-p","3003"],{env:{...process.env,OPAL_CMS_DATA_DIR:root,OPAL_CMS_ADMIN_PASSWORD:password,OPAL_CMS_SESSION_SECRET:"fixture-inbox-secret-not-production-0123456789",OPAL_CMS_PUBLIC_ORIGIN:base,OPAL_BOOKING_ENABLED:"false",OPAL_AGENCY_ENABLED:"false",OPAL_BOOKING_MAINTENANCE:"false",OPAL_CATALOG_ENABLED:"false"},stdio:"inherit"});
 let ready=false;
 for(let i=0;i<60;i++){if(child.exitCode!==null)throw Error("Fixture server stopped");try{if((await fetch(base+"/api/admin/cms/session")).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,500));}
 assert.ok(ready);
 const request=(url,method,body,headers={})=>fetch(base+url,{method,headers:{Origin:base,"Content-Type":"application/json",...headers},body:body===undefined?undefined:JSON.stringify(body)});
 const contact={locale:"en",name:"Fixture Contact",email:"contact@example.invalid",subject:"group_booking",message:"Please send group rates."};
 assert.equal((await request("/api/admin/cms/inbox","POST",{kind:"contact"})).status,401);
 assert.equal((await request("/api/admin/cms/inbox","PATCH",{id:"missing",status:"read"})).status,401);
 assert.equal((await request("/api/guest-inbox/contact","POST",contact,{Origin:"https://wrong.invalid"})).status,403);
 assert.equal((await request("/api/guest-inbox/contact","POST",{...contact,message:""})).status,422);
 assert.equal((await request("/api/guest-inbox/contact","POST",{...contact,message:"a".repeat(17000)})).status,413);
 assert.equal((await fetch(base+"/api/guest-inbox/contact")).status,405);
 const login=await request("/api/admin/cms/login","POST",{password});
 assert.equal(login.status,200);
 const cookie=login.headers.get("set-cookie").split(";")[0];
 const headers={Cookie:cookie};
 assert.equal((await request("/api/admin/cms/inbox","POST",{kind:"contact"},{...headers,Origin:"https://wrong.invalid"})).status,403);
 const response=await request("/api/guest-inbox/contact","POST",contact);
 assert.equal(response.status,201);
 const receipt=await response.json();
 assert.deepEqual(Object.keys(receipt),["reference"]);
 assert.equal((await (await request("/api/guest-inbox/contact","POST",contact)).json()).reference,receipt.reference);
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext({viewport:{width:390,height:844}});
 // Secure cookie from actual login; loopback is a potentially trustworthy origin.
 await context.addCookies([{name:cookie.split("=")[0],value:cookie.slice(cookie.indexOf("=")+1),url:base,secure:true,httpOnly:true,sameSite:"Strict"}]);
 const page=await context.newPage();
 await page.goto(base+"/ar");
 await page.locator('input[name="reviewName"]').fill("ضيف اختبار");
 await page.locator('input[name="reviewEmail"]').fill("review@example.invalid");
 await page.locator('label:has(input[name="rating"][value="9"])').click();
 await page.locator('textarea[name="reviewStory"]').fill("تجربة اختبار جميلة");
 const [submitted]=await Promise.all([
  page.waitForResponse(r=>new URL(r.url()).pathname==="/api/guest-inbox/review"&&r.request().method()==="POST"),
  page.getByRole("button",{name:"أرسل التقييم",exact:true}).click()
 ]);
 assert.equal(submitted.status(),201);
 await page.goto(base+"/admin");
 await page.getByRole("button",{name:/الرسائل والتقييمات/}).click();
 await page.getByRole("button",{name:/Fixture Contact/}).click();
 await page.locator(".opal-inbox-detail").getByText(contact.message,{exact:true}).waitFor();
 await page.locator('[data-inbox-status="read"]').waitFor();
 const [updated]=await Promise.all([
  page.waitForResponse(r=>new URL(r.url()).pathname==="/api/admin/cms/inbox"&&r.request().method()==="PATCH"&&r.request().postDataJSON()?.status==="resolved"),
  page.locator('[data-inbox-set-status="resolved"]').click()
 ]);
 assert.equal(updated.status(),200);
 await page.locator('[data-inbox-status="resolved"]').waitFor();
 const state=await request("/api/admin/cms/inbox","POST",{kind:"contact",status:"all",search:"group rates"},headers);
 assert.equal(state.status,200);
 assert.match(state.headers.get("cache-control"),/no-store/);
 const results=await state.json();assert.equal(results.total,1);assert.equal(results.entries[0].status,"resolved");
 await page.getByRole("button",{name:/تقييمات الضيوف/}).click();
 await page.getByRole("button",{name:/ضيف اختبار/}).click();
 await page.getByText("تجربة اختبار جميلة",{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await page.reload();
 await page.getByRole("button",{name:/الرسائل والتقييمات/}).click();
 await page.getByRole("button",{name:/Fixture Contact/}).click();
 await page.locator('[data-inbox-status="resolved"]').waitFor();
 console.log("Guest inbox route, privacy, owner UI and SQLite persistence checks passed.");
}finally{
 if(browser)await browser.close();
 if(child&&child.exitCode===null){const done=once(child,"exit");child.kill("SIGTERM");await done;}
 await rm(root,{recursive:true,force:true});
}
