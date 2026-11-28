import { poolsideConnection,type Gateway } from "@/lib/opal-api";

// Server-only consumers: pass only the validated public origin to client components.
export function poolsideConfig():{enabled:boolean;catalogEnabled:boolean;origin:string;gateway:Gateway}{
  const enabled=process.env.OPAL_BOOKING_ENABLED==="true"&&process.env.OPAL_BOOKING_MAINTENANCE!=="true";
  const catalogEnabled=enabled||process.env.OPAL_BOOKING_MAINTENANCE==="true"||process.env.OPAL_CATALOG_ENABLED==="true";
  return {enabled,catalogEnabled,...poolsideConnection(process.env.OPAL_API_BASE_URL||process.env.NEXT_PUBLIC_OPAL_API_BASE_URL||"",process.env.OPAL_PAYMENT_GATEWAY)};
}
