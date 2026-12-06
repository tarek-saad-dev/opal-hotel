import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { isCmsAuthenticated } from "@/lib/cms-auth";
import { readDraft } from "@/lib/cms-store";
import { isLocale,getContent } from "@/lib/hotel-content";
import { CmsProvider } from "@/components/CmsProvider";
import { bookingControlConfig } from "@/lib/poolside-config";
import { HotelExperience } from "@/components/HotelExperience";
export const dynamic="force-dynamic";
export const metadata:Metadata={title:"Private CMS Preview | Opal Poolside",robots:{index:false,follow:false}};
export default async function PrivateCmsPreview({params}:{params:Promise<{locale:string}>}){
  const {locale}=await params;
  if(!isLocale(locale)||!await isCmsAuthenticated())notFound();
  const draft=await readDraft();
  const config=await bookingControlConfig();
  return <CmsProvider value={draft} preview>
    <HotelExperience locale={locale} content={getContent(locale)} poolside={{enabled:config.enabled,catalogEnabled:config.catalogEnabled,origin:config.origin,channels:config.channels}} agencyEnabled={config.agencyEnabled}/>
  </CmsProvider>;
}
