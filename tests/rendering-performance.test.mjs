import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
test("CMS consumers reuse the provider's derived media and section visibility",()=>{
 const cms=read("src/components/CmsProvider.tsx");
 assert.match(cms,/useMemo\(\(\)=>deriveHotelMedia\(value,preview\),\[value,preview\]\)/);
 assert.match(cms,/HotelMediaContext.Provider value=\{media\}/);
 assert.match(cms,/VisibleSectionsContext.Provider value=\{sections\}/);
 assert.match(cms,/shared\?\?deriveHotelMedia\(cms,false\)/);
 assert.match(cms,/const lookup=\(src:string\)=>preview\?assets.get\(src\):approved.get\(src\)/);
 assert.match(cms,/visual.assets.filter\(asset=>asset.approved\)/);
});
test("Homepage shares only request-scoped published CMS reads",()=>{
 const page=read("src/app/[locale]/page.tsx");
 assert.match(page,/const readHomePublished=cache\(\(\)=>readPublished\(\)\)/);
 assert.equal((page.match(/await readHomePublished\(\)/g)||[]).length,2);
 assert.match(page,/dynamic="force-dynamic"/);
});
test("Public layout excludes owner media-studio CSS and handles image failures without a global mutation scan",()=>{
 assert.doesNotMatch(read("src/app/layout.tsx"),/media-studio\.css/);
 assert.match(read("src/app/admin/layout.tsx"),/media-studio\.css/);
 const home=read("src/components/HotelExperience.tsx");
 assert.doesNotMatch(home,/new MutationObserver/);
 assert.match(home,/document.addEventListener\("error",onImageError,true\)/);
 assert.match(home,/document.removeEventListener\("error",onImageError,true\)/);
 assert.match(home,/img.complete&&img.naturalWidth===0/);
});
