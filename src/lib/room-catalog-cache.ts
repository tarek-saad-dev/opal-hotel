import {makeOpalApi,type Accommodation} from "./opal-api";
import type {Locale} from "./hotel-content";

// Client-side navigation reuse only. No availability, payment or guest data is cached.
const entries=new Map<string,{at:number;promise:Promise<Accommodation[]>;pending:boolean}>();
const TTL=15000;
export function loadRoomCatalog(origin:string,locale:Locale,refresh=false):Promise<Accommodation[]>{
 const key=JSON.stringify([origin,locale]),old=entries.get(key);
 if(old&&(old.pending||(!refresh&&Date.now()-old.at<TTL)))return old.promise;
 const entry={at:0,pending:true,promise:Promise.resolve([] as Accommodation[])};
 entry.promise=makeOpalApi(origin,locale).accommodations().then(items=>{
  if(!Array.isArray(items))throw new Error("Invalid catalog");
  entry.at=Date.now();entry.pending=false;return items;
 }).catch(err=>{if(entries.get(key)===entry)entries.delete(key);throw err;});
 entries.set(key,entry);
 while(entries.size>4)entries.delete(entries.keys().next().value!);
 return entry.promise;
}
