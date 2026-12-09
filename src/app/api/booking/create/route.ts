import {NextRequest,NextResponse} from "next/server";
import {bookingControlConfig} from "@/lib/poolside-config";
import {prepareProvenance,recordProvenance,withProvenanceLock} from "@/lib/booking-provenance";
import {bookingGateway} from "@/lib/opal-api";
import {validCmsMutationOrigin} from "@/lib/cms-auth";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(body:unknown,status:number)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}});
const fail=(status:number)=>reply({success:false,message:"Booking unavailable"},status);
export async function POST(req:NextRequest){
 const config=await bookingControlConfig();
 // A trusted origin is explicitly configured for both production and fixtures.
 if(!validCmsMutationOrigin(req))return fail(403);
 if(!config.origin)return fail(503);
 if(!req.headers.get("content-type")?.startsWith("application/json"))return fail(415);
 let input:Record<string,unknown>;
 try{const raw=await req.text();if(raw.length>20000)return fail(413);const value=JSON.parse(raw);if(!value||typeof value!=="object"||Array.isArray(value))return fail(422);input=value;}catch{return fail(400);}
 const type=input.product_type;
 if(type!=="day_use"&&type!=="bubble_stay"&&type!=="event")return fail(422);
 if(!config.channels[type])return reply({success:false,code:"BOOKING_CHANNEL_CLOSED",message:"Booking unavailable"},403);
 if(config.switching&&req.headers.get("x-opal-booking-gateway")!==config.gateway)return reply({success:false,code:"BOOKING_MODE_CHANGED",message:"Booking mode changed. Refresh the page."},409);
 const common=["product_type","guest_name","guest_email","guest_phone"];
 const allowed=new Set([...common,...(type==="day_use"?["guests","visit_date","day_use_product_id"]:type==="bubble_stay"?["guests","check_in","check_out","random_assignment","bubbles"]:["event_edition_id","visit_date","packages"])]);
 if(Object.keys(input).some(key=>!allowed.has(key)))return fail(422);
 const perform=async()=>{
  if(config.provenance)prepareProvenance();
  const response=await fetch(config.origin+"/api/v1/bookings",{method:"POST",headers:{Accept:"application/json","Content-Type":"application/json","Accept-Language":req.headers.get("accept-language")==="ar"?"ar":"en"},body:JSON.stringify(config.switching?{...input,gateway:config.gateway}:input),cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15000)});
  let data=await response.json().catch(()=>null);
  if(!data)return fail(502);
  // An ambiguous create may already exist; fail as uncertain rather than retrying.
  if(config.provenance&&response.ok)data=recordProvenance(data,config.gateway,"public");
  else if(config.switching&&response.ok&&(data.success!==true||bookingGateway(data.data)!==config.gateway))return fail(502);
  const result=reply(data,response.status);
  const retry=response.headers.get("retry-after");if(retry)result.headers.set("Retry-After",retry);
  return result;
 };
 try{return await (config.provenance?withProvenanceLock(perform):perform());}
 catch{return config.provenance?reply({success:false,code:"BOOKING_RESULT_UNCERTAIN",message:"Booking may have been created. Do not retry; contact the hotel."},503):fail(502);}
}
