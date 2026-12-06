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
 const runtime={enabled:config.enabled,agency:process.env.OPAL_AGENCY_ENABLED==="true",origin:config.origin,gateway:config.gateway,managed:process.env.OPAL_CMS_BOOKING_CONTROL==="true"};
 const effective=effectiveBookingControl(saved,runtime);
 return {...config,...effective,catalogEnabled:config.catalogEnabled||Boolean(saved)||runtime.managed,enabled:effective.channels.day_use||effective.channels.bubble_stay,agencyEnabled:effective.channels.agency,stored:saved,runtime};
}
