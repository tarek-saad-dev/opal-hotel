import type {Metadata} from "next";
import {notFound} from "next/navigation";
import {EventPreviewStudio} from "@/components/EventPreviewStudio";
export const dynamic="force-dynamic";
export const metadata:Metadata={title:"Private event preview | Opal Poolside",robots:{index:false,follow:false},referrer:"no-referrer"};
export default async function Page({params,searchParams}:{params:Promise<{scope:string}>;searchParams:Promise<Record<string,string|string[]|undefined>>}){
 const {scope}=await params;
 if(scope!=="landing"&&scope!=="card"&&scope!=="banner")notFound();
 const query=await searchParams;
 return <EventPreviewStudio locale="en" scope={scope} token={typeof query.preview_token==="string"?query.preview_token:""}/>;
}
