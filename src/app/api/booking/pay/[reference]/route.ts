import {NextRequest,NextResponse} from "next/server";
import {poolsideConfig} from "@/lib/poolside-config";
import {validCmsMutationOrigin} from "@/lib/cms-auth";
import {validBookingReference} from "@/lib/poolside-recovery";
import {paymentDestination} from "@/lib/opal-api";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(body:unknown,status:number)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}});
const fail=(status:number)=>reply({success:false,message:"Payment unavailable. Verify the existing reservation before retrying."},status);

export async function POST(req:NextRequest,{params}:{params:Promise<{reference:string}>}){
 const config=poolsideConfig();
 const {reference}=await params;
 if(!validBookingReference(reference))return fail(400);
 if(!config.origin)return fail(503);
 const localHosts=["localhost","127.0.0.1","[::1]"];
 const loopback=localHosts.includes(new URL(req.url).hostname)&&localHosts.includes(new URL(config.origin).hostname);
 const origin=req.headers.get("origin");
 if(!validCmsMutationOrigin(req)&&!(loopback&&!process.env.OPAL_CMS_PUBLIC_ORIGIN&&origin===new URL(req.url).origin))return fail(403);
 if(!req.headers.get("content-type")?.startsWith("application/json"))return fail(415);
 try{
  const raw=await req.text();if(raw.length>1024)return fail(413);
  const body=JSON.parse(raw);
  if(!body||typeof body!=="object"||Array.isArray(body)||Object.keys(body).length!==1||!(body.gateway==="mock"||body.gateway==="paymob"))return fail(422);
  // Reject stale clients instead of silently converting their requested payment.
  // CMS desired gateway changes are not applied to existing reservations.
  if(body.gateway!==config.gateway)return fail(409);
  const response=await fetch(config.origin+"/api/v1/bookings/"+encodeURIComponent(reference)+"/pay",{method:"POST",headers:{Accept:"application/json","Content-Type":"application/json","Accept-Language":req.headers.get("accept-language")==="ar"?"ar":"en"},body:JSON.stringify({gateway:config.gateway}),cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15000)});
  const data=await response.json().catch(()=>null);
  if(!data)return fail(502);
  if(response.ok){
   if(data.success!==true||typeof data.data?.payment_url!=="string")return fail(502);
   // Keep the current gateway-specific destination rules on the server too.
   try{paymentDestination(data.data.payment_url,config.gateway,config.origin);}catch{return fail(502);}
  }
  const result=reply(data,response.status);
  const retry=response.headers.get("retry-after");if(retry)result.headers.set("Retry-After",retry);
  return result;
 }catch{return fail(502);}
}
