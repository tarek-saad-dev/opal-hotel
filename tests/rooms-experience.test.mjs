import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
const read = path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("Retired room concept routes redirect to the homepage rooms section",()=>{
  for(const file of ["src/app/[locale]/rooms/page.tsx","src/app/[locale]/rooms/[slug]/page.tsx"]){
    const src=read(file);
    assert.ok(src.includes("permanentRedirect(`/${locale}#rooms`)"));
  }
  assert.ok(!existsSync(new URL("../src/components/RoomsExperience.tsx",import.meta.url)));
});

test("Room slots are storage keys only, not invented room types",()=>{
  const src=read("src/lib/room-concepts.ts");
  assert.ok(src.includes("They are not room types"));
  assert.ok(!src.includes("introduction"));
  for(const slug of ["light-and-stillness","quiet-comforts","slow-mornings"])assert.ok(src.includes(slug));
});

test("Offline room section is editorial only; inventory is backend-authoritative",()=>{
  const src=read("src/components/PremiumSections.tsx");
  const fallback=src.slice(src.indexOf("export function PremiumRooms"),src.indexOf("type GalleryProps"));
  assert.ok(!fallback.includes("c.roomFacts.count"));
  assert.ok(!fallback.includes("roomTypes.map"));
  assert.ok(!fallback.includes("/booking?room="));
  assert.ok(fallback.includes("filter(index=>media.isReal(index))"));
  assert.ok(fallback.includes('href="#contact"'));
  assert.ok(fallback.includes('data-room-catalog="not-connected"'));
  const content=read("src/lib/hotel-content.ts");
  assert.doesNotMatch(content,/40 rooms|40 غرفة|40 air-conditioned|الأربعون/);
  const catalog=read("src/components/PoolsideCatalog.tsx");
  assert.ok(catalog.includes("physicalRoomCount(stays)"));
  assert.ok(catalog.includes("mappedKinds.map"));
  assert.ok(catalog.includes('renderGroup("bubble_stay",otherStays)'));
});
test("Retired room definitions remain compatible with historical CMS media and legacy request URLs",()=>{
  const src=read("src/lib/room-types.ts");
  for(const slug of ["single-garden-view","double-private-bathroom","deluxe-double-twin",
    "triple-garden-view","one-bedroom-suite","family-suite"])assert.ok(src.includes(`slug: "${slug}"`),slug);
  for(const size of ["sizeM2: 25","sizeM2: 19","sizeM2: 44","sizeM2: 60","sizeM2: 39"])assert.ok(src.includes(size),size);
  assert.ok(src.includes('ar: "جناح عائلي"'));
  // Each room type gets its own CMS photo slot; legacy slots stay valid.
  const slots=read("src/lib/room-concepts.ts");
  assert.ok(slots.includes("...roomTypes.map(room=>"));
  assert.ok(slots.includes('"light-and-stillness"'));
  // Booking accepts a preselected room type and sends it to the API.
  assert.ok(read("src/lib/booking-preview.ts").includes("roomTypes.some(item=>item.slug===room)"));
  assert.ok(read("src/components/BookingExperience.tsx").includes("rooms,roomType,"));
});
