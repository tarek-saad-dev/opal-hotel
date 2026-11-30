// Production acceptance: GET only; use the exact same matching rules as the frontend.
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
import ts from "typescript";
import {checkedOrigin,futureWindow,availabilityIssues,catalogIssues} from "./poolside-preflight.mjs";
const exports={};
new Function("exports",ts.transpileModule(readFileSync(new URL("../src/lib/room-layout.ts",import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(exports);
const {roomPlan,roomKinds,matchRoomTypes,mapAvailableUnits,roomNumberFromCode}=exports;
// Print public unit identifiers only, never raw responses or guest data.
function publicUnits(units){return Array.isArray(units)?units.slice(0,40).map(u=>({id:u?.id,code:u?.code,name_en:u?.name_en,name_ar:u?.name_ar,accommodation_type_id:u?.accommodation_type_id,parsed_room:roomNumberFromCode(u?.code)})):[];}
export function auditInventory(catalog){
 const matched=matchRoomTypes(catalog),issues=[],rows=[],ids=new Set();
 for(const kind of roomKinds){
  const expected=roomPlan.filter(r=>r.kind===kind),p=matched[kind];
  if(!p){issues.push(kind+": missing or ambiguous product");continue;}
  const units=Array.isArray(p.bubbles)?p.bubbles:[],mapped=mapAvailableUnits(units,kind,p.id);
  if(p.bubbles_count!==expected.length)issues.push(kind+": inventory count differs from plan");
  if(units.length!==expected.length||mapped.size!==expected.length)issues.push(kind+": incomplete or ambiguous unit codes");
  for(const r of expected){
   const unit=mapped.get(r.number);
   if(!unit)continue;
   if(ids.has(unit.id))issues.push("Duplicate unit ID across room types: "+r.number);
   ids.add(unit.id);
   rows.push({room:r.number,type:kind,slug:p.slug_en,unit_id:unit.id,code:unit.code,status:unit.status});
  }
 }
 const active=catalog.filter(p=>p?.is_active===true);
 if(active.length!==3)issues.push("Expected exactly 3 active accommodation types; received "+active.length);
 return {matched,issues,rows};
}
async function main(){
 const [rawApi,rawFrontend]=process.argv.slice(2);
 if(!rawApi||!rawFrontend)throw Error("Usage: node scripts/audit-room-inventory.mjs <API origin> <website origin>");
 const api=checkedOrigin(rawApi),frontend=checkedOrigin(rawFrontend),window=futureWindow();
 const failures=[];
 async function get(path,locale){
  const response=await fetch(api+"/api/v1/"+path,{headers:{Accept:"application/json","Accept-Language":locale,Origin:frontend},redirect:"error",signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw Error(path+": HTTP "+response.status);
  if(![frontend,"*"].includes(response.headers.get("access-control-allow-origin")))throw Error(path+": CORS mismatch");
  const body=await response.json();
  if(body?.success!==true||!("data" in body))throw Error(path+": invalid envelope");
  return body.data;
 }
 let baseline;
 for(const locale of ["en","ar"]){
  try{
   const catalog=await get("accommodations",locale);
   const contract=catalogIssues(catalog,"stay");
   if(contract.length)failures.push(...contract.map(v=>locale+": "+v));
   if(!Array.isArray(catalog))continue;
   const result=auditInventory(catalog);
   failures.push(...result.issues.map(v=>locale+": "+v));
   console.log("CATALOG "+locale);console.table(result.rows);
   const identity=JSON.stringify(result.rows.map(({room,unit_id,slug})=>({room,unit_id,slug})));
   if(baseline!==undefined&&identity!==baseline)failures.push("EN/AR room identities differ");
   baseline=identity;
   for(const kind of roomKinds){
    const product=result.matched[kind];if(!product)continue;
    try{
     const path="accommodations/"+encodeURIComponent(product.slug_en);
     const detail=await get(path,locale);
     if(detail?.id!==product.id||detail?.slug_en!==product.slug_en)throw Error("Detail identity differs");
     console.log(JSON.stringify({locale,kind,slug:product.slug_en,typeId:product.id,reported_count:product.bubbles_count,catalog_units:publicUnits(product.bubbles),detail_units:publicUnits(detail.bubbles)},null,2));
     const stock=mapAvailableUnits(detail.bubbles??[],kind,product.id);
     const known=mapAvailableUnits(product.bubbles??[],kind,product.id);
     if(stock.size!==known.size||[...known].some(([n,u])=>stock.get(n)?.id!==u.id))failures.push(locale+" "+kind+": catalog/detail units differ");
     const availability=await get(path+"/availability?"+new URLSearchParams(window),locale);
     const issues=availabilityIssues(availability,product);
     if(issues.length)throw Error(issues.join("; "));
     console.log(JSON.stringify({locale,kind,availability:availability.availability,available_count:availability.available_bubbles,available_units:publicUnits(availability.bubbles)},null,2));
     const mapped=mapAvailableUnits(availability.bubbles,kind,product.id);
     if(mapped.size!==availability.bubbles.length||mapped.size!==availability.available_bubbles||availability.availability!==(mapped.size>0))failures.push(locale+" "+kind+": availability count or unit mapping mismatch");
     if([...mapped].some(([n,u])=>known.get(n)?.id!==u.id))failures.push(locale+" "+kind+": availability unit identity differs from catalog");
     console.log(locale+" "+kind+" available room numbers: "+[...mapped.keys()].sort((a,b)=>a-b).join(", "));
    }catch(e){failures.push(locale+" "+kind+": "+e.message);}
   }
  }catch(e){failures.push(locale+": "+e.message);}
 }
 console.log("Read-only test window:",window);
 if(failures.length){console.error("ROOM INVENTORY NOT ACCEPTED");for(const issue of failures)console.error("- "+issue);process.exitCode=1;}
 else console.log("ROOM INVENTORY ACCEPTED: 20 matched rooms; availability identities verified. No bookings created.");
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error(e.message);process.exitCode=1;});
