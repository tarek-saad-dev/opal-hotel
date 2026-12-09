import { provenanceEnabled,provenanceCeiling } from "@/lib/booking-provenance";
import { isCmsAuthenticated } from "@/lib/cms-auth";
import { readBookingControl } from "@/lib/cms-store";
import { effectiveBookingControl,defaultBookingControl } from "@/lib/booking-control";
import { poolsideConnection,type Gateway } from "@/lib/opal-api";

// Server-only consumers: pass only the validated public origin to client components.
export function poolsideConfig():{enabled:boolean;catalogEnabled:boolean;origin:string;gateway:Gateway}{
  const enabled=process.env.OPAL_BOOKING_ENABLED==="true"&&process.env.OPAL_BOOKING_MAINTENANCE!=="true";
  const catalogEnabled=enabled||process.env.OPAL_BOOKING_MAINTENANCE==="true"||process.env.OPAL_CATALOG_ENABLED==="true";
  return {enabled,catalogEnabled,...poolsideConnection(process.env.OPAL_API_BASE_URL||process.env.NEXT_PUBLIC_OPAL_API_BASE_URL||"",process.env.OPAL_PAYMENT_GATEWAY)};
}

export async function bookingControlConfig(){
 const config=poolsideConfig();
 const saved=await readBookingControl().catch(()=>defaultBookingControl(config.gateway));
 const managed=process.env.OPAL_CMS_BOOKING_CONTROL==="true";
 const switchEnabled=managed&&process.env.OPAL_CMS_GATEWAY_SWITCH==="true";
 const provenance=provenanceEnabled();
 const modeCeiling=provenanceCeiling();
 const emergency=process.env.OPAL_BOOKING_EMERGENCY_STOP==="true";
 const mockAccess=switchEnabled&&(saved?.gateway??config.gateway)==="mock"?await isCmsAuthenticated():false;
 const runtime={enabled:config.enabled&&!emergency,agency:process.env.OPAL_AGENCY_ENABLED==="true"&&!emergency,origin:config.origin,gateway:config.gateway,managed,switchEnabled,mockAccess,provenance,modeCeiling};
 const effective=effectiveBookingControl(saved,runtime);
 return {...config,...effective,catalogEnabled:config.catalogEnabled||Boolean(saved)||runtime.managed,enabled:effective.channels.day_use||effective.channels.bubble_stay,agencyEnabled:effective.channels.agency,stored:saved,runtime,provenance,modeCeiling};
}
