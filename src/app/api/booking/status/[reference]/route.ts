import {NextRequest,NextResponse} from "next/server";
import {poolsideConfig} from "@/lib/poolside-config";
import {findProvenance,annotateProvenance,provenanceEnabled} from "@/lib/booking-provenance";
import {isCmsAuthenticated} from "@/lib/cms-auth";
import {validBookingReference} from "@/lib/poolside-recovery";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer","X-Robots-Tag":"noindex, nofollow"};
const fail=(status:number)=>NextResponse.json({success:false,message:"Reservation unavailable"}, {status,headers});
export async function GET(req:NextRequest,{params}:{params:Promise<{reference:string}>}){
 const {reference}=await params,config=poolsideConfig();
 if(!validBookingReference(reference))return fail(400);
 if(!config.origin)return fail(503);
 try{
  const entry=provenanceEnabled()?findProvenance(reference,"public"):null;
  if(entry?.gateway==="mock"&&!await isCmsAuthenticated())return fail(403);
  const response=await fetch(config.origin+"/api/v1/bookings/"+encodeURIComponent(reference),{headers:{Accept:"application/json","Accept-Language":req.headers.get("accept-language")==="ar"?"ar":"en"},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15000)});
  if(!response.ok)return fail(response.status);
  const body=await response.json();
  if(body?.success!==true||body.data?.booking_reference!==reference)return fail(502);
  return NextResponse.json(provenanceEnabled()?annotateProvenance(body,entry?.gateway??null):body,{headers});
 }catch{return fail(502);}
}
