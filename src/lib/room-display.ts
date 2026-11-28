import type { Accommodation } from "./opal-api";

/** Presentation only: backend identifiers, payloads and slugs are never renamed. */
export function roomDisplayText(value:string|null|undefined):string {
  return (value??"").replace(/\bbubbles?\b/gi,word=>{
    const replacement=word.toLowerCase()==="bubbles"?"rooms":"room";
    return word===word.toUpperCase()?replacement.toUpperCase():word[0]===word[0].toUpperCase()?replacement[0].toUpperCase()+replacement.slice(1):replacement;
  }).replace(/(?:ال)?فقاعات/g,word=>word.startsWith("ال")?"الغرف":"غرف")
    .replace(/(?:ال)?فقاعة/g,word=>word.startsWith("ال")?"الغرفة":"غرفة");
}

/** Count distinct physical rooms under active public types, never date availability.
 * Null means the API did not supply a complete, consistent inventory. */
export function countPhysicalRooms(types:readonly Accommodation[]):number|null {
  const ids=new Set<number>();
  const typeIds=new Set<number>();
  for(const type of types){
    if(type.is_active!==true)continue;
    if(!Number.isSafeInteger(type.id)||typeIds.has(type.id)||!Array.isArray(type.bubbles))return null;
    typeIds.add(type.id);
    for(const room of type.bubbles){
      if(!room||!Number.isSafeInteger(room.id)||room.accommodation_type_id!==type.id||ids.has(room.id))return null;
      ids.add(room.id);
    }
  }
  return ids.size;
}
