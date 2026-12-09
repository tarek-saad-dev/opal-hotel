import {NextRequest,NextResponse} from "next/server";
import {isCmsAuthenticated,validCmsMutationOrigin,noStoreHeaders} from "@/lib/cms-auth";
import {readBookingControl,saveBookingControl} from "@/lib/cms-store";
import {defaultBookingControl} from "@/lib/booking-control";
import {bookingControlConfig} from "@/lib/poolside-config";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:noStoreHeaders});
async function snapshot(){
 const stored=await readBookingControl();
 const config=await bookingControlConfig();
 return {configured:stored!==null,control:stored??{...defaultBookingControl(config.gateway),channels:config.channels},effective:config.channels,gatewayReady:config.gatewayReady,runtimeGateway:config.runtime.gateway,activeGateway:config.gateway,switching:config.switching,publicRuntime:config.runtime.enabled,agencyRuntime:config.runtime.agency,connected:Boolean(config.origin),managed:config.runtime.managed,provenance:config.provenance,modeCeiling:config.modeCeiling};
}
export async function GET(){
 if(!await isCmsAuthenticated())return reply({error:"UNAUTHORIZED"},401);
 try{return reply(await snapshot());}catch{return reply({error:"BOOKING_CONTROL_UNAVAILABLE"},503);}
}
export async function PUT(req:NextRequest){
 if(!await isCmsAuthenticated())return reply({error:"UNAUTHORIZED"},401);
 if(!validCmsMutationOrigin(req))return reply({error:"INVALID_ORIGIN"},403);
 try{
  const raw=await req.text();if(raw.length>4096)return reply({error:"TOO_LARGE"},413);
  const body=JSON.parse(raw);
  if(!Number.isSafeInteger(body.expectedRevision)||body.expectedRevision<0)return reply({error:"BAD_REVISION"},400);
  await saveBookingControl(body.control,body.expectedRevision);
  return reply(await snapshot());
 }catch(e){const error=e instanceof Error?e.message:"INVALID_REQUEST";return reply({error},error==="REVISION_CONFLICT"?409:400);}
}
