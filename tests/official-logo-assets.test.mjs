import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url));
const source=p=>read(p).toString("utf8");
test("Official brand icons are local, lightweight and have valid dimensions",()=>{
  for(const [name,size] of [["opal-icon-32.png",32],["opal-apple-touch-180.png",180]]){
    const buf=read("public/media/hotel/"+name);
    assert.equal(buf.toString("hex",0,8),"89504e470d0a1a0a");
    assert.equal(buf.readUInt32BE(16),size);
    assert.equal(buf.readUInt32BE(20),size);
    assert.ok(buf.length<16000);
  }
  const logo=read("public/media/hotel/opal-logo.webp");
  assert.equal(logo.toString("ascii",0,4),"RIFF");
  assert.equal(logo.toString("ascii",8,12),"WEBP");
  assert.equal(logo.readUInt32LE(4)+8,logo.length);
  assert.ok(logo.length<16000);
  for(const name of ["opal-mark.svg"]){
    const svg=source("public/media/hotel/"+name);
    assert.match(svg,/<svg[^>]+viewBox=/);
    assert.doesNotMatch(svg,/<script|<foreignObject|href=|<image/i);
    assert.ok(svg.length<12000);
  }
});
test("Global favicon metadata and all default logo surfaces use the bundled identity",()=>{
  const layout=source("src/app/layout.tsx");
  assert.match(layout,/icons:\s*\{/);
  for(const id of ["HOTEL_MARK_SRC","HOTEL_FAVICON_PNG","HOTEL_APPLE_ICON"])assert.ok(layout.includes(id));
  assert.ok(source("src/components/PremiumMasthead.tsx").includes("hotelBrand.officialLogoSrc"));
  assert.ok(source("src/components/PremiumClosing.tsx").includes("hotelBrand.fullLogoSrc"));
  assert.ok(source("src/components/AdminCms.tsx").includes("HOTEL_MARK_SRC"));
  assert.ok(source("src/components/OpalLoadingVisual.tsx").includes("HOTEL_MARK_SRC"));
  assert.ok(source("src/components/CmsProvider.tsx").includes("hasApprovedCmsLogo(cms)?cms.media.logo:hotelBrand.officialLogoSrc"));
});
