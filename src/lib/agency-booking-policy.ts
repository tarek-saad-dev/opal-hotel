import type {AgencyBooking} from "./agency-client";
export function agencyPaymentDeadline(b:AgencyBooking):number|null{
 const deadlines=[b.payment_expires_at,b.hold_expires_at].filter((value):value is string=>typeof value==="string"&&value.length>0).map(Date.parse);
 return deadlines.length&&deadlines.every(Number.isFinite)?Math.min(...deadlines):null;
}
export function agencyCanPay(b:AgencyBooking,now:number):boolean{
 const deadline=agencyPaymentDeadline(b);
 return (b.product_type==="day_use"||b.product_type==="bubble_stay")&&b.can_pay===true&&b.status==="pending_payment"&&Number.isFinite(Number(b.total))&&Number(b.total)>0&&deadline!==null&&deadline>now&&!["paid","refunded","partially_refunded"].includes(b.payment?.status??"");
}
