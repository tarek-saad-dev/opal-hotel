import {NextRequest,NextResponse} from "next/server";
import {validCmsMutationOrigin,noStoreHeaders} from "@/lib/cms-auth";
import {parseGuestMessage} from "@/lib/guest-inbox-schema";
import {saveGuestMessage} from "@/lib/guest-inbox-store";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(status:number,data:object,extra:Record<string,string>={})=>NextResponse.json(data,{status,headers:{...noStoreHeaders,...extra}});
export async function POST(request:NextRequest,{params}:{params:Promise<{kind:string}>}){
 const {kind}=await params;
 if(kind!=="contact"&&kind!=="review")return reply(404,{error:"NOT_FOUND"});
 if(!validCmsMutationOrigin(request))return reply(403,{error:"INVALID_ORIGIN"});
 if(request.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")return reply(415,{error:"INVALID_CONTENT_TYPE"});
 if(Number(request.headers.get("content-length")||0)>16384)return reply(413,{error:"TOO_LARGE"});
 try{
  const reader=request.body?.getReader();
  if(!reader)return reply(400,{error:"INVALID_BODY"});
  const decoder=new TextDecoder("utf-8",{fatal:true});let body="",size=0;
  try{while(true){const chunk=await reader.read();if(chunk.done)break;size+=chunk.value.byteLength;if(size>16384){await reader.cancel();return reply(413,{error:"TOO_LARGE"});}body+=decoder.decode(chunk.value,{stream:true});}body+=decoder.decode();}
  catch{return reply(400,{error:"INVALID_BODY"});}
  finally{reader.releaseLock();}
  let value:unknown;try{value=JSON.parse(body);}catch{return reply(400,{error:"INVALID_BODY"});}
  const data=parseGuestMessage(kind,value);if(!data)return reply(422,{error:"VALIDATION"});
  // X-Real-IP must be overwritten by the managed Nginx reverse proxy.
  const saved=saveGuestMessage(data,request.headers.get("x-real-ip")||"unknown");
  if(!saved)return reply(429,{error:"RATE_LIMITED"},{"Retry-After":"600"});
  return reply(201,saved);
 }catch{return reply(503,{error:"INBOX_UNAVAILABLE"});}
}
