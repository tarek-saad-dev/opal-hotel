import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
test("hero autoplay waits for decoded poster and initial page, manual playback remains direct",()=>{
 const video=read("src/components/HeroVideo.tsx");
 assert.match(video,/manualPlay\|\|\(allowAutoplay&&decodedPoster===poster&&pageLoaded\)/);
 assert.match(video,/image\.decode\(\)/);
 assert.match(video,/document\.readyState==="complete"/);
 assert.match(video,/effectiveType==="4g"/);
 assert.match(read("scripts/capture-cms.mjs"),/HERO POSTER PRIORITY PASS/);
});
test("single room-map warmup defers speculative navigation until load or intent",()=>{
 const hero=read("src/components/PremiumMasthead.tsx");
 const catalog=read("src/components/PoolsideCatalog.tsx");
 assert.match(hero,/requestIdleCallback\(warmRoomMap\)/);
 assert.match(hero,/router\.prefetch\(mapHref\)/);
 assert.match(hero,/href=\{mapHref\} prefetch=\{false\} onMouseEnter=\{warmRoomMap\} onFocus=\{warmRoomMap\}/);
 assert.match(catalog,/href=\{roomMapPath\(locale\)\} prefetch=\{false\}/);
 assert.match(read("src/app/[locale]/page.tsx"),/rel="preconnect" href=\{poolside\.origin\}/);
});
test("font stylesheet starts in document head rather than late CSS import",()=>{
 assert.match(read("src/app/layout.tsx"),/rel="stylesheet" href="https:\/\/fonts\.googleapis\.com/);
 assert.doesNotMatch(read("src/app/premium.css"),/@import url\("https:\/\/fonts\.googleapis\.com/);
});
