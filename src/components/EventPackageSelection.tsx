"use client";
import {useEffect,useState} from "react";
import {makeOpalApi,type EventLandingFull,type EventAvailability,type OpalLocale} from "@/lib/opal-api";
import {eventDate,eventSelection,type EventQuantities} from "@/lib/event-selection";
import styles from "./event-landing.module.css";
export function EventPackageSelection({landing,locale,origin}:{landing:EventLandingFull;locale:OpalLocale;origin:string}){
 const ar=locale==="ar",t=(en:string,a:string)=>ar?a:en;
 const [selected,setSelected]=useState("");
 const [quantities,setQuantities]=useState<EventQuantities>({});
 const [retry,setRetry]=useState(0);
 const date=eventDate(landing,selected);
 const key=origin+"|"+locale+"|"+landing.slug+"|"+date+"|"+retry;
 const [result,setResult]=useState<{key:string;data:EventAvailability|null}|null>(null);
 const enabled=landing.purchase_enabled===true&&landing.public_sales_enabled===true&&!landing.is_preview&&landing.availability_state==="booking_open";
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
 const money=(amount:number)=>{try{return new Intl.NumberFormat(ar?"ar-EG":"en-GB",{style:"currency",currency:landing.currency}).format(amount);}catch{return landing.currency+" "+amount.toFixed(2);}};
 if(!enabled)return <p role="status">{t("Online event reservations are currently unavailable.","الحجز الإلكتروني للفعاليات غير متاح حاليًا.")}</p>;
 return <div className={styles.selector}>
 {landing.schedule_meta.is_multi_day&&<fieldset><legend>{t("Choose your visit date","اختر تاريخ الزيارة")}</legend><div className={styles.dayGrid}>{landing.date_availability.map(d=><button key={d.visit_date} type="button" aria-pressed={selected===d.visit_date} disabled={!d.bookable||d.is_past||d.sold_out} onClick={()=>{setSelected(d.visit_date);setQuantities({});}}>{d.visit_date}</button>)}</div></fieldset>}
 {date&&(!current?<p role="status">{t("Checking availability…","جارٍ التحقق من التوافر…")}</p>:!current.data?<p role="alert">{t("Availability could not be loaded.","تعذّر تحميل التوافر.")} <button type="button" onClick={()=>{setQuantities({});setRetry(v=>v+1);}}>{t("Retry","إعادة المحاولة")}</button></p>:<><div className={styles.selectionRows}>{selection.rows.map(p=>{
  const otherGuests=selection.guests-p.quantity*p.guests_per_package;
  const guestCap=selection.remaining===null?Number.MAX_SAFE_INTEGER:Math.max(0,Math.floor((selection.remaining-otherGuests)/p.guests_per_package));
  const max=Math.min(p.cap??Number.MAX_SAFE_INTEGER,guestCap);
  return <div key={p.id} className={styles.selectionRow}><span>{ar?p.name_ar:p.name_en}</span><div className={styles.stepper}><button type="button" aria-label={t("Decrease "+p.name_en,"تقليل "+p.name_ar)} disabled={!p.quantity} onClick={()=>setQuantities(q=>({...q,[p.id]:p.quantity-1}))}>−</button><output>{p.quantity}</output><button type="button" aria-label={t("Increase "+p.name_en,"زيادة "+p.name_ar)} disabled={!p.allowed||p.quantity>=max} onClick={()=>setQuantities(q=>({...q,[p.id]:p.quantity+1}))}>+</button></div></div>;
 })}</div><div className={styles.selectionSummary} aria-live="polite"><span>{t("Guests","الضيوف")}: {selection.guests}</span><strong>{t("Estimated total","الإجمالي التقديري")}: {money(selection.total)}</strong></div><p>{t("Checkout is not available on this page yet.","إتمام الحجز غير متاح من هذه الصفحة حاليًا.")}</p></>)}
 </div>;
}
