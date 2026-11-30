import {notFound} from "next/navigation";
import type {Metadata} from "next";
import {isLocale} from "@/lib/hotel-content";
import {poolsideConfig} from "@/lib/poolside-config";
import {readPublished} from "@/lib/cms-store";
import {CmsProvider} from "@/components/CmsProvider";
import {RoomMap} from "@/components/RoomMap";
import {isRoomKind} from "@/lib/room-layout";
export const dynamic="force-dynamic";
type Props={params:Promise<{locale:string}>;searchParams:Promise<Record<string,string|string[]|undefined>>};
export async function generateMetadata({params}:Props):Promise<Metadata>{
 const {locale}=await params;return {title:locale==="ar"?"مخطط الغرف":"Explore the room layout",robots:{index:false,follow:true}};
}
export default async function Page({params,searchParams}:Props){
 const {locale}=await params,query=await searchParams,config=poolsideConfig();
 if(!isLocale(locale)||!config.catalogEnabled)notFound();
 return <CmsProvider value={await readPublished()}><RoomMap locale={locale} origin={config.origin} bookingEnabled={config.enabled} initialKind={isRoomKind(query.type)?query.type:"all"}/></CmsProvider>;
}
