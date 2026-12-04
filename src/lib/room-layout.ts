import type { Accommodation,Bubble } from "@/lib/opal-api";
export const roomKinds=["single","double","triple"] as const;
export type RoomKind=typeof roomKinds[number];
export const roomKindNames:Record<RoomKind,{en:string;ar:string}>={single:{en:"Single Room",ar:"غرفة فردية"},double:{en:"Double Room",ar:"غرفة مزدوجة"},triple:{en:"Triple Room",ar:"غرفة ثلاثية"}};
export const isRoomKind=(value:unknown):value is RoomKind=>roomKinds.some(k=>k===value);
export const kindForNumber=(n:number):RoomKind=>n<=2?"single":n<=9?"double":"triple";
// Schematic coordinates transcribed from the owner-provided one-page layout.
// Preserve physical left/right in Arabic; not to scale. No door or interior dimensions supplied.
export const roomPlan=Array.from({length:20},(_,i)=>{
 const number=i+1,kind=kindForNumber(number);
 if(number<=9)return {number,kind,x:650,y:40+(9-number)*74,w:102,h:74};
 if(number<=13)return {number,kind,x:650-(number-9)*102,y:40,w:102,h:74};
 return {number,kind,x:42,y:204+(number-14)*66,w:102,h:66};
});
export const roomMediaKey=(kind:RoomKind)=>"layout-room-"+kind;
export const roomMapPath=(locale:string,kind?:RoomKind)=>"/"+locale+"/rooms-map"+(kind?"?type="+kind:"");
const aliases:Record<RoomKind,readonly string[]>={
 single:["single","single-room","one-bed-bubble","one-bed-room","single room"],
 double:["double","double-room","two-bed-bubble","two-bed-room","double room"],
 triple:["triple","triple-room","three-bed-bubble","three-bed-room","triple room"]
};
// Only exact stable aliases; never infer type from max_guests (not bed count).
export function matchRoomTypes(items:readonly Accommodation[]):Partial<Record<RoomKind,Accommodation>>{
 const matched:Partial<Record<RoomKind,Accommodation>>={};
 const classify=(p:Accommodation)=>roomKinds.filter(kind=>aliases[kind].some(a=>a===p.slug_en?.trim().toLowerCase()||a===p.name_en?.trim().toLowerCase()));
 for(const kind of roomKinds){
  const candidates=items.filter(p=>p&&p.is_active===true&&classify(p).length===1&&classify(p)[0]===kind);
  if(candidates.length===1)matched[kind]=candidates[0];
 }
 return matched;
}
// Only an explicit public room code, never database ID or list position.
export function roomNumberFromCode(code:unknown):number|null{
 if(typeof code!=="string"||!/^(?:(?:room|bubble|b|r)[ -]?)?0*(?:[1-9]|1[0-9]|20)$/i.test(code.trim()))return null;
 const n=Number(code.trim().match(/\d+$/)?.[0]);return n>=1&&n<=20?n:null;
}
export function mapAvailableUnits(units:readonly Bubble[],kind:RoomKind,typeId:number){
 const mapped=new Map<number,Bubble>(),ambiguous=new Set<number>();
 const seenIds=new Map<number,number>();
 if(!Array.isArray(units))return mapped;
 for(const unit of units){
  if(!unit||typeof unit!=="object")continue;
  const n=roomNumberFromCode(unit.code);
  if(n===null||kindForNumber(n)!==kind||unit.accommodation_type_id!==typeId||!Number.isSafeInteger(unit.id)||unit.id<=0)continue;
  const previous=seenIds.get(unit.id);
  if(previous!==undefined&&previous!==n){ambiguous.add(previous);mapped.delete(previous);ambiguous.add(n);mapped.delete(n);continue;}
  seenIds.set(unit.id,n);
  if(mapped.has(n)){ambiguous.add(n);mapped.delete(n);}
  else if(!ambiguous.has(n))mapped.set(n,unit);
 }
 return mapped;
}

export type ExactRoom={number:number;id:number};
export function parseExactRoom(number:unknown,id:unknown):ExactRoom|null{
 if(typeof number!=="string"||typeof id!=="string"||!/^(?:[1-9]|1[0-9]|20)$/.test(number)||!/^[1-9][0-9]*$/.test(id)||!Number.isSafeInteger(Number(id)))return null;
 return {number:Number(number),id:Number(id)};
}
export function exactRoomUnit(product:Accommodation|undefined,result:import("@/lib/opal-api").Availability|undefined,requested:ExactRoom):Bubble|undefined{
 if(!product||!result?.availability||!Number.isSafeInteger(result.available_bubbles)||result.available_bubbles<1)return undefined;
 const kind=kindForNumber(requested.number);
 if(matchRoomTypes([product])[kind]!==product)return undefined;
 const unit=mapAvailableUnits(result.bubbles,kind,product.id).get(requested.number);
 const known=mapAvailableUnits(product.bubbles??[],kind,product.id).get(requested.number);
 return unit?.id===requested.id&&(!known||known.id===unit.id)?unit:undefined;
}
export function exactRoomBookingPath(locale:string,product:Accommodation,room:ExactRoom,checkin:string,checkout:string,guests:number){
 return "/"+locale+"/booking?"+new URLSearchParams({product:"bubble_stay",slug:product.slug_en,roomNumber:String(room.number),unitId:String(room.id),checkin,checkout,adults:String(guests),children:"0"});
}


// Preserve Laravel's decimal strings; never calculate or coerce a stay quote locally.
export function roomMoneyLabel(value:unknown,currency:unknown):string|null{
 return typeof value==="string"&&/^\d+(?:\.\d{1,2})?$/.test(value)&&typeof currency==="string"&&/^[A-Z]{3}$/.test(currency)?currency+" "+value:null;
}

export const MAX_MAP_ROOMS=roomPlan.length;
export const MAX_ROOM_GUESTS=8;
export const MAX_PARTY_GUESTS=MAX_MAP_ROOMS*MAX_ROOM_GUESTS;
export function parsePartySize(raw:unknown):number|null{
 if(typeof raw!=="string"||!/^[1-9][0-9]{0,2}$/.test(raw))return null;
 const n=Number(raw);return n<=MAX_PARTY_GUESTS?n:null;
}
export type ExactRoomStay=ExactRoom&{guests:number};
export function parseExactRoomCart(raw:unknown):ExactRoomStay[]|null{
 if(typeof raw!=="string"||raw.length>1000)return null;
 const parts=raw.split(",");
 if(!parts.length||parts.length>MAX_MAP_ROOMS)return null;
 const rooms:ExactRoomStay[]=[];
 for(const part of parts){
  const [number,id,guests,...rest]=part.split(":");
  const room=parseExactRoom(number,id);
  if(!room||rest.length||!/^([1-8])$/.test(guests??"")||rooms.some(r=>r.number===room.number||r.id===room.id))return null;
  rooms.push({...room,guests:Number(guests)});
 }
 return rooms;
}
export const encodeExactRoomCart=(rooms:readonly ExactRoomStay[])=>rooms.map(r=>r.number+":"+r.id+":"+r.guests).join(",");
export function exactRoomCartBookingPath(locale:string,rooms:readonly ExactRoomStay[],checkin:string,checkout:string){
 return "/"+locale+"/booking?"+new URLSearchParams({product:"bubble_stay",rooms:encodeExactRoomCart(rooms),checkin,checkout});
}

/** Navigation draft only: no personal details, prices, tokens or booking references. */
export type RoomMapDraftItem={number:number;guests:number};
export function parseRoomMapDraft(raw:unknown):RoomMapDraftItem[]|null{
 if(typeof raw!=="string"||raw.length>100)return null;
 if(raw==="")return [];
 const parts=raw.split(",");
 if(parts.length>MAX_MAP_ROOMS)return null;
 const rooms:RoomMapDraftItem[]=[];
 for(const part of parts){
  if(!/^(?:[1-9]|1[0-9]|20):[1-8]$/.test(part))return null;
  const [number,guests]=part.split(":").map(Number);
  if(rooms.some(r=>r.number===number))return null;
  rooms.push({number,guests});
 }
 return rooms;
}
export function roomMapDraftPath(locale:string,rooms:readonly RoomMapDraftItem[],checkin:string,checkout:string,party?:number){
 const draft=rooms.map(r=>r.number+":"+r.guests).join(",");
 const query=new URLSearchParams({draft,checkin,checkout});
 if(party!==undefined&&parsePartySize(String(party))!==null)query.set("party",String(party));
 return roomMapPath(locale)+"?"+query;
}
