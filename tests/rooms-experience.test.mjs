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

test("Homepage rooms use active backend inventory and approved media, never historical room cards",()=>{
  const src=read("src/components/PoolsideCatalog.tsx");
  assert.match(src,/api\.accommodations\(/);
  assert.match(src,/api\.accommodation\(p\.slug_en/);
  assert.match(src,/p\.is_active===true/);
  assert.match(src,/countPhysicalRooms\(full\)/);
  assert.match(src,/roomCount!==null/);
  assert.match(src,/filter\(i=>media\.isReal\(i\)\)/);
  assert.match(src,/bookingPath\(locale,kind,slug\)/);
  assert.doesNotMatch(read("src/components/HotelExperience.tsx"),/<PremiumRooms/);
  assert.doesNotMatch(read("src/lib/hotel-content.ts"),/40\s+(?:air-conditioned\s+)?rooms|40\s+غرفة/);
});
test("Historical room slugs remain media storage keys only; booking uses actual backend types",()=>{
  const slots=read("src/lib/room-concepts.ts");
  assert.match(slots,/\.\.\.roomTypes\.map\(room=>/);
  assert.match(slots,/"light-and-stillness"/);
  assert.doesNotMatch(read("src/lib/booking-preview.ts"),/roomTypes/);
  assert.doesNotMatch(read("src/components/BookingExperience.tsx"),/roomTypes|getRoomType/);
  const booking=read("src/components/PoolsideBooking.tsx");
  assert.match(booking,/stays\.map\(p=>/);
  assert.match(booking,/product_type:"bubble_stay"/);
  assert.match(booking,/bubbles:selectedAllocations/);
});
