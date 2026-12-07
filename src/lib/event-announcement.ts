import type { EventAnnouncement,EventLanding,OpalLocale } from "./opal-api";
export function announcementView(value:EventAnnouncement|null,locale:OpalLocale,origin:string){
 if(!value||!["card","banner"].includes(value.type)||typeof value.edition_slug!=="string"||!value.edition_slug.trim())return null;
 const title=locale==="ar"?value.title_ar:value.title_en;
 if(typeof title!=="string"||!title.trim())return null;
 const path=value.landing_path;
 if(typeof path!=="string"||!/^\/(?:en\/|ar\/)?events\/[^/?#\\]+\/?$/.test(path))return null;
 let slug:string;
 try{slug=decodeURIComponent(path.replace(/^\/(?:en\/|ar\/)?events\//,"").replace(/\/$/,""));}catch{return null;}
 if(slug!==value.edition_slug||slug==="."||slug===".."||/[\/\\\u0000-\u001f]/.test(slug))return null;
 let image:string|null=null;
 try{if(value.image_url){const u=new URL(value.image_url);if(u.origin===new URL(origin).origin&&!u.username&&!u.password&&["https:","http:"].includes(u.protocol))image=u.href;}}catch{}
 const description=locale==="ar"?value.description_ar:value.description_en;
 return {editionId:value.event_edition_id,slug,type:value.type,title,description:typeof description==="string"?description:null,image,href:"/"+locale+"/events/"+encodeURIComponent(slug)};
}

/** Details can enrich the public announcement, never authorize a booking on their own. */
export function announcementDetails(view:NonNullable<ReturnType<typeof announcementView>>,data:EventLanding|null,locale:OpalLocale,bookingEnabled:boolean){
 if(!data||typeof data!=="object"||data.slug!==view.slug||data.event_edition_id!==view.editionId||!("packages" in data)||data.is_preview!==false||!["sales_not_open","booking_open","sold_out","sales_closed"].includes(data.availability_state))return null;
 const ar=locale==="ar";
 const canBook=Boolean(bookingEnabled&&data.availability_state==="booking_open"&&data.public_sales_enabled===true&&data.purchase_enabled===true&&data.schedule_meta?.visit_date_required===false&&data.schedule_meta?.is_multi_day===false&&Array.isArray(data.packages)&&data.packages.some(p=>p.is_active===true&&p.is_purchasable===true));
 const status=({sales_not_open:ar?"قريبًا":"Coming soon",booking_open:canBook?(ar?"الحجز متاح":"Booking open"):(ar?"الحجز غير متاح":"Booking unavailable"),sold_out:ar?"نفدت التذاكر":"Sold out",sales_closed:ar?"أُغلق الحجز":"Sales closed"})[data.availability_state];
 const fmt=(value:string|null|undefined,options:Intl.DateTimeFormatOptions)=>value&&Number.isFinite(Date.parse(value))?new Intl.DateTimeFormat(ar?"ar-EG":"en-GB",{...options,timeZone:"Africa/Cairo"}).format(new Date(value)):null;
 return {canBook,status,day:fmt(data.event_starts_at||(data.schedule_meta?.resolved_visit_date?data.schedule_meta.resolved_visit_date+"T12:00:00Z":null),{weekday:"short",day:"numeric",month:"short",year:"numeric"}),start:fmt(data.event_starts_at,{hour:"numeric",minute:"2-digit"}),end:fmt(data.event_ends_at,{hour:"numeric",minute:"2-digit"})};
}
