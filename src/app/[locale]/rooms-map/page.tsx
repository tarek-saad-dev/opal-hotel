import {notFound} from "next/navigation";
import type {Metadata} from "next";
import {isLocale} from "@/lib/hotel-content";
import {bookingControlConfig} from "@/lib/poolside-config";
import {readPublished} from "@/lib/cms-store";
import {CmsProvider} from "@/components/CmsProvider";
import {RoomMap} from "@/components/RoomMap";
import {isRoomKind,parseRoomMapDraft,parsePartySize} from "@/lib/room-layout";
export const dynamic="force-dynamic";
type Props={params:Promise<{locale:string}>;searchParams:Promise<Record<string,string|string[]|undefined>>};
export async function generateMetadata({params}:Props):Promise<Metadata>{
 const {locale}=await params;return {title:locale==="ar"?"مخطط الغرف":"Explore the room layout",robots:{index:false,follow:true}};
}
export default async function Page({params,searchParams}:Props){
 const {locale}=await params,query=await searchParams,config=await bookingControlConfig();
 if(!isLocale(locale)||!config.catalogEnabled)notFound();
 const draft=query.draft===undefined?undefined:parseRoomMapDraft(query.draft);
 const party=parsePartySize(query.party);
 const date=(v:unknown)=>typeof v==="string"&&v.length===10?v:"";
 return <CmsProvider value={await readPublished()}>{config.switching&&config.gateway==="mock"&&config.channels.bubble_stay&&<p role="status" style={{textAlign:"center",padding:"8px",background:"#f4e8cc",color:"#213d32",margin:0}}>{locale==="ar"?"وضع اختبار — لا يتم تحصيل أموال حقيقية":"TEST MODE — no real payment"}</p>}<RoomMap locale={locale} origin={config.origin} bookingEnabled={config.channels.bubble_stay} initialKind={isRoomKind(query.type)?query.type:"all"} initialSelection={draft??[]} initialParty={party??undefined} initialCheckIn={draft!==undefined&&draft!==null?date(query.checkin):""} initialCheckOut={draft!==undefined&&draft!==null?date(query.checkout):""} invalidDraft={draft===null||(query.party!==undefined&&party===null)}/></CmsProvider>;
}
