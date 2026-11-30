import assert from "node:assert/strict";

// Drive the actual shared calendar, never mutate hidden input values.
export async function chooseRoomMapDates(page,locale,checkin,checkout){
 const ar=locale==="ar";
 const arrival=page.locator("#room-map-checkin");
 await arrival.click();
 const dialog=page.getByRole("dialog",{name:ar?"اختر تاريخ الوصول والمغادرة":"Choose your check-in and check-out dates"});
 await dialog.waitFor();
 async function select(day){
  const target=dialog.locator('[data-day="'+day+'"]');
  for(let step=0;step<20;step++){
   if(await target.count()){await target.click();return;}
   const first=await dialog.locator("[data-day]").first().getAttribute("data-day");
   await dialog.getByRole("button",{name:day<first?(ar?"الشهر السابق":"Previous month"):(ar?"الشهر التالي":"Next month"),exact:true}).click();
  }
  throw Error("Calendar day not reached: "+day);
 }
 await select(checkin);
 await select(checkout);
 await dialog.waitFor({state:"hidden"});
 assert.equal(await page.locator('input[name="checkin"]').inputValue(),checkin);
 assert.equal(await page.locator('input[name="checkout"]').inputValue(),checkout);
}
