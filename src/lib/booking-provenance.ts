// Server-side only. Adapted from Zalina's hashed, flock-protected provenance.
// Never store raw reservation references, guest details or checkout tokens.
import fs from "node:fs";
import path from "node:path";
import {createHash,randomBytes} from "node:crypto";
import {spawn} from "node:child_process";
import {bookingGateway,type Gateway} from "./opal-api";
import {validBookingReference} from "./poolside-recovery";

type Channel="public"|"agency";
type Entry={digest:string;gateway:Gateway;channel:Channel;expires:number};
const limit=10000;
const maxBytes=2_000_000;
export const provenanceEnabled=()=>process.env.OPAL_BOOKING_PROVENANCE==="true";
export function provenanceCeiling():Gateway|null{
 const v=process.env.OPAL_BOOKING_MODE_CEILING;
 return v==="mock"||v==="paymob"?v:null;
}
function location(){
 const dir=process.env.OPAL_CMS_DATA_DIR;
 if(!dir||!path.isAbsolute(dir)||!fs.statSync(dir).isDirectory())throw Error("PROVENANCE_STORAGE_UNAVAILABLE");
 return path.join(dir,"booking-provenance.json");
}
const digest=(ref:string)=>createHash("sha256").update(ref).digest("hex");
function read(file:string):Entry[]{
 let raw:string;
 try{raw=fs.readFileSync(file,"utf8");}catch(e){if((e as NodeJS.ErrnoException).code==="ENOENT")return [];throw e;}
 if(Buffer.byteLength(raw)>maxBytes)throw Error("INVALID_PROVENANCE");
 const rows:unknown=JSON.parse(raw);
 if(!Array.isArray(rows)||rows.length>limit||!rows.every(e=>e&&typeof e==="object"&&Object.keys(e).sort().join()==="channel,digest,expires,gateway"&&/^[a-f0-9]{64}$/.test(e.digest)&&(e.gateway==="mock"||e.gateway==="paymob")&&(e.channel==="public"||e.channel==="agency")&&Number.isSafeInteger(e.expires)&&e.expires>=0)||new Set(rows.map(e=>e.digest)).size!==rows.length)throw Error("INVALID_PROVENANCE");
 return rows as Entry[];
}
function write(file:string,rows:Entry[]){
 const tmp=file+"."+randomBytes(8).toString("hex")+".tmp";
 let fd:number|undefined;
 try{
  fd=fs.openSync(tmp,"wx",0o600);
  fs.writeFileSync(fd,JSON.stringify(rows)+"\n");fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;
  fs.renameSync(tmp,file);
  const dir=fs.openSync(path.dirname(file),"r");try{fs.fsyncSync(dir);}finally{fs.closeSync(dir);}
 }finally{if(fd!==undefined)fs.closeSync(fd);try{fs.unlinkSync(tmp);}catch(e){if((e as NodeJS.ErrnoException).code!=="ENOENT")throw e;}}
}
export async function withProvenanceLock<T>(fn:()=>Promise<T>):Promise<T>{
 const file=location();
 const child=spawn("flock",["-x","-w","5",file+".flock","sh","-c","printf 'ready\\n'; cat >/dev/null"],{stdio:["pipe","pipe","ignore"]});
 child.stdin.on("error",()=>{});
 try{
  await new Promise<void>((resolve,reject)=>{child.once("error",reject);child.once("exit",()=>reject(Error("PROVENANCE_LOCK_UNAVAILABLE")));child.stdout.once("data",()=>resolve());});
  return await fn();
 }finally{child.stdin.end();}
}
// Caller holds the lock across this preflight, upstream create and record.
// Keep classifications even after hold expiry: a paid Mock reference must never
// become an apparently live pass just because its payment window elapsed.
export function prepareProvenance(){
 const file=location(),rows=read(file);
 if(rows.length>=limit)throw Error("PROVENANCE_CAPACITY");
 write(file,rows);
}
function object(v:unknown):v is Record<string,unknown>{return !!v&&typeof v==="object"&&!Array.isArray(v);}
export function compatibleGateway(v:unknown,gateway:Gateway):boolean{
 if(!object(v))return false;
 const fields=[v.gateway,v.payment_gateway,object(v.payment)?v.payment.gateway:undefined].filter(x=>x!==undefined&&x!==null);
 return !fields.length||bookingGateway(v)===gateway;
}
export function recordProvenance(payload:unknown,gateway:Gateway,channel:Channel):Record<string,unknown>{
 if(!object(payload)||payload.success!==true||!object(payload.data))throw Error("INVALID_BOOKING_RESPONSE");
 const data=payload.data,ref=data.booking_reference;
 if(typeof ref!=="string"||!validBookingReference(ref)||!compatibleGateway(data,gateway))throw Error("INVALID_BOOKING_PROVENANCE");
 const deadlines=[data.hold_expires_at,data.payment_expires_at];
 if(deadlines.some(x=>x!=null&&(typeof x!=="string"||!Number.isFinite(Date.parse(x)))))throw Error("INVALID_BOOKING_EXPIRY");
 const expires=deadlines.every(x=>typeof x==="string")?Math.max(...deadlines.map(x=>Date.parse(x as string))):0;
 if(expires<0)throw Error("INVALID_BOOKING_EXPIRY");
 const file=location(),rows=read(file),key=digest(ref);
 if(rows.length>=limit||rows.some(e=>e.digest===key))throw Error("PROVENANCE_CAPACITY_OR_DUPLICATE");
 rows.push({digest:key,gateway,channel,expires});write(file,rows);
 return annotateProvenance(payload,gateway);
}
export function findProvenance(ref:string,channel:Channel):Entry|null{
 if(!validBookingReference(ref))return null;
 try{return read(location()).find(e=>e.digest===digest(ref)&&e.channel===channel)??null;}catch{return null;}
}
export function payableProvenance(ref:string,channel:Channel):Gateway|null{
 const entry=findProvenance(ref,channel),ceiling=provenanceCeiling();
 return entry&&entry.gateway===ceiling&&(entry.expires===0||entry.expires>Date.now())?entry.gateway:null;
}
// Lookup keeps historical status available, but does not guess an unknown
// provider or expose a test/unverified pass from the website.
export function annotateProvenance(payload:unknown,gateway:Gateway|null):Record<string,unknown>{
 if(!object(payload)||payload.success!==true||!object(payload.data))throw Error("INVALID_BOOKING_RESPONSE");
 const data={...payload.data};
 const trusted=gateway!==null&&compatibleGateway(data,gateway);
 if(trusted)data.gateway=gateway;
 else{
  delete data.gateway;delete data.payment_gateway;
  if(object(data.payment)){const payment={...data.payment};delete payment.gateway;data.payment=payment;}
  data.provenance_unverified=true;
 }
 if(!trusted||gateway==="mock"){
  data.booking_code="";data.tickets=[];data.tickets_count=0;
  delete data.credential;delete data.qr_payload_url;
 }
 return {...payload,data};
}
