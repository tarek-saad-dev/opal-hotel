"use client";
import {useBookingToday} from "@/lib/use-booking-today";
import {useEffect,useRef,useState,type FormEvent} from "react";
import {makeOpalApi,OpalApiError,type Gateway,type EventLandingFull,type EventAvailability,type OpalLocale} from "@/lib/opal-api";
import {eventDate,eventSelection,type EventQuantities} from "@/lib/event-selection";
import {bookingSessionKey,validBookingReference} from "@/lib/poolside-recovery";
import {Ticket,Users,ShieldCheck,Check,ArrowRight} from "./EventIcons";
import {bookingDayValid} from "@/lib/date-range";
export function EventPackageSelection({landing,locale,origin,bookingEnabled,gateway,preview=false}:{landing:EventLandingFull;locale:OpalLocale;origin:string;bookingEnabled:boolean;gateway?:Gateway;preview?:boolean}){
 const ar=locale==="ar",t=(en:string,a:string)=>ar?a:en;
 const [selected,setSelected]=useState("");
 const [quantities,setQuantities]=useState<EventQuantities>({});
 const [retry,setRetry]=useState(0);
 const today=useBookingToday();
 const candidate=eventDate(landing,selected);
 const date=candidate&&bookingDayValid(candidate,today)?candidate:"";
 const key=origin+"|"+locale+"|"+landing.slug+"|"+date+"|"+retry;
 const [result,setResult]=useState<{key:string;data:EventAvailability|null}|null>(null);
 const enabled=!preview&&bookingEnabled&&landing.purchase_enabled===true&&landing.public_sales_enabled===true&&!landing.is_preview&&landing.availability_state==="booking_open";
 useEffect(()=>{
  if(!enabled||!date||!origin)return;
  const controller=new AbortController();
  makeOpalApi(origin,locale).eventAvailability(landing.slug,date,controller.signal).then(data=>{
   if(!controller.signal.aborted)setResult({key,data});
  }).catch(()=>{if(!controller.signal.aborted)setResult({key,data:null});});
  return()=>controller.abort();
 },[enabled,date,origin,locale,landing.slug,key]);
 const current=result?.key===key?result:null;
 const selection=eventSelection(landing,current?.data??null,quantities);
 const lock=useRef(false);
 const [busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false),[error,setError]=useState("");
 const [fields,setFields]=useState<Record<string,string[]>>({});
 async function create(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  if(lock.current||uncertain||!enabled||!selection.valid||!date||!bookingDayValid(date))return;
  const form=new FormData(e.currentTarget);
  lock.current=true;setBusy(true);setError("");setFields({});
  let sent=false;
  try{
   const api=makeOpalApi(origin,locale,gateway);
   const fresh=await api.eventAvailability(landing.slug,date);
   const checked=eventSelection(landing,fresh,quantities);
   if(!checked.valid||checked.rows.some(p=>p.quantity!==(quantities[p.id]??0))){
    setResult({key,data:fresh});setError(t("Availability changed. Review your selection.","تغير التوافر، راجع اختياراتك."));return;
   }
   sent=true;
   const created=await api.createEvent({product_type:"event",event_edition_id:landing.event_edition_id,visit_date:date,packages:checked.rows.filter(p=>p.quantity>0).map(p=>({package_id:p.id,quantity:p.quantity})),guest_name:String(form.get("guest_name")??"").trim(),guest_email:String(form.get("guest_email")??"").trim(),guest_phone:String(form.get("guest_phone")??"").trim()});
   if(!created||created.product_type!=="event"||typeof created.booking_reference!=="string"||!validBookingReference(created.booking_reference))throw new Error("Invalid booking response");
   try{sessionStorage.setItem(bookingSessionKey,created.booking_reference);}catch{}
   window.location.assign("/"+locale+"/booking/status?"+new URLSearchParams({reference:created.booking_reference}));
  }catch(e){
   const status=e instanceof OpalApiError?e.status:0;
   if(e instanceof OpalApiError)setFields(e.fields);
   if(sent&&(status===0||status>=500||status===409)){setUncertain(true);setError(t("The booking may have been created. Contact the hotel before trying again.","قد يكون الحجز تم بالفعل. تواصل مع الفندق قبل إعادة المحاولة."));}
   else setError(status===429?t("Too many requests. Try again later.","طلبات كثيرة، حاول لاحقًا."):status===422?t("Review guest details or package availability.","راجع بيانات الضيف وتوافر الباقات."):t("Booking is currently unavailable.","الحجز غير متاح حاليًا."));
  }finally{lock.current=false;setBusy(false);}
 }
 const money=(amount:number)=>{try{return new Intl.NumberFormat(ar?"ar-EG":"en-GB",{style:"currency",currency:landing.currency}).format(amount);}catch{return landing.currency+" "+amount.toFixed(2);}};
 const available=enabled&&Boolean(date&&current?.data);
 const safeImage=(url:string|null)=>{try{if(!url)return null;const u=new URL(url);return u.origin===new URL(origin).origin&&!u.username&&!u.password?u.href:null;}catch{return null;}};
 return <div>
 {enabled&&gateway==="mock"&&<p role="status" className="event-preview-notice">{t("TEST MODE — no real payment or admission.","وضع اختبار — بدون دفع حقيقي أو دخول للفندق.")}</p>}
 {enabled&&landing.schedule_meta.is_multi_day&&<fieldset style={{border:0,padding:0,minWidth:0}}><legend>{t("Choose your visit date","اختر تاريخ الزيارة")}</legend><div className="event-date-grid">{landing.date_availability.map(d=><button key={d.visit_date} type="button" aria-pressed={selected===d.visit_date} disabled={busy||uncertain||!d.bookable||d.is_past||d.sold_out||!bookingDayValid(d.visit_date,today)} onClick={()=>{setSelected(d.visit_date);setQuantities({});}}>{d.visit_date}</button>)}</div></fieldset>}
 {enabled&&today&&candidate&&!date&&<p role="status">{t("Bookings are available up to six months in advance.","الحجز متاح حتى ستة أشهر مقدمًا.")}</p>}
 {enabled&&date&&(!current?<p role="status">{t("Checking availability…","جارٍ التحقق من التوافر…")}</p>:!current.data?<p role="alert">{t("Availability could not be loaded.","تعذّر تحميل التوافر.")} <button className="event-landing-primary" type="button" onClick={()=>{setQuantities({});setRetry(v=>v+1);}}>{t("Retry","إعادة المحاولة")}</button></p>:null)}
 <div className={"event-booking-grid"+(available?" event-booking-grid--checkout":"")}>
 <div className="event-package-list">{selection.rows.map(p=>{
  const otherGuests=selection.guests-p.quantity*p.guests_per_package;
  const guestCap=selection.remaining===null?Number.MAX_SAFE_INTEGER:Math.max(0,Math.floor((selection.remaining-otherGuests)/p.guests_per_package));
  const max=Math.min(p.cap??Number.MAX_SAFE_INTEGER,guestCap);
  const name=ar?p.name_ar:p.name_en,image=safeImage(p.image_url);
  return <article key={p.id} data-event-reveal className={"event-package-card"+(p.quantity>0?" event-package-card--selected":"")+(image?" event-package-card--media":"")}>
   {image&&<div className="event-package-image"><img src={image} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={e=>{e.currentTarget.hidden=true;}}/></div>}
   <div className="event-package-content"><div className="event-package-top"><span className="event-package-kicker"><Ticket size={14}/>{t("Event package","باقة دخول")}</span>{p.quantity>0&&<span className="event-package-selected-label"><Check size={13}/>{t("Selected","تم الاختيار")}</span>}{available&&!p.allowed&&<span className="event-package-unavailable">{t("Unavailable","غير متاحة")}</span>}</div>
   <h3>{name}</h3>{(ar?p.description_ar:p.description_en)&&<p className="event-package-description">{ar?p.description_ar:p.description_en}</p>}<div className="event-package-guests"><Users size={17}/>{p.guests_per_package} {t("guests per package","ضيوف لكل باقة")}</div>
   <div className="event-package-bottom"><div className="event-package-price"><strong>{p.website_price}</strong> <span>{landing.currency}</span><small>{t("per package","لكل باقة")}</small></div>{available&&<div className="event-quantity-group"><span>{t("Quantity","الكمية")}</span><div className="event-quantity-stepper"><button type="button" aria-label={t("Decrease "+p.name_en,"تقليل "+p.name_ar)} disabled={busy||uncertain||!p.quantity} onClick={()=>setQuantities(q=>({...q,[p.id]:p.quantity-1}))}>−</button><output aria-label={t("Quantity "+p.name_en,"كمية "+p.name_ar)}>{p.quantity}</output><button type="button" aria-label={t("Increase "+p.name_en,"زيادة "+p.name_ar)} disabled={busy||uncertain||!p.allowed||p.quantity>=max} onClick={()=>setQuantities(q=>({...q,[p.id]:p.quantity+1}))}>+</button></div></div>}</div></div>
  </article>;
 })}{!selection.rows.length&&<p className="event-empty-selection">{t("No packages to display.","لا توجد باقات للعرض.")}</p>}</div>
 {available&&<aside id="event-order-summary" className="event-order-panel" aria-label={t("Booking summary","ملخص الحجز")}><div className="event-eyebrow"><span/>{t("Your reservation","حجزك")}</div><h3>{t("Booking summary","ملخص الحجز")}</h3>
 {selection.guests>0?<div className="event-order-lines">{selection.rows.filter(p=>p.quantity>0).map(p=><div key={p.id}><span>{p.quantity} × {ar?p.name_ar:p.name_en}</span><strong>{money(Number(p.website_price)*p.quantity)}</strong></div>)}</div>:<p className="event-empty-selection">{t("No packages selected yet.","لم تختر أي باقات بعد.")}</p>}
 <p aria-live="polite" className="event-order-estimate">{t("Guests","الضيوف")}: {selection.guests} · {t("Estimated total","الإجمالي التقديري")}: <strong className="event-total-animated" key={selection.total}>{money(selection.total)}</strong></p><p className="event-order-note">{t("Prices are estimates; your booking confirms the final total.","الأسعار تقديرية؛ المبلغ النهائي يؤكده الحجز.")}</p>
 <form onSubmit={create}><fieldset className="event-guest-fields" disabled={busy||uncertain||!selection.valid}><legend>{t("Guest information","بيانات الضيف")}</legend>
 {([{key:"guest_name",type:"text",label:t("Full name","الاسم الكامل"),auto:"name"},{key:"guest_email",type:"email",label:t("Email","البريد الإلكتروني"),auto:"email"},{key:"guest_phone",type:"tel",label:t("Phone","الهاتف"),auto:"tel"}] as const).map(f=><label key={f.key}>{f.label}<input name={f.key} type={f.type} autoComplete={f.auto} required maxLength={255} aria-invalid={!!fields[f.key]}/>{fields[f.key]?.map((message,i)=><small key={i} role="alert">{message}</small>)}</label>)}
 <button className="event-landing-primary event-order-submit" type="submit" disabled={busy||uncertain||!selection.valid}>{busy?t("Creating booking…","جارٍ إنشاء الحجز…"):t("Review confirmed price & continue","تأكيد السعر والمتابعة")}</button></fieldset>{error&&<p role="alert" className="event-inline-error">{error}</p>}</form><p className="event-order-reassurance"><ShieldCheck size={16}/>{t("Availability and price confirmed at booking","يتم تأكيد التوافر والسعر قبل إتمام الحجز")}</p></aside>}
 </div>
 {!enabled&&!preview&&<p role="status" className="event-landing-alert">{t("Online event reservations are currently unavailable.","الحجز الإلكتروني للفعاليات غير متاح حاليًا.")}</p>}
 {available&&selection.guests>0&&<div className="event-mobile-reservation" aria-label={t("Quick reservation summary","ملخص سريع للحجز")}><div><span>{t("Estimated total","الإجمالي التقديري")}</span><strong>{money(selection.total)}</strong></div><a href="#event-order-summary" className="event-landing-primary">{t("Review booking","راجع حجزك")}<ArrowRight size={16} className="event-icon-rtl"/></a></div>}
 </div>;
}
