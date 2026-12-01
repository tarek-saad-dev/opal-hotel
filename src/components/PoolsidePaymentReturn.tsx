"use client";
import { useEffect } from "react";
import Link from "next/link";
import { makeOpalApi } from "@/lib/opal-api";
import { useRouter } from "next/navigation";
import { validBookingReference,bookingSessionKey } from "@/lib/poolside-recovery";
export function PoolsidePaymentReturn({locale,reference,origin}:{locale:"en"|"ar";reference:string;origin:string}){
 const router=useRouter(),ar=locale==="ar";
 useEffect(()=>{
   let ref=reference;
   if(!validBookingReference(ref)){
     try{ref=sessionStorage.getItem(bookingSessionKey)||"";}catch{ref="";}
   }
   // Provider success/failure query fields are ignored. Only the booking API
   // may establish the state. Remove provider fields from browser history.
   const path="/"+locale+"/booking"+(validBookingReference(ref)?"?"+new URLSearchParams({reference:ref}):"");
   if(!validBookingReference(ref)||!origin){router.replace(path);return;}
   const controller=new AbortController();
   makeOpalApi(origin,locale).publicBooking(ref,controller.signal).then(b=>{
     if(!controller.signal.aborted)router.replace(b?.product_type==="event"?"/"+locale+"/booking/status?"+new URLSearchParams({reference:ref}):path);
   }).catch(()=>{if(!controller.signal.aborted)router.replace(path);});
   return()=>controller.abort();
 },[locale,reference,origin,router]);
 return <main className="opal-book-page"><h1>{ar?"جارٍ استعادة الحجز":"Restoring your booking"}</h1><p role="status">{ar?"سيتم التحقق من حالة الحجز لدى الفندق.":"Your booking status will be verified with the hotel."}</p><Link href={`/${locale}/booking`}>{ar?"متابعة":"Continue"}</Link></main>;
}
