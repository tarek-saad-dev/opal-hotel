import type {EventBookingPublic} from "./opal-api";
export function eventPaymentDeadline(b:EventBookingPublic):number|null{
 const payment=Date.parse(b.payment_expires_at??"");
 const hold=b.hold_expires_at===null?payment:Date.parse(b.hold_expires_at);
 return Number.isFinite(payment)&&Number.isFinite(hold)?Math.min(payment,hold):null;
}
export function eventCanPay(b:EventBookingPublic,enabled:boolean,now:number):boolean{
 const deadline=eventPaymentDeadline(b);
 return enabled&&b.product_type==="event"&&b.requires_payment===true&&(b.status==="pending_payment"||b.status==="failed")&&b.zero_total_confirmed!==true&&!["paid","partially_refunded","refunded"].includes(b.payment?.status??"")&&Number.isFinite(Number(b.total))&&Number(b.total)>0&&deadline!==null&&deadline>now;
}
export function eventQrPayload(b:EventBookingPublic,origin:string):string|null{
 if(b.product_type!=="event"||!(b.status==="confirmed"||b.status==="checked_in")||b.ticket_fulfillment_status!=="completed")return null;
 const c=b.credential;
 if(!c||c.type!=="booking"||c.booking_code!==b.booking_code||typeof c.booking_code!=="string"||!/^[A-Za-z0-9-]{1,128}$/.test(c.booking_code))return null;
 const path="/api/v1/tickets/"+encodeURIComponent(c.booking_code);
 if(c.lookup_path!==path)return null;
 try{
  const base=new URL(origin),url=new URL(c.qr_payload_url);
  if(!["http:","https:"].includes(base.protocol)||url.origin!==base.origin||url.username||url.password||url.pathname!==path||url.search||url.hash)return null;
  return url.href;
 }catch{return null;}
}
export function eventShouldPoll(b:EventBookingPublic,attempts:number):boolean{
 return attempts<30&&b.status==="pending_payment";
}
