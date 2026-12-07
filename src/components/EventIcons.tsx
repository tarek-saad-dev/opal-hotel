import type {SVGProps,ReactNode} from "react";
type Props=SVGProps<SVGSVGElement>&{size?:number};
function icon(content:ReactNode){return function Icon({size=18,...props}:Props){return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>{content}</svg>;};}
export const ArrowLeft=icon(<><path d="M20 12H4m7-7-7 7 7 7"/></>);
export const ArrowRight=icon(<><path d="M4 12h16m-7-7 7 7-7 7"/></>);
export const ArrowDown=icon(<><path d="M12 4v16m-7-7 7 7 7-7"/></>);
export const Images=icon(<><rect x="3" y="4" width="18" height="16" rx="2"/><path d="m3 16 5-5 4 4 3-3 6 6"/><circle cx="15" cy="8" r="1"/></>);
export const Maximize2=icon(<><path d="M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4"/></>);
export const X=icon(<><path d="m6 6 12 12M6 18 18 6"/></>);
export const Clock3=icon(<><circle cx="12" cy="12" r="9"/><path d="M12 7v5h5"/></>);
export const Sparkles=icon(<><path d="m12 3 2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2L12 3ZM5 3v4M3 5h4M19 17v4M17 19h4"/></>);
export const CalendarDays=icon(<><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></>);
export const MapPin=icon(<><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></>);
export const Ticket=icon(<><path d="M3 7h18v4a2 2 0 0 0 0 4v2H3v-2a2 2 0 0 0 0-4V7Z M15 7v10" /></>);
export const Users=icon(<><circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5"/></>);
export const ShieldCheck=icon(<><path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6l8-3Z m-3 9 2 2 4-4"/></>);
export const Check=icon(<><path d="m5 12 4 4L19 6"/></>);
