"use client";
import { useEffect,useState } from "react";
import Link from "next/link";
import { makeOpalApi } from "@/lib/opal-api";
import { useRouter } from "next/navigation";
import { validBookingReference,bookingSessionKey } from "@/lib/poolside-recovery";
import { BookingShell } from "@/components/BookingShell";
export function PoolsidePaymentReturn({provenance=false,locale,reference,origin}:{provenance?:boolean;locale:"en"|"ar";reference:string;origin:string}){
 const router=useRouter(),ar=locale==="ar";
 const [failed,setFailed]=useState(false),[retry,setRetry]=useState(0);
 useEffect(()=>{
   let ref=reference;
   if(!validBookingReference(ref)){
     try{ref=sessionStorage.getItem(bookingSessionKey)||"";}catch{ref="";}
   }
   // Provider success/failure query fields are ignored. Only the booking API
   // may establish the state. Remove provider fields from browser history.
   const path="/"+locale+"/booking"+(validBookingReference(ref)?"?"+new URLSearchParams({reference:ref}):"");
   if(!validBookingReference(ref)||!origin){router.replace(path);return;}
   setFailed(false);
   const controller=new AbortController();
   makeOpalApi(origin,locale,undefined,provenance).publicBooking(ref,controller.signal).then(b=>{
     if(!controller.signal.aborted)router.replace(b?.product_type==="event"?"/"+locale+"/booking/status?"+new URLSearchParams({reference:ref}):path);
   }).catch(()=>{if(!controller.signal.aborted)setFailed(true);});
   return()=>controller.abort();
 },[locale,reference,origin,router,retry,provenance]);
 const langHref="/"+(ar?"en":"ar")+"/booking/return"+(validBookingReference(reference)?"?"+new URLSearchParams({reference}):"");
 return <BookingShell locale={locale} langHref={langHref}><div className="opal-book-notice">
   <span className="opal-book-eyebrow">OPAL POOLSIDE</span>
   <h1>{ar?"جارٍ استعادة الحجز":"Restoring your booking"}</h1>
   {failed?<><p role="alert">{ar?"تعذّر استعادة الحجز. حاول مجددًا دون إنشاء حجز جديد.":"Unable to restore your booking. Retry without creating another reservation."}</p><div className="opal-book-notice-actions"><button type="button" className="opal-book-primary" onClick={()=>setRetry(v=>v+1)}>{ar?"إعادة المحاولة":"Retry"}<span aria-hidden="true">↗</span></button><Link href={`/${locale}`} className="opal-book-back">{ar?"العودة للموقع":"Back to hotel"}</Link></div></>:<><p role="status">{ar?"سيتم التحقق من حالة الحجز لدى الفندق.":"Your booking status will be verified with the hotel."}</p><Link href={`/${locale}`} className="opal-book-back">{ar?"العودة للموقع":"Back to hotel"}</Link></>}
 </div></BookingShell>;
}
