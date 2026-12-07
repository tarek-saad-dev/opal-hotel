import assert from "node:assert/strict";
import {chromium} from "playwright";
import fs from "node:fs/promises";
import path from "node:path";

const origin=process.env.OPAL_PREVIEW_URL||"http://127.0.0.1:3000";
assert.match(origin,/^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?$/);
const out=path.resolve("artifacts/frontend-preview/homepage-motion");
await fs.mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true});
const results=[];
try{
 for(const locale of ["en","ar"]){
  for(const width of [1440,768,390,320]){
   const height=width<500?740:900;
   const context=await browser.newContext({viewport:{width,height},reducedMotion:"no-preference",deviceScaleFactor:1});
   const page=await context.newPage();
   try{
    const errors=[];page.on("pageerror",e=>errors.push(String(e.message)));
    await page.goto(origin+"/"+locale,{waitUntil:"domcontentloaded"});
    const main=page.locator(".opal-motion-home"),bridge=main.locator('[data-opal-motion-bridge="stay"]');
    const track=bridge.locator(".opal-motion-bridge-track");
    await page.waitForFunction(()=>document.querySelector(".opal-motion-home")?.getAttribute("data-opal-motion")==="full");
    assert.equal(await main.locator("[data-opal-motion-bridge]").count(),2);
    assert.equal(await bridge.getAttribute("aria-hidden"),"true");
    assert.equal(await bridge.getAttribute("dir"),locale==="ar"?"rtl":"ltr");
    await page.evaluate(async()=>{await document.fonts.ready;});
    const scrollAt=async(fraction)=>{
      await bridge.evaluate((el,f)=>window.scrollTo({top:scrollY+el.getBoundingClientRect().top-innerHeight*f,behavior:"instant"}),fraction);
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))));
    };
    const readX=()=>track.evaluate(el=>new DOMMatrixReadOnly(getComputedStyle(el).transform).m41);
    await scrollAt(.72);
    await page.waitForFunction(()=>document.querySelector('[data-opal-motion-bridge="stay"]')?.style.getPropertyValue("--opal-bridge-x")!=="");
    const first=await readX();
    await scrollAt(.22);
    const second=await readX();
    assert.ok((locale==="ar"?first-second:second-first)>5,JSON.stringify({locale,width,first,second}));
    await page.screenshot({path:path.join(out,"bridge-"+locale+"-"+width+".png")});
    await scrollAt(.72);
    const reversed=await readX();
    assert.ok(Math.abs(reversed-first)<4,JSON.stringify({first,reversed}));
    const progress=await main.locator(".opal-scroll-progress").evaluate(el=>new DOMMatrixReadOnly(getComputedStyle(el).transform).a);
    assert.ok(progress>0&&progress<1);
    // Verify section-specific, reversible viewport choreography. Decoration must
    // never become a hit target or participate in accessibility semantics.
    const art=page.locator('[data-kinetic-scene="overview"]');
    const primary=art.locator(".opal-kinetic-primary");
    await page.waitForFunction(()=>document.querySelector(".opal-kinetic-root")?.getAttribute("data-kinetic-motion")==="full");
    for(const kind of ["hero","overview","facilities","location","rooms","reviews","contact","footer","wordmark","chapters","seal"]){
      const scene=page.locator('[data-kinetic-scene="'+kind+'"]');
      assert.equal(await scene.count(),1,kind);
      assert.equal(await scene.getAttribute("aria-hidden"),"true",kind);
    }
    const at=async(fraction)=>{
      await art.evaluate((el,f)=>scrollTo({top:scrollY+el.getBoundingClientRect().top-innerHeight*f,behavior:"instant"}),fraction);
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))));
    };
    await at(.7);
    await page.waitForFunction(()=>Boolean(document.querySelector('[data-kinetic-scene="overview"]')?.getAttribute("data-kinetic-phase")));
    const startX=await primary.evaluate(el=>new DOMMatrixReadOnly(getComputedStyle(el).transform).m41);
    await at(.1);
    const endX=await primary.evaluate(el=>new DOMMatrixReadOnly(getComputedStyle(el).transform).m41);
    assert.ok(Math.abs(endX-startX)>8,JSON.stringify({locale,width,startX,endX}));
    assert.equal(await art.evaluate(el=>getComputedStyle(el).pointerEvents),"none");
    await page.screenshot({path:path.join(out,"kinetic-overview-"+locale+"-"+width+".png")});
    await at(.7);
    assert.ok(Math.abs(await primary.evaluate(el=>new DOMMatrixReadOnly(getComputedStyle(el).transform).m41)-startX)<5);
    if(width>=901){
      const chapters=page.locator('[data-kinetic-scene="chapters"]');
      const chapterAt=async(f)=>{await chapters.evaluate((el,f)=>scrollTo({top:scrollY+el.getBoundingClientRect().top+(el.offsetHeight-innerHeight)*f,behavior:"instant"}),f);};
      for(const [f,i] of [[.05,0],[.5,1],[.95,2],[.05,0]]){
        await chapterAt(f);await page.waitForFunction(i=>document.querySelector('[data-kinetic-scene="chapters"]')?.getAttribute("data-kinetic-chapter")===String(i),i);
      }
      await chapterAt(.5);await page.waitForFunction(()=>document.querySelector('[data-kinetic-scene="chapters"]')?.getAttribute("data-kinetic-chapter")==="1");
      await page.waitForTimeout(600);
      const chapterLayout=await chapters.locator('[data-chapter="1"]').evaluate(el=>{const title=el.querySelector("span").getBoundingClientRect(),sub=el.querySelector("em").getBoundingClientRect();return {titleBottom:title.bottom,subtitleTop:sub.top,viewport:innerWidth};});
      assert.ok(chapterLayout.subtitleTop>=chapterLayout.titleBottom+4,JSON.stringify(chapterLayout));
      await page.screenshot({path:path.join(out,"kinetic-chapters-"+locale+"-"+width+".png")});
    }
    const heading=page.locator("#rooms h2").first();
    await heading.scrollIntoViewIfNeeded();
    await heading.waitFor({state:"visible"});
    await page.waitForFunction(()=>document.querySelector("#rooms h2")?.getAttribute("data-opal-motion-seen")==="true");
    await page.waitForFunction(()=>{const h=document.querySelector("#rooms h2");return h&&getComputedStyle(h).opacity==="1";});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
    assert.equal(await heading.evaluate(el=>getComputedStyle(el).visibility),"visible");
    await page.emulateMedia({reducedMotion:"reduce"});
    await page.waitForFunction(()=>document.querySelector(".opal-motion-home")?.getAttribute("data-opal-motion")==="reduced");
    await page.waitForFunction(()=>{const track=document.querySelector('[data-opal-motion-bridge="stay"] .opal-motion-bridge-track');return track&&getComputedStyle(track).transform==="none";});
    assert.equal(await bridge.evaluate(el=>el.style.getPropertyValue("--opal-bridge-x")),"");
    assert.equal(await track.evaluate(el=>getComputedStyle(el).transform),"none");
    assert.equal(await main.locator(".opal-scroll-progress").evaluate(el=>getComputedStyle(el).display),"none");
    assert.equal(await heading.evaluate(el=>getComputedStyle(el).opacity),"1");
    assert.equal(await art.evaluate(el=>el.style.getPropertyValue("--kinetic-x")),"");
    assert.equal(await page.locator(".opal-kinetic-root").getAttribute("data-kinetic-motion"),"reduced");
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
    await bridge.scrollIntoViewIfNeeded();
    await page.screenshot({path:path.join(out,"reduced-"+locale+"-"+width+".png"),animations:"disabled"});
    assert.deepEqual(errors,[]);
    results.push({locale,width,first,second,reversed,progress,reducedMotion:true,overflow:false});
   }finally{await context.close();}
  }
  // Next's existing streamed Suspense fallback needs the inline stream
  // insertion scripts. Block application hydration bundles, not those scripts,
  // to isolate the motion controller's progressive-enhancement contract.
  const staticContext=await browser.newContext({viewport:{width:390,height:844},reducedMotion:"no-preference"});
  try{
   await staticContext.route("**/*",route=>{
    const req=route.request(),url=new URL(req.url());
    return req.resourceType()==="script"&&url.origin===origin&&url.pathname.startsWith("/_next/")?route.abort():route.continue();
   });
   const page=await staticContext.newPage();
   const response=await page.goto(origin+"/"+locale,{waitUntil:"load"});
   assert.equal(response.status(),200);
   await page.locator("#overview h2").waitFor({state:"visible"});
   assert.ok(await page.locator("#rooms h2").isVisible());
   assert.ok(await page.locator(".opal-motion-bridge").first().isVisible());
   assert.equal(await page.locator(".opal-motion-home").getAttribute("data-opal-motion"),null);
   const audit=await page.locator(".opal-motion-bridge-track").first().evaluate(el=>({transform:getComputedStyle(el).transform,overflow:document.documentElement.scrollWidth>innerWidth+2}));
   assert.equal(audit.transform,"none");
   assert.equal(audit.overflow,false);
   results.push({locale,width:390,hydrationBlocked:true,overflow:false});
  }finally{await staticContext.close();}
 }
 await fs.writeFile(path.join(out,"motion-audit.json"),JSON.stringify(results,null,2));
 console.log("Homepage motion browser checks passed: "+results.filter(r=>!r.hydrationBlocked).length+" localized viewport combinations, plus "+results.filter(r=>r.hydrationBlocked).length+" unhydrated static-content checks.");
}finally{await browser.close();}
