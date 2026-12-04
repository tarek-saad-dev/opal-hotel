import type {Availability} from "./opal-api";
export function toggleRoom(cart:readonly number[],number:number):number[]{
 if(!Number.isSafeInteger(number)||number<1||number>20)return [...cart];
 return cart.includes(number)?cart.filter(n=>n!==number):[...cart,number];
}
export function roomCartTotal(quotes:readonly (Pick<Availability,"total_estimate"|"currency">|undefined)[]):{amount:string;currency:string}|null{
 if(!quotes.length)return null;
 let cents=BigInt(0),currency="";
 for(const quote of quotes){
  if(!quote||typeof quote.total_estimate!=="string"||!/^\d{1,15}(?:\.\d{1,2})?$/.test(quote.total_estimate)||typeof quote.currency!=="string"||!/^[A-Z]{3}$/.test(quote.currency)||currency&&currency!==quote.currency)return null;
  currency=quote.currency;
  const [whole,fraction=""]=quote.total_estimate.split(".");
  cents+=BigInt(whole)*BigInt(100)+BigInt(fraction.padEnd(2,"0"));
 }
 return {amount:(cents/BigInt(100)).toString()+"."+(cents%BigInt(100)).toString().padStart(2,"0"),currency};
}

export type RoomCartItem={number:number;guests:number};
export function toggleCartRoom(cart:readonly RoomCartItem[],number:number):RoomCartItem[]{
 if(!Number.isSafeInteger(number)||number<1||number>20)return [...cart];
 return cart.some(r=>r.number===number)?cart.filter(r=>r.number!==number):[...cart,{number,guests:1}];
}
export function changeCartGuests(cart:readonly RoomCartItem[],number:number,delta:number,capacity:number):RoomCartItem[]{
 if(!Number.isSafeInteger(capacity)||capacity<1||!Number.isSafeInteger(delta))return [...cart];
 return cart.map(r=>r.number===number?{...r,guests:Math.max(1,Math.min(capacity,r.guests+delta))}:r);
}
export const totalCartGuests=(cart:readonly RoomCartItem[])=>cart.reduce((sum,r)=>sum+r.guests,0);

/** Fill only the newly added room, preserving earlier guest allocations. */
export function togglePartyRoom(cart:readonly RoomCartItem[],number:number,party:number,capacity:number):RoomCartItem[]{
 if(cart.some(r=>r.number===number))return toggleCartRoom(cart,number);
 if(!Number.isSafeInteger(number)||number<1||number>20||!Number.isSafeInteger(capacity)||capacity<1||!Number.isSafeInteger(party)||party<1)return [...cart];
 return [...cart,{number,guests:Math.max(1,Math.min(capacity,party-totalCartGuests(cart)))}];
}
