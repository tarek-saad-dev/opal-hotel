import type {Metadata} from "next";
import {notFound} from "next/navigation";
import {isLocale} from "@/lib/hotel-content";
import {poolsideConfig,bookingControlConfig} from "@/lib/poolside-config";
import {validBookingReference} from "@/lib/poolside-recovery";
import {EventBookingStatus} from "@/components/EventBookingStatus";
export const dynamic="force-dynamic";
export const metadata:Metadata={title:"Reservation status | Opal Poolside",robots:{index:false,follow:false},referrer:"no-referrer"};
export default async function Page({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<Record<string,string|string[]|undefined>>}){
 const {locale}=await params;
 if(!isLocale(locale))notFound();
 const query=await searchParams,reference=typeof query.reference==="string"?query.reference:"";
 const config=poolsideConfig();
 const control=await bookingControlConfig();
 if(!validBookingReference(reference)||!config.origin)notFound();
 return <EventBookingStatus provenance={control.provenance} locale={locale} reference={reference} origin={config.origin} gateway={config.gateway} bookingEnabled={config.enabled||control.switching}/>;
}
