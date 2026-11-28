import type { Accommodation,DayUse } from "@/lib/opal-api";
export type ProductKind="day_use"|"bubble_stay";
export type PoolsideProduct=DayUse|Accommodation;
export function productSlug(product:PoolsideProduct){return "slug" in product?product.slug:product.slug_en;}
export function productPath(locale:string,kind:ProductKind,slug:string){return "/"+locale+"/experiences/"+(kind==="day_use"?"day-use":"overnight")+"/"+encodeURIComponent(slug);}
export function bookingPath(locale:string,kind:ProductKind,slug:string){return "/"+locale+"/booking?"+new URLSearchParams({product:kind,slug});}
export function validProductSlug(slug:string){return /^[a-z0-9][a-z0-9-]{0,159}$/.test(slug);}

/** Counts physical rooms, not accommodation types or date-specific availability. */
export function physicalRoomCount(items:readonly Accommodation[]):number|null{
 const active=items.filter(p=>p.is_active===true);
 if(!active.length||active.some(p=>!Number.isSafeInteger(p.bubbles_count)||p.bubbles_count!<0)||new Set(active.map(p=>p.id)).size!==active.length)return null;
 const total=active.reduce((sum,p)=>sum+p.bubbles_count!,0);
 return Number.isSafeInteger(total)?total:null;
}
