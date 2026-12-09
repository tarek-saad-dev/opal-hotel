/** Public Laravel booking contract, baseline 30b96ba. No privileged endpoints. */
export type OpalLocale = "en" | "ar";
export type Gateway = "paymob" | "mock";
export type DayUse = { id:number; slug:string; name_en:string; name_ar:string; description_en:string|null; description_ar:string|null; price_per_guest:string; currency:string; is_active:boolean };
export type Bubble = { id:number; code:string; name_en?:string; name_ar?:string; status:string; accommodation_type_id:number };
export type Accommodation = { id:number; slug_en:string; slug_ar:string; name_en:string; name_ar:string; description_en:string|null; description_ar:string|null; max_guests:number; price_per_night:string; currency:string; is_active:boolean; bubbles_count?:number; bubbles?:Bubble[] };
export type Availability = { availability:boolean; available_bubbles:number; price_per_night:string; total_estimate:string; currency:string; bubbles:Bubble[] };
export type Guest = { guest_name:string; guest_email:string; guest_phone:string };
export type Allocation = { accommodation_type_id:number; bubble_id:number|null; guests:number };
export type BookingInput = Guest & ({ product_type:"day_use"; guests:number; visit_date:string; day_use_product_id:number } | { product_type:"bubble_stay"; guests:number; check_in:string; check_out:string; random_assignment:boolean; bubbles:Allocation[] });
export type BookingStatus = "pending_payment"|"paid"|"confirmed"|"checked_in"|"pending_check_out"|"checked_out"|"completed"|"failed"|"cancelled"|"expired"|"no_show";
export type Booking = {provenance_unverified?:boolean; booking_reference:string; booking_code:string; product_type:"day_use"|"bubble_stay"; status:BookingStatus; total:string; currency:string; guests:number; hold_expires_at:string|null; payment_expires_at:string|null; operational_status?:string; gateway?:Gateway;payment_gateway?:Gateway;payment?:{status:string;gateway?:Gateway}|null; tickets_count?:number; tickets?:{ticket_code:string; type:string; title:string; valid_from:string; valid_to:string}[] };
export type Ticket = { booking_reference:string; booking_code:string; status:BookingStatus; guest_name:string; product_type:Booking["product_type"] };

// Events contract, backend handover 2026-12-01. Keep hospitality callers isolated.
export type EventAnnouncement={type:"card"|"banner";title_en:string;title_ar:string;description_en:string|null;description_ar:string|null;image_url:string|null;event_edition_id:number;edition_slug:string;landing_path:string};
export type EventAvailabilityState="sales_not_open"|"booking_open"|"sold_out"|"sales_closed"|"archived"|"cancelled";
export type ScheduleMeta={event_start_date:string|null;event_end_date:string|null;is_single_day:boolean;is_multi_day:boolean;visit_date_required:boolean;resolved_visit_date:string|null;duration_days:number|null;timezone:string};
export type EventDateAvailabilityRow={visit_date:string;bookable:boolean;capacity_mode:"limited"|"unlimited";capacity_source:"override"|"default"|"edition_legacy";unlimited:boolean;effective_capacity:number|null;remaining:number|null;sold_out:boolean;is_past:boolean;unavailability_reason:"past_date"|"sold_out"|null};
export type EventPackageAvailability={id:number;remaining_units:number|null;is_purchasable:boolean;max_purchasable_units:number|null};
export type EventPackagePublic=EventPackageAvailability&{name_en:string;name_ar:string;description_en:string|null;description_ar:string|null;guests_per_package:number;website_price:string;image_url:string|null;is_active:boolean};
export type EventLandingFull={availability_state:Exclude<EventAvailabilityState,"archived"|"cancelled">;slug:string;event_edition_id:number;name_en:string;name_ar:string;description_en:string|null;description_ar:string|null;cover_url:string|null;gallery:{url:string;sort_order:number}[];event_starts_at:string|null;event_ends_at:string|null;admission_opens_at:string|null;admission_closes_at:string|null;sales_opens_at:string|null;sales_closes_at:string|null;currency:string;packages:EventPackagePublic[];remaining_guest_capacity:number|null;unlimited:boolean;schedule_meta:ScheduleMeta;date_availability:EventDateAvailabilityRow[];public_sales_enabled:boolean;purchase_enabled:boolean;is_preview:boolean};
export type EventLandingStatusOnly={availability_state:"archived"|"cancelled";slug:string;name_en:string;name_ar:string;event_edition_id:number;is_cancelled:boolean;public_sales_enabled:boolean;purchase_enabled:false};
export type EventLanding=EventLandingFull|EventLandingStatusOnly;
export type EventPreviewScope="landing"|"card"|"banner";
export type EventLandingPreview=EventLandingFull&{is_preview:true;preview_scope:"landing";purchase_enabled:false;public_sales_enabled:false};
export type EventAnnouncementPreview=Omit<EventAnnouncement,"title_en"|"title_ar">&{title_en:string|null;title_ar:string|null;is_preview:true;preview_scope:"card"|"banner"};
export type EventAvailability={availability_state:EventAvailabilityState;remaining_guest_capacity:number|null;unlimited:boolean;visit_date:string|null;schedule_meta:ScheduleMeta;date_availability:EventDateAvailabilityRow[];packages:EventPackageAvailability[];sales_enabled:boolean};
export type EventBookingInput=Guest&{product_type:"event";event_edition_id:number;visit_date?:string;packages:{package_id:number;quantity:number}[]};
export type EventBookingItem={package_id:number;package_name_en:string|null;package_name_ar:string|null;quantity_purchased:number;quantity_active:number;guests_per_package:number;applied_unit_price:string;line_subtotal:string};
export type EventBookingCredential={type:"booking";booking_code:string;lookup_path:string;qr_payload_url:string};
export type EventPublicTicket={type:string;package_name_en:string|null;package_name_ar:string|null;guests_per_package:number|null;status:"valid"|"invalidated";valid_from:string|null;valid_to:string|null};
type EventBookingBase=Omit<Booking,"product_type"|"tickets">&{product_type:"event";operational_status:string;valid_from:string;valid_to:string;visit_date:string|null;event_edition_id:number;event_booking_items:EventBookingItem[];requires_payment:boolean};
export type EventBookingCreated=EventBookingBase&{channel:string;guest_name:string;guest_email:string|null;guest_phone:string|null};
export type EventBookingPublic=EventBookingBase&{provenance_unverified?:boolean;ticket_fulfillment_status:"pending"|"completed"|null;zero_total_confirmed:boolean;payment:{status:string}|null;tickets_count:number;tickets?:EventPublicTicket[];credential?:EventBookingCredential};
export type PublicBooking=Booking|EventBookingPublic;
export function eventPurchaseEnabled(landing:EventLanding,availability:EventAvailability):boolean{
  return landing.availability_state==="booking_open" && "is_preview" in landing && landing.is_preview===false && landing.public_sales_enabled===true && landing.purchase_enabled===true && availability.availability_state==="booking_open" && availability.sales_enabled===true;
}

export class OpalApiError extends Error {
  constructor(public status:number, public fields:Record<string,string[]>, public retryAfter:number|null, public traceId:string|null, public domainMessage:string|null=null) { super("Opal API request failed"); }
}
function record(x:unknown): x is Record<string,unknown> { return typeof x==="object" && x!==null && !Array.isArray(x); }
export function apiOrigin(value:string):string {
  const u=new URL(value);
  if(!["https:","http:"].includes(u.protocol)||u.username||u.password||u.pathname!=="/"||u.search||u.hash) throw new Error("OPAL API URL must be an HTTP(S) origin");
  return u.origin;
}
export function poolsideConnection(rawOrigin:string,rawGateway:string|undefined):{origin:string;gateway:Gateway}{
  const gateway:Gateway=rawGateway==="mock"?"mock":"paymob";
  if(rawGateway!==undefined&&rawGateway!==""&&rawGateway!=="mock"&&rawGateway!=="paymob")return {origin:"",gateway};
  try{
    const origin=apiOrigin(rawOrigin);
    const hostname=new URL(origin).hostname;
    const local=["localhost","127.0.0.1","[::1]"].includes(hostname);
    if(hostname.endsWith(".example")||hostname==="example.com"||(!local&&(!origin.startsWith("https://")||gateway==="mock")))return {origin:"",gateway};
    return {origin,gateway};
  }catch{return {origin:"",gateway};}
}
export function bookingGateway(value:unknown):Gateway|null {
  if(!record(value))return null;
  const fields=[value.gateway,value.payment_gateway,record(value.payment)?value.payment.gateway:undefined].filter(v=>v!==undefined&&v!==null);
  if(!fields.length||fields.some(v=>v!=="mock"&&v!=="paymob")||fields.some(v=>v!==fields[0]))return null;
  return fields[0] as Gateway;
}
export function paymentDestination(value:string,gateway:Gateway,origin:string):string {
  const url=new URL(value);
  if(url.username||url.password|| (gateway==="mock" ? url.origin!==apiOrigin(origin)||!["http:","https:"].includes(url.protocol) : url.protocol!=="https:")) throw new Error("Invalid payment URL");
  return url.href;
}
export const confirmedStatuses:readonly BookingStatus[]=["confirmed","checked_in","pending_check_out","checked_out","completed"];
export const unsuccessfulStatuses:readonly BookingStatus[]=["failed","cancelled","expired","no_show"];
export function isConfirmed(status:BookingStatus){return confirmedStatuses.includes(status);}
export function shouldPoll(status:BookingStatus){return status==="pending_payment"||status==="paid";}
export function makeOpalApi(origin:string,locale:OpalLocale,expectedGateway?:Gateway,provenance=false) {
  const base=apiOrigin(origin)+"/api/v1";
  async function request<T>(path:string, options:{method?:"GET"|"POST";body?:unknown;signal?:AbortSignal;previewToken?:string}={}):Promise<T>{
    const controller=new AbortController();
    const abort=()=>controller.abort();
    if(options.signal?.aborted) abort();
    options.signal?.addEventListener("abort",abort,{once:true});
    const timeout=setTimeout(abort,15000);
    try{
      const browserWrite=typeof window!=="undefined"&&options.method==="POST";
      const payment=browserWrite&&path.startsWith("/bookings/")&&path.endsWith("/pay");
      const recovery=provenance&&typeof window!=="undefined"&&!browserWrite&&path.startsWith("/bookings/");
      const endpoint=recovery?"/api/booking/status/"+path.slice("/bookings/".length):browserWrite&&path==="/bookings"?"/api/booking/create":payment?"/api/booking/pay/"+path.slice("/bookings/".length,-"/pay".length):base+path;
      const res=await fetch(endpoint,{method:options.method??"GET",headers:{Accept:"application/json","Accept-Language":locale,...(browserWrite&&path==="/bookings"&&expectedGateway?{"X-Opal-Booking-Gateway":expectedGateway}:{}),...(options.previewToken?{"X-Event-Preview-Token":options.previewToken}:{}),...(options.body===undefined?{}:{"Content-Type":"application/json"})},body:options.body===undefined?undefined:JSON.stringify(options.body),cache:"no-store",credentials:recovery||browserWrite&&(payment||path==="/bookings")?"same-origin":"omit",redirect:"error",signal:controller.signal});
      const payload:unknown=await res.json().catch(()=>null);
      if(!res.ok||!record(payload)||payload.success!==true||!("data" in payload)){
        const obj=record(payload)?payload:{};
        const fields:Record<string,string[]>={};
        if(record(obj.errors)) for(const [key,val] of Object.entries(obj.errors)){
          if(typeof val==="string") fields[key]=[val];
          else if(Array.isArray(val)) fields[key]=val.filter((x):x is string=>typeof x==="string");
        }
        const retry=res.headers.get("Retry-After");
        const seconds=retry===null?NaN:Number(retry);
        const delay=Number.isFinite(seconds)?seconds:retry?Math.ceil((Date.parse(retry)-Date.now())/1000):NaN;
        throw new OpalApiError(res.ok?502:res.status,fields,Number.isFinite(delay)?Math.max(1,delay):null,typeof obj.trace_id==="string"?obj.trace_id:null,typeof obj.message==="string"?obj.message:null);
      }
      return payload.data as T;
    }catch(e){if(e instanceof OpalApiError)throw e;throw new OpalApiError(0,{},null,null);}
    finally{clearTimeout(timeout);options.signal?.removeEventListener("abort",abort);}
  }
  const esc=encodeURIComponent;
  return {
    ping:()=>request<unknown>("/ping"),
    dayUse:(signal?:AbortSignal)=>request<DayUse[]>("/day-use",{signal}),
    accommodations:(signal?:AbortSignal)=>request<Accommodation[]>("/accommodations",{signal}),
    accommodation:(slug:string,signal?:AbortSignal)=>request<Accommodation>("/accommodations/"+esc(slug),{signal}),
    availability:(slug:string,checkIn:string,checkOut:string,guests:number,signal?:AbortSignal)=>request<Availability>("/accommodations/"+esc(slug)+"/availability?"+new URLSearchParams({check_in:checkIn,check_out:checkOut,guests:String(guests)}),{signal}),
    eventLandingPreview:(token:string,signal?:AbortSignal)=>request<EventLandingPreview>("/events/preview/landing",{previewToken:token,signal}),
    eventAnnouncementPreview:(scope:"card"|"banner",token:string,signal?:AbortSignal)=>request<EventAnnouncementPreview>("/events/preview/"+esc(scope),{previewToken:token,signal}),
    eventAnnouncement:(signal?:AbortSignal)=>request<EventAnnouncement|null>("/events/announcement",{signal}),
    eventLanding:(slug:string,signal?:AbortSignal)=>request<EventLanding>("/events/editions/"+esc(slug),{signal}),
    eventAvailability:(slug:string,visitDate?:string,signal?:AbortSignal)=>request<EventAvailability>("/events/editions/"+esc(slug)+"/availability"+(visitDate?"?"+new URLSearchParams({visit_date:visitDate}):""),{signal}),
    createEvent:(input:EventBookingInput)=>request<EventBookingCreated>("/bookings",{method:"POST",body:{
      product_type:"event",event_edition_id:input.event_edition_id,packages:input.packages.map(({package_id,quantity})=>({package_id,quantity})),
      ...(input.visit_date===undefined?{}:{visit_date:input.visit_date}),guest_name:input.guest_name,guest_email:input.guest_email,guest_phone:input.guest_phone
    }}),
    publicBooking:(reference:string,signal?:AbortSignal)=>request<PublicBooking>("/bookings/"+esc(reference),{signal}),
    create:(body:BookingInput)=>request<Booking>("/bookings",{method:"POST",body}),
    booking:(reference:string,signal?:AbortSignal)=>request<Booking>("/bookings/"+esc(reference),{signal}),
    pay:(reference:string,gateway:Gateway)=>request<{payment_url:string;gateway?:Gateway}>("/bookings/"+esc(reference)+"/pay",{method:"POST",body:{gateway}}),
    ticket:(code:string)=>request<Ticket>("/tickets/"+esc(code)),
  };
}
