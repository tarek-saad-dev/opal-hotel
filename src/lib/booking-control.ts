import type {Gateway} from "@/lib/opal-api";

export const bookingChannels=["day_use","bubble_stay","event","agency"] as const;
export type BookingChannel=typeof bookingChannels[number];
export type BookingControl={revision:number;updatedAt:string;channels:Record<BookingChannel,boolean>;gateway:Gateway};
export function defaultBookingControl(gateway:Gateway="paymob"):BookingControl{
 return {revision:0,updatedAt:"",channels:{day_use:false,bubble_stay:false,event:false,agency:false},gateway};
}
export function validateBookingControl(raw:unknown):BookingControl{
 if(!raw||typeof raw!=="object"||Array.isArray(raw))throw new Error("INVALID_BOOKING_CONTROL");
 const v=raw as Record<string,unknown>,channels=v.channels;
 if(!Number.isSafeInteger(v.revision)||Number(v.revision)<0||!channels||typeof channels!=="object"||Array.isArray(channels)||!(v.gateway==="paymob"||v.gateway==="mock"))throw new Error("INVALID_BOOKING_CONTROL");
 const c=channels as Record<string,unknown>;
 if(Object.keys(c).length!==bookingChannels.length||bookingChannels.some(k=>typeof c[k]!=="boolean"))throw new Error("INVALID_BOOKING_CHANNELS");
 return {revision:Number(v.revision),updatedAt:typeof v.updatedAt==="string"?v.updatedAt.slice(0,50):"",channels:{day_use:c.day_use as boolean,bubble_stay:c.bubble_stay as boolean,event:c.event as boolean,agency:c.agency as boolean},gateway:v.gateway};
}
export function effectiveBookingControl(saved:BookingControl|null,runtime:{enabled:boolean;agency:boolean;origin:string;gateway:Gateway;managed?:boolean;switchEnabled?:boolean;mockAccess?:boolean;provenance?:boolean;modeCeiling?:Gateway|null}){
 // No saved policy means legacy runtime behavior. Once the owner saves, each
 // channel is independent. Gateway mismatches stop NEW sales, never rewrite
 // the gateway of a pending reservation or bypass the runtime safety gate.
 const switching=runtime.managed===true&&runtime.switchEnabled===true;
 const gateway=switching&&saved?saved.gateway:runtime.gateway;
 const available=Boolean(runtime.origin),gatewayReady=runtime.provenance===true?(switching&&runtime.modeCeiling===gateway):(switching||!saved||saved.gateway===runtime.gateway);
 const access=!switching||gateway!=="mock"||runtime.mockAccess===true;
 const defaultOpen=!runtime.managed;
 const publicAllowed=available&&runtime.enabled&&gatewayReady&&access,agencyAllowed=available&&runtime.agency&&gatewayReady&&access;
 return {channels:{day_use:publicAllowed&&(saved?.channels.day_use??defaultOpen),bubble_stay:publicAllowed&&(saved?.channels.bubble_stay??defaultOpen),event:publicAllowed&&(saved?.channels.event??defaultOpen),agency:agencyAllowed&&(saved?.channels.agency??defaultOpen)},gatewayReady,gateway,runtimeGateway:runtime.gateway,publicAllowed,agencyAllowed,switching};
}
