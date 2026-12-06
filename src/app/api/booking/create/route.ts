import {NextRequest,NextResponse} from "next/server";
import {bookingControlConfig} from "@/lib/poolside-config";
import {validCmsMutationOrigin} from "@/lib/cms-auth";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(body:unknown,status:number)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}});
const fail=(status:number)=>reply({success:false,message:"Booking unavailable"},status);
export async function POST(req:NextRequest){
 const config=await bookingControlConfig();
 // Configured public origin is mandatory for operational control. Loopback is
 // allowed only for the existing isolated fixture/development environment.
 const localHosts=["localhost","127.0.0.1","[::1]"];
 const loopback=localHosts.includes(new URL(req.url).hostname)&&!!config.origin&&localHosts.includes(new URL(config.origin).hostname);
 const origin=req.headers.get("origin");
 if(!validCmsMutationOrigin(req)&&!(loopback&&!process.env.OPAL_CMS_PUBLIC_ORIGIN&&origin===new URL(req.url).origin))return fail(403);
 if(!config.origin)return fail(503);
 if(!req.headers.get("content-type")?.startsWith("application/json"))return fail(415);
 let input:Record<string,unknown>;
 try{const raw=await req.text();if(raw.length>20000)return fail(413);const value=JSON.parse(raw);if(!value||typeof value!=="object"||Array.isArray(value))return fail(422);input=value;}catch{return fail(400);}
 const type=input.product_type;
 if(type!=="day_use"&&type!=="bubble_stay"&&type!=="event")return fail(422);
 if(!config.channels[type])return fail(403);
 const common=["product_type","guest_name","guest_email","guest_phone"];
 const allowed=new Set([...common,...(type==="day_use"?["guests","visit_date","day_use_product_id"]:type==="bubble_stay"?["guests","check_in","check_out","random_assignment","bubbles"]:["event_edition_id","visit_date","packages"])]);
 if(Object.keys(input).some(key=>!allowed.has(key)))return fail(422);
 try{
  const response=await fetch(config.origin+"/api/v1/bookings",{method:"POST",headers:{Accept:"application/json","Content-Type":"application/json","Accept-Language":req.headers.get("accept-language")==="ar"?"ar":"en"},body:JSON.stringify(input),cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15000)});
  const data=await response.json().catch(()=>null);
  if(!data)return fail(502);
  const result=reply(data,response.status);
  const retry=response.headers.get("retry-after");if(retry)result.headers.set("Retry-After",retry);
  return result;
 }catch{return fail(502);}
}
