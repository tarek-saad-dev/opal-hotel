export const inboxKinds=["contact","review"] as const;
export type InboxKind=typeof inboxKinds[number];
export const inboxStatuses=["new","read","resolved","archived"] as const;
export type InboxStatus=typeof inboxStatuses[number];
export const subjects=["booking_question","change_booking","cancel_booking","hotel_info","group_booking","other"] as const;
type Base={locale:"en"|"ar";name:string;email:string};
export type GuestMessage=(Base&{kind:"contact";subject:typeof subjects[number];message:string})|(Base&{kind:"review";rating:number;visitMonth:string;story:string;pros:string;cons:string});
export type InboxEntry={id:string;createdAt:string;updatedAt:string;status:InboxStatus;data:GuestMessage};
export function parseGuestMessage(kind:InboxKind,value:unknown):GuestMessage|null{
 if(!value||typeof value!=="object"||Array.isArray(value))return null;
 const v=value as Record<string,unknown>;
 const field=(name:string,max:number,required=true)=>{
  if(typeof v[name]!=="string")return null;
  const s=v[name].trim();return s.length<=max&&(!required||s.length>0)&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(s)?s:null;
 };
 const name=field("name",100),email=field("email",254);
 if((v.locale!=="en"&&v.locale!=="ar")||!name||!email||!/^\S+@[^\s@]+\.[^\s@]+$/.test(email)||email.split("@").length!==2)return null;
 const base={locale:v.locale,name,email} as Base;
 if(kind==="contact"){
  const message=field("message",2000),subject=subjects.find(s=>s===v.subject);
  return message&&subject?{...base,kind,subject,message}:null;
 }
 const story=field("story",1200),pros=field("pros",600,false),cons=field("cons",600,false),visitMonth=field("visitMonth",7,false);
 const parts=new Intl.DateTimeFormat("en",{timeZone:"Africa/Cairo",year:"numeric",month:"2-digit"}).formatToParts(new Date());
 const currentMonth=parts.find(p=>p.type==="year")!.value+"-"+parts.find(p=>p.type==="month")!.value;
 if(!story||pros===null||cons===null||visitMonth===null||visitMonth!==""&&(!/^\d{4}-(0[1-9]|1[0-2])$/.test(visitMonth)||visitMonth>currentMonth)||typeof v.rating!=="number"||!Number.isInteger(v.rating)||v.rating<1||v.rating>10)return null;
 return {...base,kind,rating:v.rating,visitMonth,story,pros,cons};
}
