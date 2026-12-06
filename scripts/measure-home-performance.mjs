/**
 * Fixture-only cold homepage measurement. No live CMS writes, API bookings,
 * external maps/fonts or hotel media; timings are lab data, not field CWV.
 */
import assert from "node:assert/strict";
import {mkdir,writeFile} from "node:fs/promises";
import {chromium} from "playwright";
const base="http://127.0.0.1:3002";
const api="http://127.0.0.1:8000";
// Budget uses the verified PR #60 baseline (187,464 encoded bytes, 13 requests).
// Leave modest headroom for build variation; wall-clock timings remain report-only.
const budgets={jsEncodedBytes:205000,jsRequests:16};
const results=[];
const browser=await chromium.launch({headless:true});
try{
 for(const locale of ["en","ar"]){
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2,locale:locale==="ar"?"ar-EG":"en-US",reducedMotion:"reduce"});
  try{
   await context.route("**/*",async route=>{
    const url=new URL(route.request().url());
    if(url.origin===base)return route.continue();
    if(url.origin===api&&route.request().method()==="GET"){
     const data=url.pathname.endsWith("/events/announcement")?null:[];
     return route.fulfill({status:200,headers:{"access-control-allow-origin":"*"},json:{success:true,data}});
    }
    return route.abort();
   });
   await context.addInitScript(()=>{
    Object.defineProperty(navigator,"connection",{configurable:true,value:{saveData:true,effectiveType:"3g"}});
    window.__opalPerf={lcp:null,longTasks:0,longTaskMs:0};
    if(PerformanceObserver.supportedEntryTypes.includes("largest-contentful-paint")){
     new PerformanceObserver(list=>{for(const entry of list.getEntries())window.__opalPerf.lcp=entry.startTime;})
      .observe({type:"largest-contentful-paint",buffered:true});
    }
    if(PerformanceObserver.supportedEntryTypes.includes("longtask")){
     new PerformanceObserver(list=>{for(const entry of list.getEntries()){window.__opalPerf.longTasks++;window.__opalPerf.longTaskMs+=entry.duration;}})
      .observe({type:"longtask",buffered:true});
    }
   });
   const page=await context.newPage();
   page.setDefaultTimeout(90000);
   const cdp=await context.newCDPSession(page);
   await cdp.send("Network.enable");
   await cdp.send("Network.setCacheDisabled",{cacheDisabled:true});
   await cdp.send("Network.emulateNetworkConditions",{offline:false,latency:150,downloadThroughput:50000,uploadThroughput:18750,connectionType:"cellular3g"});
   await cdp.send("Emulation.setCPUThrottlingRate",{rate:4});
   const response=await page.goto(base+"/"+locale,{waitUntil:"domcontentloaded",timeout:90000});
   assert.equal(response?.status(),200);
   await page.locator('#rooms [data-catalog-state="empty"]').waitFor();
   await page.waitForLoadState("load",{timeout:90000});
   assert.equal(await page.locator(".premium-booking-form").count(),0);
   assert.equal(await page.locator(".opal-dp-trigger").count(),0);
   assert.equal(await page.locator(".premium-hero-button").getAttribute("href"),"/"+locale+"/rooms-map");
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   const sample=await page.evaluate(()=>{
    const nav=performance.getEntriesByType("navigation")[0];
    const resources=performance.getEntriesByType("resource").filter(r=>new URL(r.name).origin===location.origin);
    const scripts=resources.filter(r=>new URL(r.name).pathname.endsWith(".js"));
    const round=value=>Math.round(value);
    return {
     ttfbMs:round(nav.responseStart-nav.requestStart),
     domReadyMs:round(nav.domContentLoadedEventEnd),
     loadMs:round(nav.loadEventEnd),
     observedLcpMs:window.__opalPerf.lcp===null?null:round(window.__opalPerf.lcp),
     longTasks:window.__opalPerf.longTasks,longTaskMs:round(window.__opalPerf.longTaskMs),
     jsRequests:scripts.length,
     jsTransferBytes:scripts.reduce((sum,r)=>sum+r.transferSize,0),
     jsEncodedBytes:scripts.reduce((sum,r)=>sum+r.encodedBodySize,0),
     jsDecodedBytes:scripts.reduce((sum,r)=>sum+r.decodedBodySize,0),
     scripts:scripts.map(r=>({path:new URL(r.name).pathname,encodedBytes:r.encodedBodySize})),
    };
   });
   assert.ok(sample.jsRequests>0&&sample.jsEncodedBytes>0,"Expected measurable first-load script resources");
   // Confirm the real hydrated page remains interactive under throttling.
   await page.locator(".premium-hamburger").click();
   await page.locator("#premium-mobile-menu").waitFor();
   await page.keyboard.press("Escape");
   await page.locator("#premium-mobile-menu").waitFor({state:"detached"});
   const result={locale,...sample};
   results.push(result);
   console.log("COLD_MOBILE_PERFORMANCE",JSON.stringify(result));
  }finally{await context.close();}
 }
 await mkdir("artifacts/poolside-feature",{recursive:true});
 await writeFile("artifacts/poolside-feature/cold-mobile-performance.json",JSON.stringify({profile:{downKbps:400,upKbps:150,latencyMs:150,cpuSlowdown:4,fixtureOnly:true,externalResourcesBlocked:true},budgets,results},null,2));
 // Write the diagnostic report before failing so regressions remain inspectable.
 for(const sample of results){
  assert.ok(sample.jsEncodedBytes<=budgets.jsEncodedBytes,
   `${sample.locale}: first-load JS ${sample.jsEncodedBytes} exceeds ${budgets.jsEncodedBytes} bytes`);
  assert.ok(sample.jsRequests<=budgets.jsRequests,
   `${sample.locale}: script requests ${sample.jsRequests} exceeds ${budgets.jsRequests}`);
 }
 console.log("HOME_JS_BUDGET_PASS",JSON.stringify(budgets));
}finally{await browser.close();}
