import {notFound} from "next/navigation";
import type {Metadata} from "next";
import {isLocale} from "@/lib/hotel-content";
import {bookingControlConfig} from "@/lib/poolside-config";
import {EventLandingExperience} from "@/components/EventLandingExperience";
export const dynamic="force-dynamic";
type Props={params:Promise<{locale:string;slug:string}>};
export const metadata:Metadata={title:"Events | Opal Poolside"};
export default async function EventPage({params}:Props){
 const {locale,slug}=await params;
 if(!isLocale(locale)||! /^[A-Za-z0-9-]+$/.test(slug))notFound();
 const config=await bookingControlConfig();
 return <EventLandingExperience locale={locale} slug={slug} origin={config.origin} bookingEnabled={config.channels.event} gateway={config.gateway}/>;
}
