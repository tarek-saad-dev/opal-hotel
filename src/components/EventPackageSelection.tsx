"use client";
import {useBookingToday} from "@/lib/use-booking-today";
import {useEffect,useRef,useState,type FormEvent} from "react";
import {makeOpalApi,OpalApiError,type Gateway,type EventLandingFull,type EventAvailability,type OpalLocale} from "@/lib/opal-api";
import {eventDate,eventSelection,type EventQuantities} from "@/lib/event-selection";
import {bookingSessionKey,validBookingReference} from "@/lib/poolside-recovery";
import styles from "./event-landing.module.css";
import {bookingDayValid} from "@/lib/date-range";
export function EventPackageSelection({landing,locale,origin,bookingEnabled,gateway}:{landing:EventLandingFull;locale:OpalLocale;origin:string;bookingEnabled:boolean;gateway?:Gateway}){
 const ar=locale==="ar",t=(en:string,a:string)=>ar?a:en;
 const [selected,setSelected]=useState("");
 const [quantities,setQuantities]=useState<EventQuantities>({});
 const [retry,setRetry]=useState(0);
 const today=useBookingToday();
 const candidate=eventDate(landing,selected);
 const date=candidate&&bookingDayValid(candidate,today)?candidate:"";
 const key=origin+"|"+locale+"|"+landing.slug+"|"+date+"|"+retry;
 const [result,setResult]=useState<{key:string;data:EventAvailability|null}|null>(null);
 const enabled=bookingEnabled&&landing.purchase_enabled===true&&landing.public_sales_enabled===true&&!landing.is_preview&&landing.availability_state==="booking_open";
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
 if(!enabled)return <p role="status">{t("Online event reservations are currently unavailable.","الحجز الإلكتروني للفعاليات غير متاح حاليًا.")}</p>;
 return <div className={styles.selector}>{gateway==="mock"&&<p role="status">{t("TEST MODE — no real payment or admission.","وضع اختبار — بدون دفع حقيقي أو دخول للفندق.")}</p>}
 {landing.schedule_meta.is_multi_day&&<fieldset><legend>{t("Choose your visit date","اختر تاريخ الزيارة")}</legend><div className={styles.dayGrid}>{landing.date_availability.map(d=><button key={d.visit_date} type="button" aria-pressed={selected===d.visit_date} disabled={busy||uncertain||!d.bookable||d.is_past||d.sold_out||!bookingDayValid(d.visit_date,today)} onClick={()=>{setSelected(d.visit_date);setQuantities({});}}>{d.visit_date}</button>)}</div></fieldset>}
 {today&&candidate&&!date&&<p role="status">{t("Bookings are available up to six months in advance.","الحجز متاح حتى ستة أشهر مقدمًا.")}</p>}
 {date&&(!current?<p role="status">{t("Checking availability…","جارٍ التحقق من التوافر…")}</p>:!current.data?<p role="alert">{t("Availability could not be loaded.","تعذّر تحميل التوافر.")} <button type="button" onClick={()=>{setQuantities({});setRetry(v=>v+1);}}>{t("Retry","إعادة المحاولة")}</button></p>:<><div className={styles.selectionRows}>{selection.rows.map(p=>{
  const otherGuests=selection.guests-p.quantity*p.guests_per_package;
  const guestCap=selection.remaining===null?Number.MAX_SAFE_INTEGER:Math.max(0,Math.floor((selection.remaining-otherGuests)/p.guests_per_package));
  const max=Math.min(p.cap??Number.MAX_SAFE_INTEGER,guestCap);
  return <div key={p.id} className={styles.selectionRow}><span>{ar?p.name_ar:p.name_en}</span><div className={styles.stepper}><button type="button" aria-label={t("Decrease "+p.name_en,"تقليل "+p.name_ar)} disabled={busy||uncertain||!p.quantity} onClick={()=>setQuantities(q=>({...q,[p.id]:p.quantity-1}))}>−</button><output>{p.quantity}</output><button type="button" aria-label={t("Increase "+p.name_en,"زيادة "+p.name_ar)} disabled={busy||uncertain||!p.allowed||p.quantity>=max} onClick={()=>setQuantities(q=>({...q,[p.id]:p.quantity+1}))}>+</button></div></div>;
 })}</div><div className={styles.selectionSummary} aria-live="polite"><span>{t("Guests","الضيوف")}: {selection.guests}</span><strong>{t("Estimated total","الإجمالي التقديري")}: {money(selection.total)}</strong></div><form onSubmit={create} className={styles.guestForm}>
 <fieldset disabled={busy||uncertain||!selection.valid}><legend>{t("Guest information","بيانات الضيف")}</legend>
 {([{key:"guest_name",type:"text",label:t("Full name","الاسم الكامل"),auto:"name"},{key:"guest_email",type:"email",label:t("Email","البريد الإلكتروني"),auto:"email"},{key:"guest_phone",type:"tel",label:t("Phone","الهاتف"),auto:"tel"}] as const).map(f=><label key={f.key}>{f.label}<input name={f.key} type={f.type} autoComplete={f.auto} required maxLength={255} aria-invalid={!!fields[f.key]}/>{fields[f.key]?.map((message,i)=><small key={i} role="alert">{message}</small>)}</label>)}
 <button type="submit" disabled={busy||uncertain||!selection.valid}>{busy?t("Creating booking…","جارٍ إنشاء الحجز…"):t("Review confirmed price & continue","تأكيد السعر والمتابعة")}</button></fieldset>
 {error&&<p role="alert">{error}</p>}
 </form></>)}
 </div>;
}
