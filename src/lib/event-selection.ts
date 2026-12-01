import type {EventLandingFull,EventAvailability} from "./opal-api";
export type EventQuantities=Record<number,number>;
export function eventDate(landing:EventLandingFull,selected:string):string|null{
 const s=landing.schedule_meta;
 if(s.is_single_day)return s.resolved_visit_date;
 return s.is_multi_day&&landing.date_availability.some(d=>d.visit_date===selected&&d.bookable&&!d.is_past&&!d.sold_out)?selected:null;
}
export function eventSelection(landing:EventLandingFull,availability:EventAvailability|null,quantities:EventQuantities){
 const enabled=landing.availability_state==="booking_open"&&!landing.is_preview&&landing.purchase_enabled===true&&landing.public_sales_enabled===true&&availability?.availability_state==="booking_open"&&availability.sales_enabled===true;
 const caps=new Map((availability?.packages??[]).map(p=>[p.id,p]));
 const rows=landing.packages.filter(p=>p.is_active).map(p=>{
  const fresh=caps.get(p.id);
  const allowed=!!(enabled&&p.is_purchasable&&fresh?.is_purchasable);
  const cap=allowed?fresh!.max_purchasable_units:0;
  const q=quantities[p.id]??0;
  const quantity=Number.isSafeInteger(q)&&q>=0?Math.min(q,cap??Number.MAX_SAFE_INTEGER):0;
  return {...p,allowed,cap,quantity};
 });
 const guests=rows.reduce((n,p)=>n+p.quantity*p.guests_per_package,0);
 const total=rows.reduce((n,p)=>n+p.quantity*Number(p.website_price),0);
 const remaining=availability?.remaining_guest_capacity??null;
 const withinCapacity=Number.isSafeInteger(guests)&&guests>0&&(remaining===null||guests<=remaining);
 const valid=!!enabled&&withinCapacity&&Number.isFinite(total)&&total>=0;
 return {rows,guests,total,remaining,valid};
}
