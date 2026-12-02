import {NextRequest,NextResponse} from "next/server";
import {isCmsAuthenticated,validCmsMutationOrigin,noStoreHeaders} from "@/lib/cms-auth";
import {inboxStatuses,type InboxStatus} from "@/lib/guest-inbox-schema";
import {listGuestMessages,setGuestMessageStatus} from "@/lib/guest-inbox-store";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(status:number,data:object)=>NextResponse.json(data,{status,headers:noStoreHeaders});
async function readFilters(request:NextRequest):Promise<Record<string,unknown>|null>{
 const reader=request.body?.getReader();if(!reader)return null;
 const decoder=new TextDecoder("utf-8",{fatal:true});let raw="",size=0;
 try{while(true){const chunk=await reader.read();if(chunk.done)break;size+=chunk.value.byteLength;if(size>2048){await reader.cancel();return null;}raw+=decoder.decode(chunk.value,{stream:true});}raw+=decoder.decode();const value=JSON.parse(raw);return value&&typeof value==="object"&&!Array.isArray(value)?value:null;}
 catch{return null;}finally{reader.releaseLock();}
}
export async function POST(request:NextRequest){
 if(!await isCmsAuthenticated())return reply(401,{error:"UNAUTHORIZED"});
 if(!validCmsMutationOrigin(request))return reply(403,{error:"INVALID_ORIGIN"});
 if(request.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")return reply(415,{error:"INVALID_CONTENT_TYPE"});
 const q=await readFilters(request);
 if(!q)return reply(400,{error:"INVALID_FILTER"});
 const kind=q.kind,status=q.status??"all",search=q.search??"",offset=q.offset??0;
 if((kind!=="contact"&&kind!=="review")||(status!=="all"&&!inboxStatuses.includes(status as InboxStatus))||typeof search!=="string"||search.length>100||typeof offset!=="number"||!Number.isSafeInteger(offset)||offset<0||offset>100000)return reply(400,{error:"INVALID_FILTER"});
 try{return reply(200,listGuestMessages(kind,status as InboxStatus|"all",search.trim(),offset));}catch{return reply(503,{error:"INBOX_UNAVAILABLE"});}
}
export async function PATCH(request:NextRequest){
 if(!await isCmsAuthenticated())return reply(401,{error:"UNAUTHORIZED"});
 if(!validCmsMutationOrigin(request))return reply(403,{error:"INVALID_ORIGIN"});
 if(!request.headers.get("content-type")?.startsWith("application/json"))return reply(415,{error:"INVALID_CONTENT_TYPE"});
 if(Number(request.headers.get("content-length")||0)>1024)return reply(413,{error:"TOO_LARGE"});
 try{
  const reader=request.body?.getReader();if(!reader)return reply(400,{error:"INVALID_BODY"});
  let raw="",size=0;const decoder=new TextDecoder("utf-8",{fatal:true});
  try{while(true){const chunk=await reader.read();if(chunk.done)break;size+=chunk.value.byteLength;if(size>1024){await reader.cancel();return reply(413,{error:"TOO_LARGE"});}raw+=decoder.decode(chunk.value,{stream:true});}raw+=decoder.decode();}catch{return reply(400,{error:"INVALID_BODY"});}finally{reader.releaseLock();}
  let b:Record<string,unknown>;try{b=JSON.parse(raw);}catch{return reply(400,{error:"INVALID_BODY"});}
  if(!b||typeof b.id!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(b.id)||!inboxStatuses.includes(b.status as InboxStatus))return reply(422,{error:"VALIDATION"});
  return setGuestMessageStatus(b.id,b.status as InboxStatus)?reply(200,{ok:true}):reply(404,{error:"NOT_FOUND"});
 }catch{return reply(503,{error:"INBOX_UNAVAILABLE"});}
}
