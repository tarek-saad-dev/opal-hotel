import sharp from "sharp";
import {getUploadedImage} from "@/lib/cms-store";

// Two fixed output sizes, no arbitrary transformation API, no disk cache.
// Keep original bytes intact and only serve derivatives after authorization in the route.
export const cmsVariantWidths=[480,960] as const;
export type CmsVariantWidth=(typeof cmsVariantWidths)[number];
export function parseCmsVariantWidth(value:string|null):CmsVariantWidth|null{
 return value==="480"?480:value==="960"?960:null;
}
const cache=new Map<string,{data:Buffer;at:number}>();
const inflight=new Map<string,Promise<Buffer|null>>();
const LIMIT=12*1024*1024,TTL=600000;
let bytes=0,active=0;
const queue:(()=>void)[]=[];
async function acquire():Promise<boolean>{
 if(active<2){active++;return true;}
 if(queue.length>=4)return false;
 await new Promise<void>(resolve=>queue.push(resolve));return true;
}
function release(){const next=queue.shift();if(next)next();else active--;}
export async function getCmsImageVariant(filename:string,width:CmsVariantWidth):Promise<Buffer|null>{
 const key=filename+":"+width;
 const cached=cache.get(key);
 if(cached&&Date.now()-cached.at<TTL){cache.delete(key);cache.set(key,cached);return cached.data;}
 if(cached){bytes-=cached.data.length;cache.delete(key);}
 const existing=inflight.get(key);if(existing)return existing;
 const job=(async()=>{
  if(!await acquire())return null;
  try{
   const image=await getUploadedImage(filename);if(!image||image.data.length>4*1024*1024)return null;
   const data=await sharp(image.data,{limitInputPixels:24000000,failOn:"error"}).rotate().resize({width,withoutEnlargement:true}).webp({quality:76,effort:3}).toBuffer();
   if(data.length>LIMIT)return null;
   while(cache.size&&(bytes+data.length>LIMIT||cache.size>=64)){
    const first=cache.keys().next().value!;bytes-=cache.get(first)!.data.length;cache.delete(first);
   }
   cache.set(key,{data,at:Date.now()});bytes+=data.length;return data;
  }catch{return null;}finally{release();}
 })();
 inflight.set(key,job);
 try{return await job;}finally{inflight.delete(key);}
}
