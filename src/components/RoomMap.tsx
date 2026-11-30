"use client";
import Link from "next/link";
import {useEffect,useState} from "react";
import type {Locale} from "@/lib/hotel-content";
import {makeOpalApi,type Accommodation,type Availability} from "@/lib/opal-api";
import {useHotelMedia} from "@/components/CmsProvider";
import {roomPlan,roomKinds,roomKindNames,roomMediaKey,roomMapPath,matchRoomTypes,mapAvailableUnits,exactRoomUnit,exactRoomBookingPath,type RoomKind} from "@/lib/room-layout";
import styles from "./room-map.module.css";
type Filter=RoomKind|"all";
const todayInLuxor=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Cairo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
export function RoomMap({locale,origin,bookingEnabled,initialKind}:{locale:Locale;origin:string;bookingEnabled:boolean;initialKind:Filter}){
 const ar=locale==="ar",t=(en:string,arabic:string)=>ar?arabic:en;
 const media=useHotelMedia();
 const [filter,setFilter]=useState<Filter>(initialKind);
 const [selected,setSelected]=useState<number|null>(null);
 const [types,setTypes]=useState<Partial<Record<RoomKind,Accommodation>>>({});
 const [catalog,setCatalog]=useState<"loading"|"ready"|"error">("loading");
 const [retry,setRetry]=useState(0);
 const [today,setToday]=useState("");
 const [checkIn,setCheckIn]=useState("");
 const [checkOut,setCheckOut]=useState("");
 const [guests,setGuests]=useState(1);
 const [query,setQuery]=useState(0);
 const [results,setResults]=useState<Partial<Record<RoomKind,Availability>>>({});
 const [checkedKey,setCheckedKey]=useState("");
 const [checking,setChecking]=useState(false);
 const [availableOnly,setAvailableOnly]=useState(false);
 useEffect(()=>setToday(todayInLuxor()),[]);
 useEffect(()=>{
  setCatalog("loading");setTypes({});setCheckedKey("");
  if(!origin){setCatalog("error");return;}
  const controller=new AbortController();
  makeOpalApi(origin,locale).accommodations(controller.signal).then(items=>{
   if(controller.signal.aborted)return;
   if(!Array.isArray(items))throw Error("Invalid catalog");
   setTypes(matchRoomTypes(items));setCatalog("ready");
  }).catch(()=>{if(!controller.signal.aborted)setCatalog("error");});
  return()=>controller.abort();
 },[origin,locale,retry]);
 const valid=Boolean(today&&checkIn>=today&&checkOut>checkIn&&Number.isInteger(guests)&&guests>=1&&guests<=20);
 const key=JSON.stringify([checkIn,checkOut,guests]);
 useEffect(()=>{
  setCheckedKey("");setResults({});setChecking(false);setAvailableOnly(false);
  if(!query||!valid||catalog!=="ready"||!origin)return;
  const controller=new AbortController(),api=makeOpalApi(origin,locale);
  setChecking(true);
  Promise.all(roomKinds.map(async kind=>{
   const p=types[kind];if(!p||p.max_guests<guests)return null;
   try{const result=await api.availability(p.slug_en,checkIn,checkOut,guests,controller.signal);if(typeof result.availability!=="boolean"||!Array.isArray(result.bubbles))return null;return [kind,result] as const;}catch{return null;}
  })).then(items=>{if(!controller.signal.aborted){setResults(Object.fromEntries(items.filter(x=>x!==null)));setCheckedKey(key);setChecking(false);}});
  return()=>controller.abort();
 },[query,key,valid,catalog,origin,locale,types,checkIn,checkOut,guests]);
 const statusFor=(room:typeof roomPlan[number])=>{
  if(checkedKey!==key||checking)return "unknown";
  const p=types[room.kind];if(!p)return "unknown";
  if(p.max_guests<guests)return "unsuitable";
  const result=results[room.kind];if(!result)return "unknown";
  const available=mapAvailableUnits(result.bubbles,room.kind,p.id);
  const inventory=mapAvailableUnits(p.bubbles??[],room.kind,p.id);
  const unit=available.get(room.number),known=inventory.get(room.number);
  if(result.availability&&unit&&(!known||known.id===unit.id))return "available";
  // Absence alone is not proof unless the complete physical inventory has been mapped.
  const expected=roomPlan.filter(r=>r.kind===room.kind).length;
  if(inventory.size===expected&&result.available_bubbles===available.size&&inventory.has(room.number)&&!unit)return "unavailable";
  return "unknown";
 };
 const current=roomPlan.find(r=>r.number===selected);
 const product=current?types[current.kind]:undefined;
 const cover=current?media.roomMedia[roomMediaKey(current.kind)]?.cover:undefined;
 const currentStatus=current?statusFor(current):"unknown";
 const candidate=current&&product&&currentStatus==="available"?mapAvailableUnits(results[current.kind]?.bubbles??[],current.kind,product.id).get(current.number):undefined;
 const bookable=current&&product&&candidate&&guests<=8&&exactRoomUnit(product,results[current.kind],{number:current.number,id:candidate.id});
 const labels={unknown:t("Not checked","لم يتم التحقق"),available:t("Available","متاحة"),unavailable:t("Unavailable for these dates","غير متاحة لهذه التواريخ"),unsuitable:t("Guest count exceeds capacity","عدد الضيوف أكبر من السعة")};
 const showRoom=(room:typeof roomPlan[number])=>(filter==="all"||filter===room.kind)&&(!availableOnly||statusFor(room)==="available");
 return <main className={styles.page} dir={ar?"rtl":"ltr"}>
  <header className={styles.header}><Link href={`/${locale}#rooms`} className={styles.brand}>OPAL <small>POOLSIDE</small></Link><nav><Link href={`/${locale}#rooms`}>{t("Back to rooms","العودة للغرف")}</Link><Link href={roomMapPath(ar?"en":"ar",filter==="all"?undefined:filter)}>{ar?"English":"العربية"}</Link></nav></header>
  <div className={styles.intro}><span className={styles.kicker}>{t("THE POOLSIDE PLAN","مخطط أوبال بول سايد")}</span><h1>{t("Find your place.","اختار مكانك.")}</h1><p>{t("Explore the room layout around the pool. Pick a room to see its details, and choose dates to check availability.","استكشف توزيع الغرف حول المسبح. اختر غرفة لمعرفة تفاصيلها وحدد التواريخ للتحقق من التوافر.")}</p></div>
  <form className={styles.dates} onSubmit={e=>{e.preventDefault();if(valid)setQuery(v=>v+1);}}>
   <label>{t("Check-in","الوصول")}<input type="date" required min={today||undefined} value={checkIn} onChange={e=>setCheckIn(e.target.value)}/></label>
   <label>{t("Check-out","المغادرة")}<input type="date" required min={checkIn||today||undefined} value={checkOut} onChange={e=>setCheckOut(e.target.value)}/></label>
   <label>{t("Guests","الضيوف")}<input type="number" min={1} max={20} required value={guests} onChange={e=>setGuests(Number(e.target.value))}/></label>
   <button type="submit" disabled={!valid||catalog!=="ready"||checking}>{checking?t("Checking…","جارٍ التحقق…"):t("Check availability","تحقق من التوافر")}</button>
  </form>
  {catalog==="error"&&<div className={styles.notice} role="alert">{t("Live room data could not be loaded. The layout is still available.","تعذّر تحميل بيانات الغرف الحية. لا يزال المخطط متاحًا.")} <button type="button" onClick={()=>setRetry(v=>v+1)}>{t("Retry","إعادة المحاولة")}</button></div>}
  {catalog==="loading"&&<p role="status" className={styles.notice}>{t("Loading room data…","جارٍ تحميل بيانات الغرف…")}</p>}
  {!bookingEnabled&&<p className={styles.notice}>{t("Room exploration is open. Online booking is not open yet.","يمكنك استكشاف الغرف. الحجز الإلكتروني غير متاح حاليًا.")}</p>}
  <div className={styles.workspace}>
   <section className={styles.mapCard} aria-label={t("Room layout","مخطط الغرف")}>
    <div className={styles.toolbar}><div className={styles.filters} role="group" aria-label={t("Room type","نوع الغرفة")}>{(["all",...roomKinds] as const).map(kind=><button type="button" key={kind} aria-pressed={filter===kind} onClick={()=>{setFilter(kind);setSelected(null);}}>{kind==="all"?t("All","الكل"):roomKindNames[kind][locale]}</button>)}</div><label className={styles.only}><input type="checkbox" checked={availableOnly} disabled={checkedKey!==key||checking} onChange={e=>{setAvailableOnly(e.target.checked);setSelected(null);}}/>{t("Available only","المتاح فقط")}</label></div>
    <div className={styles.plan} dir="ltr">
     <div className={styles.court} aria-hidden="true"><div className={styles.pool}><span>POOL</span><small>OPAL POOLSIDE</small></div><div className={styles.deck}>{t("Central area","المنطقة المركزية")}</div></div>
     {roomPlan.map(room=><button key={room.number} type="button" data-room-number={room.number} data-room-kind={room.kind} data-room-status={statusFor(room)} aria-pressed={selected===room.number} aria-label={`${t("Room","غرفة")} ${room.number} · ${roomKindNames[room.kind][locale]} · ${labels[statusFor(room)]}`} disabled={!showRoom(room)} onClick={()=>setSelected(room.number)} style={{left:room.x/794*100+"%",top:room.y/738*100+"%",width:room.w/794*100+"%",height:room.h/738*100+"%"}} className={styles.room}><strong>{String(room.number).padStart(2,"0")}</strong><small>{roomKindNames[room.kind][locale].replace(/ Room$/,"").replace(/^غرفة /,"")}</small></button>)}
    </div>
    <div className={styles.legend}><span><i data-tone="unknown"/>{labels.unknown}</span><span><i data-tone="available"/>{labels.available}</span><span><i data-tone="unavailable"/>{t("Unavailable","غير متاحة")}</span><span><i data-tone="selected"/>{t("Selected","مختارة")}</span></div>
    <p className={styles.note}>{t("Illustrative plan, not to scale. Room positions follow the supplied layout; pool shape is illustrative.","مخطط توضيحي غير مطابق للمقياس. مواقع الغرف حسب المخطط المقدم، وشكل المسبح توضيحي.")}</p>
    <div className={styles.list} aria-label={t("Room list","قائمة الغرف")}>{roomPlan.filter(showRoom).map(room=><button type="button" key={room.number} aria-pressed={selected===room.number} onClick={()=>setSelected(room.number)}>{room.number} · {roomKindNames[room.kind][locale]} · {labels[statusFor(room)]}</button>)}</div>
   </section>
   <aside className={styles.details} aria-live="polite">
    {current?<><span className={styles.kicker}>{t("YOUR ROOM","غرفتك")}</span><h2>{t("Room","غرفة")} <b dir="ltr">{String(current.number).padStart(2,"0")}</b></h2><h3>{roomKindNames[current.kind][locale]}</h3>
    {cover!==undefined&&media.isReal(cover)&&<img src={media.images[cover].src} alt={ar?media.images[cover].altAr:media.images[cover].alt} width={640} height={400} loading="lazy"/>}
    <p className={styles.status}>{labels[currentStatus]}</p>
    {product&&<><p>{ar?product.description_ar:product.description_en}</p><p>{t("Maximum guests","الحد الأقصى للضيوف")}: {product.max_guests}</p><strong dir="ltr" className={styles.rate}>{product.currency} {product.price_per_night}</strong><small>{t("Per night · final total confirmed during booking","لليلة · الإجمالي النهائي أثناء الحجز")}</small></>}
    {bookingEnabled&&current&&product&&bookable&&<><Link className={styles.continueBooking} href={exactRoomBookingPath(locale,product,{number:current.number,id:bookable.id},checkIn,checkOut,guests)}>{t("Continue with room","تابع حجز الغرفة")} {current.number} ↗</Link><small>{t("Availability will be checked again before booking.","سيتم التحقق من التوافر مجددًا قبل الحجز.")}</small></>}
    <button className={styles.clear} type="button" onClick={()=>setSelected(null)}>{t("Clear selection","إلغاء الاختيار")}</button></>:<><span className={styles.kicker}>{t("MAKE IT YOURS","اختار مكانك")}</span><h2>{t("Select a room.","اختر غرفة.")}</h2><p>{t("Tap a numbered room on the plan to explore it. The map remains in the same orientation in both languages.","اضغط على غرفة مرقمة في المخطط لاستكشافها. اتجاه المخطط ثابت في اللغتين.")}</p></>}
   </aside>
  </div>
 </main>;
}
