/** End-to-end owner CMS integration against a dedicated local Next server only.
 * Requires OPAL_CMS_ADMIN_PASSWORD and isolated OPAL_CMS_DATA_DIR.
 * Never point this suite at production: it saves and publishes test content.
 */
import { chromium } from "playwright";
import fs from "node:fs/promises";
import sharp from "sharp";
import {randomBytes} from "node:crypto";
import path from "node:path";

const origin=process.env.OPAL_PREVIEW_URL||"http://127.0.0.1:3000";
const password=process.env.OPAL_CMS_ADMIN_PASSWORD;
if(!password||!origin.includes("127.0.0.1")){
  throw new Error("CMS integration must run against local 127.0.0.1 with test credentials");
}
const dir=path.resolve("artifacts/frontend-preview/cms-integration");
await fs.mkdir(dir,{recursive:true});
const browser=await chromium.launch({headless:true});
const context=await browser.newContext({viewport:{width:1440,height:900},locale:"ar-EG"});
const page=await context.newPage();
const errors=[];
page.on("pageerror",e=>errors.push(e.message));
const check=(condition,message)=>{if(!condition)throw new Error(message);};
try{
  let response=await page.goto(origin+"/admin",{waitUntil:"domcontentloaded"});
  check(response?.status()===200,"Admin UI route must exist");
  await page.getByRole("heading",{name:"إدارة محتوى الفندق"}).waitFor();
  const unauth=await context.request.get(origin+"/api/admin/cms");
  check(unauth.status()===401,"CMS private endpoint must reject visitors");
  const forbidden=await context.request.get(origin+"/ar/preview");
  const unauthorizedHtml=await forbidden.text();
  // Next.js may stream a not-found boundary as an HTTP 200 "soft 404".
  // The security invariant is that no private preview UI/data renders.
  check(forbidden.status()===404||
    (!unauthorizedHtml.includes('class="premium-hero"')
      &&(unauthorizedHtml.includes("opal-recovery")||unauthorizedHtml.includes("404"))),
    "Unauthorized visitors must not receive the private draft preview");

  const rawPublic=await page.goto(origin+"/en",{waitUntil:"domcontentloaded"});
  check(rawPublic?.status()===200,"Public homepage not found");
  const before=(await page.locator("#hotel-name").textContent())?.replace(/\s+/g," ").trim();
  await page.goto(origin+"/admin",{waitUntil:"domcontentloaded"});
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole("button",{name:/دخول لوحة الإدارة/}).click();
  await page.getByRole("heading",{name:"المحتوى والنصوص"}).waitFor();
  await page.screenshot({path:path.join(dir,"owner-dashboard.png"),fullPage:true,animations:"disabled"});

  // Booking controls are authenticated, revisioned operational settings.
  const controlUrl=origin+"/api/admin/cms/booking-control";
  const strangerControl=await browser.newContext();
  check((await strangerControl.request.get(controlUrl)).status()===401,"Booking controls must require authentication");
  await strangerControl.close();
  await page.getByRole("button",{name:"الحجز والدفع"}).click();
  await page.getByRole("heading",{name:"فتح وإغلاق الحجز"}).waitFor();
  const settings=await (await context.request.get(controlUrl)).json();
  check(settings.control&&Object.keys(settings.control.channels).length===4,"Four booking controls required");
  const body={expectedRevision:settings.control.revision,control:{...settings.control,channels:{day_use:false,bubble_stay:false,event:false,agency:false},gateway:settings.runtimeGateway}};
  check((await context.request.put(controlUrl,{headers:{Origin:"https://untrusted.invalid"},data:body})).status()===403,"Cross-origin booking control write must fail");
  const result=await context.request.put(controlUrl,{headers:{Origin:origin},data:body});
  check(result.status()===200,"Owner must be able to save operational settings");
  const saved=await result.json();
  check(Object.values(saved.effective).every(value=>value===false),"Closed settings must remain closed");
  check((await context.request.put(controlUrl,{headers:{Origin:origin},data:body})).status()===409,"Stale revision must fail");
  await page.getByRole("button",{name:"تحديث الحالة"}).click();
  await page.getByText("الحالة الفعلية:",{exact:false}).first().waitFor();
  await page.screenshot({path:path.join(dir,"booking-control.png"),fullPage:true,animations:"disabled"});
  // Remove only the test-created policy from the isolated test data, so legacy
  // preview tests still exercise their original runtime mode.
  const testData=process.env.OPAL_CMS_DATA_DIR;
  if(!testData||!path.isAbsolute(testData)||testData.startsWith("/var/lib/"))throw Error("An isolated CMS test directory is required");
  await fs.rm(path.join(testData,"booking-control.json"),{force:true});
  await page.getByRole("button",{name:"المحتوى والنصوص"}).click();

  // Editing a draft must not mutate the public hotel until an explicit publish.
  await page.getByRole("button",{name:"English"}).click();
  const hero=page.locator(".opal-cms-editor-card").nth(1);
  await hero.locator("input").nth(1).fill("An owner-managed Luxor story");
  await page.getByRole("button",{name:"حفظ المسودة"}).click();
  await page.getByText("تم حفظ المسودة ✅",{exact:false}).waitFor();

  const publicBeforePublish=await context.newPage();
  await publicBeforePublish.goto(origin+"/en",{waitUntil:"domcontentloaded"});
  // Compare semantic content, not font-dependent line wrapping.
  const beforePublishTitle=(await publicBeforePublish.locator("#hotel-name")
    .textContent())?.replace(/\s+/g," ").trim();
  check(beforePublishTitle===before,
    "Draft leaked to public homepage before publish");
  await publicBeforePublish.close();

  const preview=await context.newPage();
  response=await preview.goto(origin+"/en/preview",{waitUntil:"domcontentloaded"});
  check(response?.status()===200,"Private preview should render for owner");
  await preview.locator("#hotel-name").getByText("An owner-managed Luxor story").waitFor();
  await preview.screenshot({path:path.join(dir,"private-preview.png"),fullPage:true,animations:"disabled"});
  await preview.close();

  page.once("dialog",dialog=>void dialog.accept());
  await page.getByRole("button",{name:/حفظ ونشر الآن/}).click();
  await page.getByText("تم الحفظ والنشر ✅",{exact:false}).waitFor();
  const published=await context.newPage();
  await published.goto(origin+"/en",{waitUntil:"domcontentloaded"});
  await published.locator("#hotel-name").getByText("An owner-managed Luxor story").waitFor();
  check(await published.locator('meta[name="robots"]').getAttribute("content")!==null,
    "Noindex SEO safety must remain after CMS publication");
  await published.close();

  // Owner can hide a section and change order without touching source files.
  await page.getByRole("button",{name:/الأقسام والترتيب/}).click();
  const gallery=page.locator(".opal-cms-editor-card").filter({has:page.locator("h3",{hasText:"Gallery"})});
  const currentGallery=gallery.count();
  check(await currentGallery===1,"Section controls missing");
  await gallery.locator('input[type="checkbox"]').uncheck();
  await page.getByRole("button",{name:"حفظ المسودة"}).click();
  await page.getByText("تم حفظ المسودة ✅",{exact:false}).waitFor();
  page.once("dialog",dialog=>void dialog.accept());
  await page.getByRole("button",{name:/حفظ ونشر الآن/}).click();
  await page.getByText("تم الحفظ والنشر ✅",{exact:false}).waitFor();
  const hidden=await context.newPage();
  await hidden.goto(origin+"/en",{waitUntil:"domcontentloaded"});
  check(await hidden.locator("#gallery").count()===0,"Hidden section still renders");
  check(await hidden.locator('.premium-desktop-nav a[href="#gallery"]').count()===0,"Hidden navigation anchor still renders");
  await hidden.close();

  const historyResponse=await context.request.get(origin+"/api/admin/cms/history");
  const history=await historyResponse.json();
  check(Array.isArray(history.history)&&history.history.length>=1,"Version history not persisted");

  // A failed upload must not change approved public media.
  const invalid=await context.request.post(origin+"/api/admin/cms/upload",{
    headers:{Origin:origin},multipart:{image:{name:"unsafe.svg",mimeType:"image/svg+xml",
      buffer:Buffer.from('<svg><script>alert(1)</script></svg>')}}
  });
  check(invalid.status()===415,"SVG/script upload should be rejected");
  // A freshly uploaded valid image is visible to its owner but not to an
  // anonymous visitor until it belongs to a fully approved published set.
  const tinyPng=await sharp({create:{width:2,height:2,channels:3,background:"#345643"}}).png().toBuffer();
  const valid=await context.request.post(origin+"/api/admin/cms/upload",{
    headers:{Origin:origin},multipart:{image:{name:"test.png",mimeType:"image/png",buffer:tinyPng}}
  });
  check(valid.status()===200,"Owner should be able to upload a valid PNG");
  const uploaded=await valid.json();
  check(/^\/api\/cms\/media\/[0-9a-f]{32}\.png$/.test(uploaded.src),
    "CMS image upload must return a managed path");
  const ownerImage=await context.request.get(origin+uploaded.src);
  check(ownerImage.status()===200,"Authenticated owner must be able to preview draft image");
  const anonymous=await browser.newContext();
  try {
    const leaked=await anonymous.request.get(origin+uploaded.src);
    check(leaked.status()===404,"Unpublished draft image must not be publicly accessible");
    check((await anonymous.request.get(origin+uploaded.src+"?w=480")).status()===404,"Derivatives must not expose unpublished images");
  } finally { await anonymous.close(); }

  // An owner-approved logo must activate independently from the still-
  // incomplete six-photo library, but only after Save Draft + Publish.
  const ownerCms=await context.request.get(origin+"/api/admin/cms");
  check(ownerCms.status()===200,"Owner CMS snapshot must be readable");
  const ownerDoc=(await ownerCms.json()).draft;
  ownerDoc.media.logo=uploaded.src;
  ownerDoc.media.logoApproved=true;
  const saveLogo=await context.request.put(origin+"/api/admin/cms",{
    headers:{Origin:origin,"Content-Type":"application/json"},
    data:{document:ownerDoc,expectedRevision:ownerDoc.revision}
  });
  check(saveLogo.status()===200,"Approved logo draft should save");
  const savedLogo=(await saveLogo.json()).draft;
  const privateLogoPreview=await context.newPage();
  try {
    await privateLogoPreview.goto(origin+"/en/preview",{waitUntil:"domcontentloaded"});
    await privateLogoPreview.locator(".premium-mark img.premium-mark-official").waitFor();
    check(await privateLogoPreview.locator(".premium-mark img.premium-mark-official").getAttribute("src")===uploaded.src,
      "Private preview should use owner-approved logo before public release");
  } finally { await privateLogoPreview.close(); }

  const anonBeforeLogo=await browser.newContext();
  try {
    const stillPrivate=await anonBeforeLogo.request.get(origin+uploaded.src);
    check(stillPrivate.status()===404,"Saved draft logo must remain private before Publish");
  } finally { await anonBeforeLogo.close(); }

  const publishLogo=await context.request.post(origin+"/api/admin/cms/publish",{
    headers:{Origin:origin,"Content-Type":"application/json"},
    data:{expectedRevision:savedLogo.revision}
  });
  check(publishLogo.status()===200,"Owner logo publish should succeed");
  check((await publishLogo.json()).mediaReady===false,
    "Single approved logo must not prematurely approve demo photo replacements");
  const publicLogoContext=await browser.newContext({viewport:{width:390,height:844}});
  try {
    check((await publicLogoContext.request.get(origin+uploaded.src)).status()===200,
      "Published approved logo image must be readable without an owner session");
    const variant=await publicLogoContext.request.get(origin+uploaded.src+"?w=480");
    check(variant.status()===200&&variant.headers()["content-type"]==="image/webp","Published image has WebP derivative");
    check((await publicLogoContext.request.get(origin+uploaded.src+"?w=99999")).status()===400,"Arbitrary resize widths must be rejected");
    const publicLogo=await publicLogoContext.newPage();
    await publicLogo.goto(origin+"/en",{waitUntil:"domcontentloaded"});
    await publicLogo.locator(".premium-mark img.premium-mark-official").waitFor();
    check(await publicLogo.locator(".premium-mark img.premium-mark-official").getAttribute("src")===uploaded.src,
      "Published CMS logo must replace O emblem on mobile and desktop header");
    check(await publicLogo.locator(".premium-hero-photo").getAttribute("data-media-origin")==="placeholder",
      "Published logo must not activate unapproved hotel photos");
    await publicLogo.locator(".premium-hamburger").click();
    check(await publicLogo.locator(".premium-menu-brand img.premium-mark-official").getAttribute("src")===uploaded.src,
      "Mobile navigation must use the same published CMS logo");
    await publicLogo.locator(".premium-menu-close").click();

    // A published asset must be consistent on both languages, on cold loads
    // and after an actual locale toggle that fetches fresh CMS content.
    for(const locale of ["ar","en"]) {
      await publicLogo.goto(origin+"/"+locale,{waitUntil:"domcontentloaded"});
      await publicLogo.locator(".premium-mark img.premium-mark-official").waitFor();
      check(await publicLogo.locator(".premium-mark img.premium-mark-official").getAttribute("src")===uploaded.src,
        "Owner logo must render on a fresh "+locale+" homepage visit");
    }
    await publicLogo.goto(origin+"/ar",{waitUntil:"domcontentloaded"});
    await publicLogo.locator(".premium-locale").click();
    await publicLogo.waitForURL("**/en");
    check(await publicLogo.locator(".premium-mark img.premium-mark-official").getAttribute("src")===uploaded.src,
      "Switching from Arabic to English must retain the latest published logo");
    await publicLogo.locator(".opal-end-footer a[hreflang]").click();
    await publicLogo.waitForURL("**/ar");
    check(await publicLogo.locator(".premium-mark img.premium-mark-official").getAttribute("src")===uploaded.src,
      "Switching from English to Arabic via footer must retain the latest logo");
    await publicLogo.setViewportSize({width:1440,height:900});
    await publicLogo.goto(origin+"/en",{waitUntil:"domcontentloaded"});
    check(await publicLogo.locator(".premium-mark img.premium-mark-official").getAttribute("src")===uploaded.src,
      "Desktop English header must use the published logo");
    await publicLogo.close();
  } finally { await publicLogoContext.close(); }


  // Video & poster are uploaded to the private owner library first; the public
  // media URLs must remain inaccessible until the explicit Publish action.
  const posterUpload=await context.request.post(origin+"/api/admin/cms/upload",{
    headers:{Origin:origin},multipart:{image:{name:"hero-poster.png",mimeType:"image/png",buffer:tinyPng}}
  });
  check(posterUpload.status()===200,"Owner should be able to upload a poster");
  const posterSrc=(await posterUpload.json()).src;
  // Tiny structurally-valid ISO MP4 headers are sufficient for upload/range
  // tests; no browser decoding claim is made for this synthetic fixture.
  const mp4Fixture=Buffer.alloc(128);
  Buffer.from("ftypisom").copy(mp4Fixture,4);
  const uploadMovie=async role=>{
    const response=await context.request.post(origin+"/api/admin/cms/upload-video",{
      headers:{Origin:origin},multipart:{
        role,
        video:{name:"opal-test.mp4",mimeType:"video/mp4",buffer:mp4Fixture}
      }
    });
    check(response.status()===200,"Owner "+role+" video should upload");
    return (await response.json()).src;
  };
  const heroSrc=await uploadMovie("desktop");
  const filmSrc=await uploadMovie("film");
  const stranger=await browser.newContext();
  try{
    for(const src of [posterSrc,heroSrc,filmSrc]){
      check((await stranger.request.get(origin+src)).status()===404,
        "Draft poster/video must not leak to anonymous visitors");
    }
    check((await stranger.request.post(origin+"/api/admin/cms/upload-video",{
      headers:{Origin:origin},multipart:{
        role:"desktop",video:{name:"unauthorized.mp4",mimeType:"video/mp4",buffer:mp4Fixture}
      }
    })).status()===401,"Video uploading must be owner-only");
  }finally{await stranger.close();}
  const currentCms=await context.request.get(origin+"/api/admin/cms");
  const videoDoc=(await currentCms.json()).draft;
  videoDoc.media.video={
    enabled:true,desktopSrc:heroSrc,mobileSrc:"",posterSrc,
    fullFilmSrc:filmSrc,heroApproved:true,filmApproved:true
  };
  const savedMovieResponse=await context.request.put(origin+"/api/admin/cms",{
    headers:{Origin:origin,"Content-Type":"application/json"},
    data:{document:videoDoc,expectedRevision:videoDoc.revision}
  });
  check(savedMovieResponse.status()===200,"Hero video draft must save");
  const savedMovie=(await savedMovieResponse.json()).draft;
  const privateMovie=await context.newPage();
  try{
    await privateMovie.goto(origin+"/ar/preview",{waitUntil:"domcontentloaded"});
    check(await privateMovie.locator('[data-hero-mode="video"]').count()===1,
      "Owner must preview video background before publication");
    check(await privateMovie.locator(".opal-hero-video-poster").getAttribute("src")===posterSrc,
      "Hero preview must use uploaded poster");
    const beforePublication=await browser.newContext();
    try{
      const beforePage=await beforePublication.newPage();
      await beforePage.goto(origin+"/en",{waitUntil:"domcontentloaded"});
      check(await beforePage.locator('[data-hero-mode="video"]').count()===0,
        "Unsaved/unpublished video must not appear publicly");
    }finally{await beforePublication.close();}
  }finally{await privateMovie.close();}
  const publishMovie=await context.request.post(origin+"/api/admin/cms/publish",{
    headers:{Origin:origin,"Content-Type":"application/json"},
    data:{expectedRevision:savedMovie.revision}
  });
  check(publishMovie.status()===200,"Owner should publish approved video");
  check((await publishMovie.json()).mediaReady===false,
    "Independent hero publishing must not auto-approve six hotel photographs");
  const visitor=await browser.newContext();
  try{
    for(const src of [posterSrc,heroSrc,filmSrc]){
      check((await visitor.request.get(origin+src)).status()===200,
        "Approved video and poster should become publicly readable");
    }
    const partial=await visitor.request.get(origin+filmSrc,{headers:{Range:"bytes=0-15"}});
    check(partial.status()===206,"Full film byte-range request should return 206");
    check((await partial.body()).length===16,"Byte-range response must not read whole film");
    check(partial.headers()["content-range"]==="bytes 0-15/128",
      "Full film response must contain a correct Content-Range");
    check((await visitor.request.get(origin+filmSrc,{headers:{Range:"bytes=200-300"}})).status()===416,
      "Unsatisfiable film ranges should be rejected");
    // Hold the actual poster response: autoplay must not request video until the poster and page are ready.
    const priorityPage=await visitor.newPage();
    await priorityPage.addInitScript(()=>Object.defineProperty(navigator,"connection",{value:{saveData:false,effectiveType:"4g"},configurable:true}));
    let unblockPoster;
    const posterGate=new Promise(resolve=>{unblockPoster=resolve;});
    let posterRequested=false,videoRequested=false;
    await priorityPage.route(origin+posterSrc,async route=>{posterRequested=true;await posterGate;await route.continue();});
    priorityPage.on("request",req=>{if(req.url()===origin+heroSrc)videoRequested=true;});
    try{
      await priorityPage.goto(origin+"/en",{waitUntil:"domcontentloaded"});
      await priorityPage.waitForFunction(()=>document.querySelector(".opal-hero-video-toggle")!==null);
      check(posterRequested,"Poster starts loading before autoplay");
      check(!videoRequested&&await priorityPage.locator(".opal-hero-video-player").count()===0,"Video must not compete with held poster");
      const videoRequest=priorityPage.waitForRequest(req=>req.url()===origin+heroSrc);
      unblockPoster();
      await priorityPage.waitForLoadState("load");
      await videoRequest;
      console.log("HERO POSTER PRIORITY PASS");
    }finally{unblockPoster();await priorityPage.close();}
    for(const code of ["ar","en"]){
      const vpage=await visitor.newPage();
      await vpage.goto(origin+"/"+code,{waitUntil:"domcontentloaded"});
      check(await vpage.locator('[data-hero-mode="video"]').count()===1,
        "Published video background should appear in "+code);
      check(await vpage.locator(".opal-hero-video-poster").getAttribute("src")===posterSrc,
        "Poster must match published media in "+code);
      check(await vpage.locator(".premium-hero-scene-navigation").count()===0,
        "Still-photo carousel should be hidden when video is active");
      const film=vpage.locator(".opal-hero-watch");
      check(await film.count()===1,"Full film must have an explicit watch button");
      check(await vpage.locator("#opal-hotel-film-dialog").count()===0,
        "Four-minute film modal must not preload at page load");
      await film.click();
      await vpage.locator("#opal-hotel-film-dialog video[controls]").waitFor();
      await vpage.locator(".opal-film-top button").click();
      await vpage.close();
    }
  }finally{await visitor.close();}

  // Media-first V2: owner chooses independent real media per section and room.
  // Merely uploading or assigning an unapproved image must not expose it publicly.
  const largePng=await sharp(randomBytes(1200*800*3),{raw:{width:1200,height:800,channels:3}}).png().toBuffer();
  const v2PhotoResponse=await context.request.post(origin+"/api/admin/cms/upload",{
    headers:{Origin:origin},multipart:{
      image:{name:"real-hotel-photo.png",mimeType:"image/png",buffer:largePng}
    }
  });
  check(v2PhotoResponse.status()===200,"V2 owner library image should upload");
  const v2Photo=(await v2PhotoResponse.json()).src;
  const v2Photo2Response=await context.request.post(origin+"/api/admin/cms/upload",{
    headers:{Origin:origin},multipart:{
      image:{name:"pool-photo.png",mimeType:"image/png",buffer:tinyPng}
    }
  });
  check(v2Photo2Response.status()===200,"V2 secondary library image should upload");
  const v2Photo2=(await v2Photo2Response.json()).src;
  const galleryFilmSrc=await uploadMovie("gallery");
  const freshDocResponse=await context.request.get(origin+"/api/admin/cms");
  const v2Doc=(await freshDocResponse.json()).draft;
  // Earlier CMS regression intentionally hid Gallery; restore it for V2 tests.
  v2Doc.sections.find(section=>section.id==="gallery").visible=true;
  v2Doc.media.video.enabled=false; // test photo Hero independently from V1 movie
  v2Doc.media.visual.assets=[
    {src:v2Photo,kind:"image",title:"Opal overview",category:"exterior",
      altEn:"Real hotel exterior",altAr:"صورة حقيقية لواجهة الفندق",approved:false,poster:""},
    {src:v2Photo2,kind:"image",title:"Opal pool",category:"pool",
      altEn:"Real hotel pool",altAr:"مسبح الفندق الحقيقي",approved:true,poster:""},
    {src:galleryFilmSrc,kind:"video",title:"Hotel pool film",category:"pool",
      altEn:"Hotel pool video",altAr:"فيديو مسبح الفندق",approved:true,poster:v2Photo2}
  ];
  v2Doc.media.visual.placements.hero=[v2Photo,v2Photo2];
  v2Doc.media.visual.placements.overviewMain=v2Photo;
  v2Doc.media.visual.placements.overviewInset=v2Photo2;
  v2Doc.media.visual.placements.facilities=v2Photo2;
  v2Doc.media.visual.placements.location=v2Photo;
  v2Doc.media.visual.placements.gallery=[v2Photo2,galleryFilmSrc];
  v2Doc.media.visual.placements.rooms["light-and-stillness"]={
    cover:v2Photo,gallery:[v2Photo,v2Photo2],video:galleryFilmSrc
  };
  const saveVisual=await context.request.put(origin+"/api/admin/cms",{
    headers:{Origin:origin,"Content-Type":"application/json"},
    data:{document:v2Doc,expectedRevision:v2Doc.revision}
  });
  check(saveVisual.status()===200,"V2 library and section assignments should save");
  const unapprovedDraft=(await saveVisual.json()).draft;
  // Unapproved draft photos must be visually previewable by the owner without
  // requiring AR/EN alt text or checking a rights box for every asset.
  const ownerApproval=await context.newPage();
  try{
    await ownerApproval.goto(origin+"/admin",{waitUntil:"domcontentloaded"});
    await ownerApproval.getByRole("button",{name:/مكتبة الوسائط V2/}).click();
    const mapping=ownerApproval.locator(".opal-media-mapping")
      .filter({hasText:"Overview — الصورة الكبيرة"});
    await mapping.locator(".opal-media-ready").waitFor();
    check((await mapping.locator(".opal-media-ready").innerText()).includes("حفظ ونشر الآن"),
      "Owner should see a single Save & Publish step, not photo-by-photo approval");
    check(await mapping.locator(".opal-media-not-ready").count()===0,
      "No per-photo rights blocker should appear in the media assignment field");
  }finally{await ownerApproval.close();}
  const previewVisual=await context.newPage();
  await previewVisual.goto(origin+"/ar/preview",{waitUntil:"domcontentloaded"});
  check(await previewVisual.locator(".opal-story-main-photo img").getAttribute("src")===v2Photo,
    "Private preview should render selected photo before batch rights publication");
  await previewVisual.close();
  const publishPartial=await context.request.post(origin+"/api/admin/cms/publish",{
    headers:{Origin:origin,"Content-Type":"application/json"},
    data:{expectedRevision:unapprovedDraft.revision}
  });
  check(publishPartial.status()===200,"Partially approved V2 collection should publish safely");
  const partialVisitor=await browser.newContext();
  try {
    check((await partialVisitor.request.get(origin+v2Photo)).status()===404,
      "Assigned but unapproved image must not be public");
    check((await partialVisitor.request.get(origin+v2Photo+"?w=480")).status()===404,"Unapproved image variant must be private");
    check((await partialVisitor.request.get(origin+v2Photo2)).status()===200,
      "Approved published gallery image should be public");
  }finally{await partialVisitor.close();}
  const afterPartial=await context.request.get(origin+"/api/admin/cms");
  const approvedDoc=(await afterPartial.json()).draft;
  approvedDoc.media.visual.assets.find(a=>a.src===v2Photo).approved=true;
  const saveFinal=await context.request.put(origin+"/api/admin/cms",{
    headers:{Origin:origin,"Content-Type":"application/json"},
    data:{document:approvedDoc,expectedRevision:approvedDoc.revision}
  });
  check(saveFinal.status()===200,"Owner should approve previously private photo");
  const afterSave=(await saveFinal.json()).draft;
  const finalVisual=await context.request.post(origin+"/api/admin/cms/publish",{
    headers:{Origin:origin,"Content-Type":"application/json"},
    data:{expectedRevision:afterSave.revision}
  });
  check(finalVisual.status()===200,"Approved V2 mapping should publish without deploying code");
  const approvedVisitor=await browser.newContext();
  try{
    check((await approvedVisitor.request.get(origin+v2Photo)).status()===200,
      "Approved assigned overview image should become public");
    const small=await approvedVisitor.request.get(origin+v2Photo+"?w=480");
    const smallBytes=await small.body();
    check(small.status()===200&&small.headers()["content-type"]==="image/webp","Card WebP is available");
    check((await sharp(smallBytes).metadata()).width===480,"Card variant must be resized");
    check(smallBytes.length<largePng.length/3,"Large test image should transfer at least three times fewer bytes");
    const original=await approvedVisitor.request.get(origin+v2Photo);
    check((await original.body()).equals(largePng),"Optimization must not modify the original");
    console.log("CMS IMAGE FIXTURE BYTES:",largePng.length,"->",smallBytes.length);
    check((await approvedVisitor.request.get(origin+galleryFilmSrc,{headers:{Range:"bytes=0-15"}})).status()===206,
      "Approved gallery film must stream on demand");
    for(const code of ["en","ar"]){
      const vpage=await approvedVisitor.newPage();
      await vpage.goto(origin+"/"+code,{waitUntil:"domcontentloaded"});
      check(await vpage.locator(".opal-story-main-photo img").getAttribute("src")===v2Photo,
        "Independent real overview main image must render in "+code);
      check(await vpage.locator(".opal-story-small-photo img").getAttribute("src")===v2Photo2,
        "Independent real overview inset image must render in "+code);
      check(await vpage.locator(".premium-hero-photo").getAttribute("src")===v2Photo,
        "Owner selected first still hero should render in "+code);
      check(await vpage.locator(".opal-gallery-film video").count()===1,
        "Gallery should show the approved video in "+code);
      check(await vpage.locator(".opal-gallery-grid img").count()===1,
        "Gallery should use only selected images, not six old demos in "+code);
      check(await vpage.locator(".opal-media-section-figure img").count()===2,
        "Location and facilities section images should render in "+code);
      // Room slot photos are shown in the homepage Rooms section.
      check(await vpage.locator(".opal-rooms-photo img").first().getAttribute("src")===v2Photo,
        "Rooms section should use the room cover image in "+code);
      check(await vpage.locator(".opal-rooms-photo img").count()===2,
        "Rooms section should show each assigned room photo once in "+code);
      await vpage.close();
    }
  }finally{await approvedVisitor.close();}

  // Visual media selector E2E: thumbnails, search, category, single and
  // multiple selection. These interactions remain draft-only (not published).
  // API-driven tests modified the draft while the admin React page was open;
  // reload to hydrate the latest saved library before interacting with it.
  await page.goto(origin+"/admin",{waitUntil:"domcontentloaded"});
  await page.getByRole("heading",{name:"المحتوى والنصوص"}).waitFor();
  await page.getByRole("button",{name:/مكتبة الوسائط V2/}).click();
  await page.getByRole("heading",{name:"مكتبة صور وفيديوهات الفندق"}).waitFor();
  const overviewMapping=page.locator(".opal-media-mapping").filter({hasText:"Overview — الصورة الكبيرة"});
  const mappingButton=overviewMapping.getByRole("button",{name:"Overview — الصورة الكبيرة"});
  await mappingButton.click();
  const modal=page.getByRole("dialog",{name:"Overview — الصورة الكبيرة"});
  await modal.waitFor();
  check(await modal.locator(".opal-picker-tile").count()===2,
    "Single image picker must show two photo thumbnails, not filenames only");
  check(await modal.locator(".opal-picker-tile img").count()===2,
    "Library picker must render actual image thumbnails");
  await modal.getByRole("searchbox",{name:"بحث في الوسائط"}).fill("Opal pool");
  check(await modal.locator(".opal-picker-tile").count()===1,
    "Image thumbnail search should filter assets by title");
  await modal.getByRole("button",{name:/Opal pool/}).click();
  check(await modal.locator(".opal-picker-preview img").getAttribute("src")===v2Photo2,
    "Image picker should show large selected photo preview");
  await modal.getByRole("button",{name:"استخدام الوسيط المختار"}).click();
  await modal.waitFor({state:"detached"});
  check(await mappingButton.locator("img").getAttribute("src")===v2Photo2,
    "Chosen image preview should appear in the mapping field immediately");
  const galleryPicker=page.getByRole("button",{name:"إضافة صور وفيديوهات للجاليري"});
  await galleryPicker.click();
  const galleryDialog=page.getByRole("dialog",{name:"إضافة صور وفيديوهات للجاليري"});
  check(await galleryDialog.locator(".opal-picker-tile").count()===3,
    "Gallery picker should show images and videos together");
  await galleryDialog.getByRole("button",{name:"فيديو"}).click();
  check(await galleryDialog.locator(".opal-picker-tile").count()===1,
    "Gallery picker video filter should work");
  await galleryDialog.getByRole("button",{name:"الكل"}).click();
  await galleryDialog.getByRole("button",{name:/Opal overview/}).click();
  check(await galleryDialog.getByRole("button",{name:"إضافة 1 للموقع"}).isEnabled(),
    "Gallery must support multi-select via thumbnail tiles");
  await galleryDialog.getByRole("button",{name:"إضافة 1 للموقع"}).click();
  check(await page.locator(".opal-media-order-row").filter({hasText:"Opal overview"}).count()>=1,
    "Gallery multi-selection should append the new photo");
  await page.setViewportSize({width:390,height:844});
  await mappingButton.click();
  await modal.waitFor();
  check(await modal.locator(".opal-picker-grid").isVisible(),
    "Mobile thumbnail grid should remain accessible");
  await page.screenshot({path:path.join(dir,"owner-thumbnail-picker-mobile.png"),animations:"disabled"});
  await page.keyboard.press("Escape");
  await modal.waitFor({state:"detached"});
  check(await mappingButton.evaluate(el=>document.activeElement===el),
    "Closing picker with Escape should restore keyboard focus");
  // A detached modal must have returned focus on the same committed update.
  // Exercise reopening and the other explicit dismissal actions without sleeps.
  for(const closeLabel of ["إلغاء","إغلاق اختيار الوسائط"]){
    await mappingButton.click();
    await modal.waitFor();
    check(await modal.getByRole("searchbox",{name:"بحث في الوسائط"}).evaluate(el=>document.activeElement===el),
      "Reopening picker should focus search immediately");
    await modal.getByRole("button",{name:closeLabel,exact:true}).click();
    await modal.waitFor({state:"detached"});
    check(await mappingButton.evaluate(el=>document.activeElement===el),
      "Closing picker via "+closeLabel+" should restore keyboard focus");
  }
  await page.setViewportSize({width:1440,height:900});
  await page.screenshot({path:path.join(dir,"owner-media-v2.png"),fullPage:true,animations:"disabled"});

  // Regression: upload two new photos with no descriptions or approval, then
  // change the Overview image and save+publish in one owner click.
  const newPhotoResponse=await context.request.post(origin+"/api/admin/cms/upload",{
    headers:{Origin:origin},multipart:{
      image:{name:"new-overview.png",mimeType:"image/png",buffer:tinyPng}
    }
  });
  check(newPhotoResponse.status()===200,"Fast path image upload should succeed");
  const newPhotoSrc=(await newPhotoResponse.json()).src;
  const unusedPhotoResponse=await context.request.post(origin+"/api/admin/cms/upload",{
    headers:{Origin:origin},multipart:{
      image:{name:"private-unselected.png",mimeType:"image/png",buffer:tinyPng}
    }
  });
  check(unusedPhotoResponse.status()===200,"Private unused image upload should succeed");
  const unusedPhotoSrc=(await unusedPhotoResponse.json()).src;
  const beforeFast=await context.request.get(origin+"/api/admin/cms");
  const fastDoc=(await beforeFast.json()).draft;
  for(const [src,title] of [[newPhotoSrc,"Fresh owner overview"],[unusedPhotoSrc,"Private unused photo"]]){
    fastDoc.media.visual.assets.push({src,kind:"image",title,category:"other",
      altEn:"",altAr:"",approved:false,poster:""});
  }
  const savedFast=await context.request.put(origin+"/api/admin/cms",{
    headers:{Origin:origin,"Content-Type":"application/json"},
    data:{document:fastDoc,expectedRevision:fastDoc.revision}
  });
  check(savedFast.status()===200,"New unapproved photos should save as a private draft");
  await page.goto(origin+"/admin",{waitUntil:"domcontentloaded"});
  await page.getByRole("button",{name:/مكتبة الوسائط V2/}).click();
  const fastMapping=page.locator(".opal-media-mapping").filter({hasText:"Overview — الصورة الكبيرة"});
  await fastMapping.getByRole("button",{name:"Overview — الصورة الكبيرة"}).click();
  const fastPicker=page.getByRole("dialog",{name:"Overview — الصورة الكبيرة"});
  await fastPicker.getByRole("button",{name:/Fresh owner overview/}).click();
  await fastPicker.getByRole("button",{name:"استخدام الوسيط المختار"}).click();
  check(await fastMapping.getByRole("button",{name:"Overview — الصورة الكبيرة"})
    .locator("img").getAttribute("src")===newPhotoSrc,
    "New owner photo should be picked with no mandatory translation fields");
  page.once("dialog",dialog=>void dialog.accept());
  await page.getByRole("button",{name:"حفظ ونشر الآن"}).click();
  await page.getByText("تم الحفظ والنشر ✅",{exact:false}).waitFor();
  const afterFast=await context.request.get(origin+"/api/admin/cms");
  const publishedFast=(await afterFast.json()).published.media.visual;
  check(publishedFast.assets.find(a=>a.src===newPhotoSrc).approved===true,
    "Owner's single rights confirmation approves the selected photo atomically");
  check(publishedFast.assets.find(a=>a.src===unusedPhotoSrc).approved===false,
    "Unselected photo must stay unapproved and private");
  const fastVisitor=await browser.newContext();
  try{
    check((await fastVisitor.request.get(origin+newPhotoSrc)).status()===200,
      "Newly selected photo must be publicly available after one-click publish");
    check((await fastVisitor.request.get(origin+unusedPhotoSrc)).status()===404,
      "Unselected photo must never leak to the public");
    for(const locale of ["ar","en"]){
      const vpage=await fastVisitor.newPage();
      await vpage.goto(origin+"/"+locale,{waitUntil:"domcontentloaded"});
      check(await vpage.locator(".opal-story-main-photo img").getAttribute("src")===newPhotoSrc,
        "No-alt media must appear in the chosen Overview section in "+locale);
      const alt=await vpage.locator(".opal-story-main-photo img").getAttribute("alt");
      check(Boolean(alt?.trim()),"Fallback image alt text must be non-empty in "+locale);
      await vpage.close();
    }
  }finally{await fastVisitor.close();}


  // Overview video direct upload: one MP4 input auto-adds and auto-selects it.
  // No per-file approval, poster upload, or developer intervention is needed.
  await page.locator(".opal-overview-video-upload input[type=file]").setInputFiles({
    name:"hotel-overview.mp4",mimeType:"video/mp4",buffer:mp4Fixture
  });
  const filmPreview=page.locator(".opal-overview-video-admin-preview");
  await filmPreview.waitFor({state:"attached"});
  const newOverviewFilm=await filmPreview.getAttribute("src");
  check(Boolean(newOverviewFilm?.startsWith("/api/cms/video/")),
    "Overview upload must automatically select the uploaded video");
  const filmPrivateVisitor=await browser.newContext();
  try{
    check((await filmPrivateVisitor.request.get(origin+newOverviewFilm)).status()===404,
      "Unpublished Overview video must stay private");
  }finally{await filmPrivateVisitor.close();}
  // Owner preview is deliberately based on the LAST SAVED draft; the
  // one-click publish path does not require this optional preview step.
  await page.getByRole("button",{name:"حفظ المسودة"}).click();
  await page.getByText("تم حفظ المسودة ✅",{exact:false}).waitFor();
  const privateFilm=await context.newPage();
  try{
    await privateFilm.goto(origin+"/ar/preview",{waitUntil:"domcontentloaded"});
    check(await privateFilm.locator(".opal-story-film-frame video").getAttribute("src")===newOverviewFilm,
      "Owner private AR preview should show the newly uploaded film beside story text");
  }finally{await privateFilm.close();}
  page.once("dialog",dialog=>void dialog.accept());
  await page.getByRole("button",{name:"حفظ ونشر الآن"}).click();
  await page.getByText("تم الحفظ والنشر ✅",{exact:false}).waitFor();
  const filmVisitor=await browser.newContext();
  try{
    check((await filmVisitor.request.get(origin+newOverviewFilm,{headers:{Range:"bytes=0-15"}})).status()===206,
      "Published Overview movie should support on-demand byte ranges");
    for(const locale of ["ar","en"]){
      const vpage=await filmVisitor.newPage();
      await vpage.goto(origin+"/"+locale,{waitUntil:"domcontentloaded"});
      const video=vpage.locator(".opal-story-film-frame video");
      check(await video.count()===1,"Overview should show editorial video in "+locale);
      check(await video.getAttribute("src")===newOverviewFilm,
        "Overview must use the uploaded film in "+locale);
      check(await video.getAttribute("preload")==="none",
        "Video must not preload the full film for "+locale);
      check(await vpage.locator(".opal-story-film-start").count()===1,
        "Visitor should see a clear click-to-play control for "+locale);
      check(await vpage.locator(".opal-story-inset").count()===0,
        "Don't overlay the old secondary photo over film in "+locale);
      await vpage.close();
    }
  }finally{await filmVisitor.close();}
  const filmMobile=await context.newPage();
  await filmMobile.setViewportSize({width:390,height:844});
  try{
    await filmMobile.goto(origin+"/ar/preview",{waitUntil:"domcontentloaded"});
    // Wait for the client render instead of sampling once right after
    // domcontentloaded; the one-shot isVisible() made this check flaky.
    const filmShown=await filmMobile.locator(".opal-story-film-frame")
      .waitFor({state:"visible",timeout:15000}).then(()=>true,()=>false);
    check(filmShown,"Mobile Overview film should remain visible and responsive");
    await filmMobile.screenshot({path:path.join(dir,"owner-overview-film-mobile.png"),animations:"disabled"});
  }finally{await filmMobile.close();}

  await page.screenshot({path:path.join(dir,"owner-sections.png"),fullPage:true,animations:"disabled"});

  // Finish with an actual publication revocation after warming the published snapshot.
  const revocationVisitor=await browser.newContext();
  try{
    const snapshot=(await (await context.request.get(origin+"/api/admin/cms")).json()).draft;
    // Use a currently public approved overview video; its publication gate is
    // independent of the legacy hero/room fallback assignments.
    check((await revocationVisitor.request.get(origin+newOverviewFilm,{headers:{Range:"bytes=0-15"}})).status()===206,
      "Warm public snapshot before removing overview film");
    snapshot.media.visual.placements.overviewVideo="";
    const saved=await context.request.put(origin+"/api/admin/cms",{
      headers:{Origin:origin,"Content-Type":"application/json"},
      data:{document:snapshot,expectedRevision:snapshot.revision}
    });
    check(saved.status()===200,"Save removal as draft");
    check((await revocationVisitor.request.get(origin+newOverviewFilm,{headers:{Range:"bytes=0-15"}})).status()===206,
      "Draft removal must not alter current publication");
    const revised=(await saved.json()).draft;
    const published=await context.request.post(origin+"/api/admin/cms/publish",{
      headers:{Origin:origin,"Content-Type":"application/json"},data:{expectedRevision:revised.revision}
    });
    check(published.status()===200,"Publish removal");
    check((await revocationVisitor.request.get(origin+newOverviewFilm,{headers:{Range:"bytes=0-15"}})).status()===404,
      "Published removal must immediately revoke server access even with a warm snapshot");
    console.log("PUBLISHED SNAPSHOT REVOCATION PASS");
  }finally{await revocationVisitor.close();}

  await page.getByRole("button",{name:/تسجيل الخروج/}).click();
  // Logout clears the HttpOnly cookie asynchronously; the login screen is
  // rendered only after the server has acknowledged cookie expiry.
  await page.getByRole("heading",{name:"إدارة محتوى الفندق"}).waitFor();
  const logout=await context.request.get(origin+"/api/admin/cms");
  check(logout.status()===401,"Logout must revoke private content access");
  check(errors.length===0,"Browser errors: "+errors.join("; "));
  console.log(JSON.stringify({cmsPassed:true,publicStableBeforePublish:true,
    draftPreview:true,publishedInstantly:true,sectionControl:true,history:true,uploadSecurity:true,logoLocales:true,heroFilm:true,filmRange:true,mediaV2:true,thumbnailPicker:true,overviewVideo:true,mobilePicker:true,logout:true}));
}catch(error){
  console.error("CMS integration failed:",error);
  process.exitCode=1;
}finally{
  await browser.close();
}
