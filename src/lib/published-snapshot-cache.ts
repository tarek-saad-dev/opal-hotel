import {open} from "node:fs/promises";
import type {BigIntStats} from "node:fs";

// Only one bounded published snapshot per process. No TTL, disk writes, or
// fallback to stale content. Atomic publication replaces the file inode.
// Each read opens the current file; the identity comes from that same handle.
const MAX_CACHE_BYTES=1024*1024;
const identity=(stat:BigIntStats)=>[stat.dev,stat.ino,stat.size,stat.mtimeNs,stat.ctimeNs].join(":");
export function createPublishedSnapshotReader<T>(decode:(text:string)=>T){
 let cached:{filename:string;key:string;value:T}|undefined;
 return async function read(filename:string):Promise<T|null>{
  let handle;
  try{handle=await open(filename,"r");}
  catch(error){
   cached=undefined;
   if((error as NodeJS.ErrnoException).code==="ENOENT")return null;
   throw error;
  }
  try{
   const before=await handle.stat({bigint:true});
   const key=identity(before);
   if(cached?.filename===filename&&cached.key===key)return cached.value;
   // Do not retain old data after a failed validation or read.
   cached=undefined;
   const value=decode(await handle.readFile("utf8"));
   const after=await handle.stat({bigint:true});
   if(before.isFile()&&before.size<=MAX_CACHE_BYTES&&identity(after)===key){
    cached={filename,key,value};
   }
   return value;
  }finally{await handle.close();}
 };
}
