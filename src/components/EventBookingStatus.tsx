"use client";
import Link from "next/link";
import {useEffect,useRef,useState} from "react";
import {makeOpalApi,OpalApiError,paymentDestination,isConfirmed,type EventBookingPublic,type Gateway,type OpalLocale} from "@/lib/opal-api";
import {bookingSessionKey} from "@/lib/poolside-recovery";
import styles from "./event-landing.module.css";
export function EventBookingStatus({locale,reference,origin,gateway,bookingEnabled}:{locale:OpalLocale;reference:string;origin:string;gateway:Gateway;bookingEnabled:boolean}){
 const ar=locale==="ar",t=(en:string,a:string)=>ar?a:en;
 const [booking,setBooking]=useState<EventBookingPublic|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false),[reload,setReload]=useState(0),[now,setNow]=useState(Date.now);
 const lock=useRef(false);
 useEffect(()=>{
  const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined,attempts=0;
  const api=makeOpalApi(origin,locale);
  async function load(){
   try{
    const b=await api.publicBooking(reference,controller.signal);
    if(controller.signal.aborted)return;
    if(!b||b.product_type!=="event"||b.booking_reference!==reference){setBooking(null);setError(t("Booking not found.","الحجز غير موجود."));return;}
    setBooking(b);setError("");attempts++;
    if((b.status==="pending_payment"||b.status==="paid")&&attempts<30)timer=setTimeout(load,Math.min(15000,5000+attempts*500));
   }catch(e){
    if(controller.signal.aborted)return;
    setError(e instanceof OpalApiError&&e.status===404?t("Booking not found.","الحجز غير موجود."):t("Could not verify the booking. Refresh its status.","تعذّر التحقق من الحجز. حدّث الحالة."));
    if(e instanceof OpalApiError&&e.status===429&&++attempts<30)timer=setTimeout(load,Math.max(10000,(e.retryAfter??15)*1000));
   }
  }
  void load();return()=>{controller.abort();if(timer)clearTimeout(timer);};
 },[reference,origin,locale,reload]);
 useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[]);
 const expires=booking?.payment_expires_at?Date.parse(booking.payment_expires_at):NaN;
 const canPay=!!booking&&bookingEnabled&&!error&&booking.requires_payment===true&&(booking.status==="pending_payment"||booking.status==="failed")&&Number.isFinite(expires)&&expires>now&&Number(booking.total)>0;
 async function pay(){
  if(lock.current||!canPay)return;
  lock.current=true;setBusy(true);setError("");
  try{
   const api=makeOpalApi(origin,locale),fresh=await api.publicBooking(reference);
   if(fresh.product_type!=="event"||fresh.requires_payment!==true||!(fresh.status==="pending_payment"||fresh.status==="failed")||!(Date.parse(fresh.payment_expires_at??"")>Date.now())||!(Number(fresh.total)>0)){setReload(v=>v+1);return;}
   sessionStorage.setItem(bookingSessionKey,reference);
   const response=await api.pay(reference,gateway);
   window.location.assign(paymentDestination(response.payment_url,gateway,origin));
  }catch{setError(t("Unable to start payment. Verify booking status before trying again.","تعذّر بدء الدفع. تحقق من حالة الحجز قبل إعادة المحاولة."));}
  finally{lock.current=false;setBusy(false);}
 }
 const labels={pending_payment:t("Awaiting payment","في انتظار الدفع"),paid:t("Payment received — verifying booking","تم استلام الدفع — جارٍ تأكيد الحجز"),confirmed:t("Booking confirmed","تم تأكيد الحجز"),checked_in:t("Checked in","تم تسجيل الدخول"),pending_check_out:t("Checkout pending","في انتظار المغادرة"),checked_out:t("Checked out","تم تسجيل المغادرة"),completed:t("Completed","مكتمل"),failed:t("Booking or payment failed","تعذر الحجز أو الدفع"),cancelled:t("Cancelled","ملغى"),expired:t("Expired","انتهت الصلاحية"),no_show:t("No show","لم يحضر الضيف")};
 return <main className={styles.page}><Link className={styles.back} href={"/"+locale}>{t("Back to Opal Poolside","العودة إلى أوبال بول سايد")}</Link><section className={styles.panel}><span className={styles.kicker}>OPAL POOLSIDE</span><h1>{t("Your reservation","حجزك")}</h1>
 {!booking&&!error&&<p role="status">{t("Verifying your reservation…","جارٍ التحقق من الحجز…")}</p>}
 {booking&&<><h2>{labels[booking.status]??t("Status unavailable","الحالة غير متاحة")}</h2><p dir="ltr">{booking.booking_code}</p><p>{t("Visit date","تاريخ الزيارة")}: {booking.visit_date}</p><p>{t("Guests","الضيوف")}: {booking.guests}</p><ul>{(booking.event_booking_items??[]).map((item,i)=><li key={i}>{ar?item.package_name_ar:item.package_name_en} × {item.quantity_purchased} — {booking.currency} {item.line_subtotal}</li>)}</ul><p><strong>{t("Final total","الإجمالي النهائي")}: {booking.currency} {booking.total}</strong></p>
 {canPay&&<button className={styles.back} disabled={busy} onClick={()=>void pay()}>{busy?t("Opening payment…","جارٍ فتح الدفع…"):t("Continue to payment","المتابعة للدفع")}</button>}
 {booking.status==="confirmed"&&booking.zero_total_confirmed===true&&<p>{t("No payment required.","لا يلزم الدفع.")}</p>}
 {isConfirmed(booking.status)&&booking.ticket_fulfillment_status==="pending"&&<p>{t("Your tickets are being prepared.","جارٍ تجهيز التذاكر.")}</p>}</>}
 {error&&<p role="alert">{error}</p>}<button className={styles.back} disabled={busy} onClick={()=>setReload(v=>v+1)}>{t("Refresh status","تحديث حالة الحجز")}</button></section></main>;
}
