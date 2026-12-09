"use client";
import Link from "next/link";
import {useEffect,useMemo,useRef,useState} from "react";
import {makeOpalApi,bookingGateway,OpalApiError,paymentDestination,isConfirmed,type EventBookingPublic,type Gateway,type OpalLocale} from "@/lib/opal-api";
import {bookingSessionKey} from "@/lib/poolside-recovery";
import qrcode from "qrcode-generator";
import {eventCanPay,eventPaymentDeadline,eventQrPayload,eventShouldPoll} from "@/lib/event-booking-status";
import styles from "./event-landing.module.css";
export function EventBookingStatus({provenance=false,locale,reference,origin,gateway,bookingEnabled}:{provenance?:boolean;locale:OpalLocale;reference:string;origin:string;gateway:Gateway;bookingEnabled:boolean}){
 const ar=locale==="ar",t=(en:string,a:string)=>ar?a:en;
 const [booking,setBooking]=useState<EventBookingPublic|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false),[reload,setReload]=useState(0),[now,setNow]=useState(Date.now);
 const lock=useRef(false);
 const [verifiedKey,setVerifiedKey]=useState("");
 const [paymentError,setPaymentError]=useState("");
 const verificationKey=reference+"|"+origin+"|"+locale+"|"+reload;
 useEffect(()=>{
  const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined,attempts=0;
  const api=makeOpalApi(origin,locale,undefined,provenance);
  async function load(){
   try{
    const b=await api.publicBooking(reference,controller.signal);
    if(controller.signal.aborted)return;
    if(!b||b.product_type!=="event"||b.booking_reference!==reference){setBooking(null);setError(t("Booking not found.","الحجز غير موجود."));return;}
    setBooking(b);setVerifiedKey(verificationKey);setError("");attempts++;
    if(eventShouldPoll(b,attempts))timer=setTimeout(load,Math.min(15000,5000+attempts*500));
   }catch(e){
    if(controller.signal.aborted)return;
    setBooking(null);
    setError(e instanceof OpalApiError&&e.status===404?t("Booking not found.","الحجز غير موجود."):t("Could not verify the booking. Refresh its status.","تعذّر التحقق من الحجز. حدّث الحالة."));
    if(e instanceof OpalApiError&&e.status===429&&++attempts<30)timer=setTimeout(load,Math.max(10000,(e.retryAfter??15)*1000));
   }
  }
  void load();return()=>{controller.abort();if(timer)clearTimeout(timer);};
 },[reference,origin,locale,reload]);
 const expires=booking?eventPaymentDeadline(booking):null;
 useEffect(()=>{
  if(expires===null||!booking||!["pending_payment","failed"].includes(booking.status))return;
  setNow(Date.now());const timer=setInterval(()=>{const current=Date.now();setNow(current);if(current>=expires)clearInterval(timer);},1000);
  return()=>clearInterval(timer);
 },[expires,booking?.status]);
 const canPay=verifiedKey===verificationKey&&!!booking&&!error&&!paymentError&&eventCanPay(booking,bookingEnabled,now);
 const payload=verifiedKey===verificationKey&&booking&&!error&&!booking.provenance_unverified&&bookingGateway(booking)!=="mock"?eventQrPayload(booking,origin):null;
 const qr=useMemo(()=>{
  if(!payload)return null;
  try{const code=qrcode(0,"M");code.addData(payload,"Byte");code.make();const size=code.getModuleCount();let path="";
   for(let row=0;row<size;row++)for(let col=0;col<size;col++)if(code.isDark(row,col))path+="M"+(col+4)+" "+(row+4)+"h1v1h-1z";
   return {size:size+8,path};
  }catch{return null;}
 },[payload]);
 const remaining=expires===null?0:Math.max(0,Math.ceil((expires-now)/1000));
 async function pay(){
  if(lock.current||!canPay)return;
  lock.current=true;setBusy(true);setError("");
  try{
   const api=makeOpalApi(origin,locale,undefined,provenance),fresh=await api.publicBooking(reference);
   if(fresh.product_type!=="event"||fresh.booking_reference!==reference||!eventCanPay(fresh,bookingEnabled,Date.now())){setReload(v=>v+1);return;}
   try{sessionStorage.setItem(bookingSessionKey,reference);}catch{}
   const response=await api.pay(reference,gateway);
   window.location.assign(paymentDestination(response.payment_url,response.gateway??gateway,origin));
  }catch{setPaymentError(t("Unable to start payment. Verify booking status before trying again.","تعذّر بدء الدفع. تحقق من حالة الحجز قبل إعادة المحاولة."));}
  finally{lock.current=false;setBusy(false);}
 }
 const labels={pending_payment:t("Awaiting payment","في انتظار الدفع"),paid:t("Payment received — verifying booking","تم استلام الدفع — جارٍ تأكيد الحجز"),confirmed:t("Booking confirmed","تم تأكيد الحجز"),checked_in:t("Checked in","تم تسجيل الدخول"),pending_check_out:t("Checkout pending","في انتظار المغادرة"),checked_out:t("Checked out","تم تسجيل المغادرة"),completed:t("Completed","مكتمل"),failed:t("Booking or payment failed","تعذر الحجز أو الدفع"),cancelled:t("Cancelled","ملغى"),expired:t("Expired","انتهت الصلاحية"),no_show:t("No show","لم يحضر الضيف")};
 return <main className={styles.page}><Link className={styles.back} href={"/"+locale}>{t("Back to Opal Poolside","العودة إلى أوبال بول سايد")}</Link><section className={styles.panel}><span className={styles.kicker}>OPAL POOLSIDE</span><h1>{t("Your reservation","حجزك")}</h1>
 {!booking&&!error&&<p role="status">{t("Verifying your reservation…","جارٍ التحقق من الحجز…")}</p>}
 {booking&&<>{bookingGateway(booking)==="mock"&&<p role="status">{t("TEST RESERVATION — not valid for admission","حجز تجريبي — غير صالح للدخول")}</p>}<h2>{labels[booking.status]??t("Status unavailable","الحالة غير متاحة")}</h2><p dir="ltr">{booking.booking_code}</p><p>{t("Visit date","تاريخ الزيارة")}: {booking.visit_date}</p><p>{t("Guests","الضيوف")}: {booking.guests}</p><ul>{(booking.event_booking_items??[]).map((item,i)=><li key={i}>{ar?item.package_name_ar:item.package_name_en} × {item.quantity_purchased} — {booking.currency} {item.line_subtotal}</li>)}</ul><p><strong>{t("Final total","الإجمالي النهائي")}: {booking.currency} {booking.total}</strong></p>
 {expires!==null&&(booking.status==="pending_payment"||booking.status==="failed")&&<p>{remaining>0?t("Payment window","مهلة الدفع")+": "+Math.floor(remaining/60)+":"+String(remaining%60).padStart(2,"0"):t("Payment window has ended. Refresh the booking status.","انتهت مهلة الدفع. حدّث حالة الحجز.")}</p>}
 {canPay&&<button className={styles.back} disabled={busy} onClick={()=>void pay()}>{busy?t("Opening payment…","جارٍ فتح الدفع…"):t("Continue to payment","المتابعة للدفع")}</button>}
 {booking.status==="confirmed"&&booking.zero_total_confirmed===true&&<p>{t("No payment required.","لا يلزم الدفع.")}</p>}
 {qr&&<section className={styles.digitalPass} aria-label={t("Digital booking pass","بطاقة الحجز الرقمية")}><h3>{t("Your digital pass","بطاقة الحجز الرقمية")}</h3><svg viewBox={`0 0 ${qr.size} ${qr.size}`} shapeRendering="crispEdges" role="img" aria-label={t("Booking QR code for hotel staff","رمز الحجز لموظفي الفندق")}><rect width={qr.size} height={qr.size} fill="white"/><path d={qr.path} fill="black"/></svg><p>{t("Show this pass to hotel staff.","اعرض البطاقة لموظفي الفندق.")}</p>{booking.tickets?.filter(ticket=>ticket.status==="valid").map((ticket,i)=><p key={i}>{ar?ticket.package_name_ar:ticket.package_name_en}{ticket.guests_per_package!==null?" · "+ticket.guests_per_package:""}</p>)}</section>}
 {isConfirmed(booking.status)&&booking.ticket_fulfillment_status==="pending"&&<p>{t("Your tickets are being prepared.","جارٍ تجهيز التذاكر.")}</p>}</>}
 {error&&<p role="alert">{error}</p>}{paymentError&&<p role="alert">{paymentError}</p>}<button className={styles.back} disabled={busy} onClick={()=>{setPaymentError("");setReload(v=>v+1);}}>{t("Refresh status","تحديث حالة الحجز")}</button></section></main>;
}
