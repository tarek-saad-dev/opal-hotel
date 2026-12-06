import type { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";
import { bookingControlConfig } from "@/lib/poolside-config";
import { HotelExperience } from "@/components/HotelExperience";
import { getContent, isLocale } from "@/lib/hotel-content";
import { readPublished } from "@/lib/cms-store";
import { CmsProvider } from "@/components/CmsProvider";
export const dynamic="force-dynamic";
// React request memoization only: publication still reads fresh on the next request.
const readHomePublished=cache(()=>readPublished());

export function generateStaticParams() { return [{ locale: "en" }, { locale: "ar" }]; }

export async function generateMetadata({params}: {params: Promise<{locale:string}>}): Promise<Metadata> {
  const {locale} = await params;
  if (!isLocale(locale)) return {};
  const c = (await readHomePublished()).locales[locale];
  return { title: c.hotelName, description: c.metaDescription, alternates: { languages: {en:"/en", ar:"/ar"} } };
}

export default async function HotelPage({params}: {params: Promise<{locale:string}>}) {
  const {locale} = await params;
  if (!isLocale(locale)) notFound();
  const published=await readHomePublished();
  const poolside=await bookingControlConfig();
  return <>{poolside.origin&&<link rel="preconnect" href={poolside.origin} crossOrigin="anonymous"/>}<CmsProvider value={published}><HotelExperience locale={locale} content={getContent(locale)} poolside={{enabled:poolside.enabled,catalogEnabled:poolside.catalogEnabled,origin:poolside.origin,channels:poolside.channels}} agencyEnabled={poolside.agencyEnabled} /></CmsProvider></>;
}
