"use client";
import Link from "next/link";
import {useEffect,useMemo,useRef,useState} from "react";
import {nextDay} from "@/lib/booking-preview";
import {DateRangePicker} from "@/components/DateRangePicker";
import {formatShort,nightsCount,nightsLabel} from "@/lib/date-range";
import type {Locale} from "@/lib/hotel-content";
import {makeOpalApi,type Accommodation,type Availability} from "@/lib/opal-api";
import {useHotelMedia} from "@/components/CmsProvider";
import {roomPlan,roomKinds,roomKindNames,roomMediaKey,roomMapPath,roomMoneyLabel,matchRoomTypes,mapAvailableUnits,exactRoomUnit,exactRoomBookingPath,type RoomKind} from "@/lib/room-layout";
import styles from "./room-map.module.css";
type Filter=RoomKind|"all";
const MAX_GUESTS=8; // Same limit as exact-room online checkout.
const todayInCairo=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Cairo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
// A type-level photo gallery: never substitute a different room type or stock photo.
function RoomTypePhotos({photos,locale,typeName}:{photos:{src:string;alt:string}[];locale:Locale;typeName:string}){
 const ar=locale==="ar";
 const [index,setIndex]=useState(0);
 const photo=photos[index];
 return <div className={styles.cover}>
  {photo?<img key={photo.src} src={photo.src} alt={photo.alt||typeName} width={640} height={400} loading="lazy"/>:<div className={styles.coverPlaceholder}><svg viewBox="0 0 120 85" fill="none" stroke="currentColor" strokeWidth="1" aria-hidden="true"><path d="M19 76V42a41 41 0 0 1 82 0v34M29 76V43a31 31 0 0 1 62 0v33M9 76h102M60 8V2"/><path d="M38 62h44M42 55h36M49 47h22" opacity=".5"/></svg><span>{ar?"صور هذا النوع قريبًا":"Room photos coming soon"}</span></div>}
  <span className={styles.typeBadge}>{typeName}</span>
  {photos.length>1&&<div className={styles.photoControls}><button type="button" aria-label={ar?"الصورة السابقة":"Previous photo"} onClick={()=>setIndex(i=>(i+photos.length-1)%photos.length)}>{ar?"›":"‹"}</button><span aria-live="polite" dir="ltr">{index+1} / {photos.length}</span><button type="button" aria-label={ar?"الصورة التالية":"Next photo"} onClick={()=>setIndex(i=>(i+1)%photos.length)}>{ar?"‹":"›"}</button></div>}
 </div>;
}
export function RoomMap({locale,origin,bookingEnabled,initialKind}:{locale:Locale;origin:string;bookingEnabled:boolean;initialKind:Filter}){
 const ar=locale==="ar",t=(en:string,arabic:string)=>ar?arabic:en;
 const media=useHotelMedia();
 const [filter,setFilter]=useState<Filter>(initialKind);
 const [selected,setSelected]=useState<number|null>(null);
 const detailsRef=useRef<HTMLElement>(null);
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
 useEffect(()=>{const date=todayInCairo();setToday(date);setCheckIn(nextDay(date));setCheckOut(nextDay(nextDay(date)));},[]);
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
 const valid=Boolean(today&&checkIn>=today&&checkOut>checkIn&&Number.isInteger(guests)&&guests>=1&&guests<=MAX_GUESTS);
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
 // Map each type once per response, not once per room and UI element.
 const roomStates=useMemo(()=>{
  const states:Record<number,"unknown"|"available"|"unavailable"|"unsuitable">={};
  for(const kind of roomKinds){
   const product=types[kind],result=results[kind];
   const rooms=roomPlan.filter(room=>room.kind===kind);
   const available=product&&result?mapAvailableUnits(result.bubbles,kind,product.id):undefined;
   const inventory=product?mapAvailableUnits(product.bubbles??[],kind,product.id):undefined;
   for(const room of rooms){
    let status:typeof states[number]="unknown";
    if(checkedKey===key&&!checking&&product){
     if(product.max_guests<guests)status="unsuitable";
     else if(result&&available&&inventory){
      const unit=available.get(room.number),known=inventory.get(room.number);
      if(result.availability&&unit&&(!known||known.id===unit.id))status="available";
      // Missing units are unavailable only with complete mapped inventory.
      else if(inventory.size===rooms.length&&result.available_bubbles===available.size&&known&&!unit)status="unavailable";
     }
    }
    states[room.number]=status;
   }
  }
  return states;
 },[types,results,checkedKey,key,checking,guests]);
 const statusFor=(room:typeof roomPlan[number])=>roomStates[room.number]??"unknown";
 const current=roomPlan.find(r=>r.number===selected);
 const product=current?types[current.kind]:undefined;
 const currentStatus=current?statusFor(current):"unknown";
 const candidate=current&&product&&currentStatus==="available"?mapAvailableUnits(results[current.kind]?.bubbles??[],current.kind,product.id).get(current.number):undefined;
 const bookable=current&&product&&candidate&&guests<=MAX_GUESTS&&exactRoomUnit(product,results[current.kind],{number:current.number,id:candidate.id});
 const labels={unknown:t("Not checked","لم يتم التحقق"),available:t("Available","متاحة"),unavailable:t("Unavailable for these dates","غير متاحة لهذه التواريخ"),unsuitable:t("Guest count exceeds capacity","عدد الضيوف أكبر من السعة")};
 const showRoom=(room:typeof roomPlan[number])=>(filter==="all"||filter===room.kind)&&(!availableOnly||statusFor(room)==="available");
 const scope=roomPlan.filter(room=>filter==="all"||room.kind===filter);
 const availableCount=scope.filter(room=>statusFor(room)==="available").length;
 const unknownCount=scope.filter(room=>statusFor(room)==="unknown").length;
 const checked=checkedKey===key&&!checking&&Boolean(checkedKey);
 const stayNights=nightsCount(checkIn,checkOut);
 const statusText=catalog==="loading"?t("Loading rooms…","جارٍ تحميل الغرف…"):checking?t("Checking…","جارٍ التحقق…"):checked?(unknownCount===scope.length?t("Could not verify availability","تعذّر تأكيد التوافر"):availableCount===0&&unknownCount===0?t("No rooms available for this stay","لا توجد غرف متاحة لهذه الإقامة"):t(availableCount+" available"+(unknownCount?" · some unverified":""),availableCount+" متاحة"+(unknownCount?" · بعضها غير مؤكد":""))):t("Check your stay dates","تحقق من تواريخ إقامتك");
 const detailKind=current?.kind??(filter!=="all"?filter:undefined);
 const detailProduct=detailKind?types[detailKind]:undefined;
 const detailMedia=detailKind?media.roomMedia[roomMediaKey(detailKind)]:undefined;
 const photos=detailMedia?Array.from(new Set([detailMedia.cover,...detailMedia.gallery])).filter(i=>media.isReal(i)).map(i=>({src:media.images[i].src,alt:ar?media.images[i].altAr:media.images[i].alt})):[];
 const liveQuote=current&&currentStatus==="available"&&checked&&bookable?results[current.kind]:undefined;
 const nightly=liveQuote?roomMoneyLabel(liveQuote.price_per_night,liveQuote.currency):detailProduct?roomMoneyLabel(detailProduct.price_per_night,detailProduct.currency):null;
 const estimate=liveQuote?roomMoneyLabel(liveQuote.total_estimate,liveQuote.currency):null;
 const description=detailProduct?(ar?detailProduct.description_ar:detailProduct.description_en):null;
 const alternatives=scope.filter(room=>statusFor(room)==="available"&&room.number!==selected);
 const requestAvailability=()=>{if(valid&&catalog==="ready"&&!checking){setCheckedKey("");setQuery(v=>v+1);}};
 const editStay=()=>{const trigger=document.getElementById("room-map-checkin");trigger?.scrollIntoView({block:"center",behavior:"instant"});trigger?.focus({preventScroll:true});trigger?.click();};
 const roomTypeLabel=(kind:RoomKind)=>roomKindNames[kind][locale].replace(/ Room$/,"").replace(/^غرفة /,"");
 const chooseFilter=(kind:Filter)=>{setFilter(kind);setSelected(null);};
 const invalidateAvailability=()=>{setQuery(0);setCheckedKey("");setAvailableOnly(false);};
 const changeGuests=(delta:number)=>{const next=Math.max(1,Math.min(MAX_GUESTS,guests+delta));if(next!==guests){invalidateAvailability();setGuests(next);}};
 const selectRoom=(number:number)=>setSelected(number);
 const clearRoom=()=>{
  const previous=selected;
  setSelected(null);
  if(previous!==null)requestAnimationFrame(()=>{
   const room=document.querySelector<HTMLButtonElement>('[data-room-number="'+previous+'"]');
   if(room&&!room.disabled)room.focus({preventScroll:true});
  });
 };
 return <main className={styles.page} data-room-selected={Boolean(current)} dir={ar?"rtl":"ltr"}>
  <header className={styles.header}>
   <Link href={`/${locale}#rooms`} className={styles.brand}>OPAL <small>POOLSIDE</small></Link>
   <nav className={styles.nav}><Link href={`/${locale}#rooms`}><span aria-hidden="true">{ar?"→":"←"}</span> {t("Back to rooms","العودة للغرف")}</Link><Link href={roomMapPath(ar?"en":"ar",filter==="all"?undefined:filter)}>{ar?"English":"العربية"}</Link></nav>
  </header>
  <div className={styles.shell}>
   <div className={styles.intro}>
    <div><span className={styles.kicker}>{t("YOUR STAY · 01","إقامتك · ٠١")}</span><h1>{t("Choose your room","اختر غرفتك")}</h1><p>{t("Set your dates, then choose your favorite spot around the pool.","حدد تواريخ إقامتك واختر مكانك المفضل حول المسبح.")}</p></div>
    <span className={styles.planCount}><strong dir="ltr">{roomPlan.length}</strong> {t("rooms in the plan","غرفة في المخطط")}</span>
   </div>
   <form className={styles.dates} aria-label={t("Stay details","تفاصيل الإقامة")} onSubmit={e=>{e.preventDefault();requestAvailability();}}>
    <div className={styles.dateLabel}><span className={styles.stepMark}>01</span><span>{t("Your stay","موعد إقامتك")}<small>{stayNights?nightsLabel(stayNights,locale):t("Select your dates","حدد التواريخ")}</small></span></div>
    <DateRangePicker locale={locale} variant="page" checkin={checkIn} checkout={checkOut} min={today} named ids={{checkin:"room-map-checkin",checkout:"room-map-checkout"}} labels={{checkin:t("Check-in","الوصول"),checkout:t("Check-out","المغادرة")}} onChange={range=>{if(range.checkin!==checkIn||range.checkout!==checkOut){invalidateAvailability();setCheckIn(range.checkin);setCheckOut(range.checkout);}}}/>
    <div className={styles.guestField}><span id="room-map-guests-label">{t("Guests","الضيوف")}</span><div className={styles.guestStepper} role="group" aria-labelledby="room-map-guests-label"><button type="button" aria-label={t("Remove guest","تقليل عدد الضيوف")} disabled={guests<=1} onClick={()=>changeGuests(-1)}>−</button><output aria-live="polite" data-guest-count>{guests}</output><button type="button" aria-label={t("Add guest","زيادة عدد الضيوف")} disabled={guests>=MAX_GUESTS} onClick={()=>changeGuests(1)}>+</button></div></div>
    <button className={styles.checkButton} data-checking={checking} type="submit" disabled={!valid||catalog!=="ready"||checking}>{checking?t("Checking…","جارٍ التحقق…"):t("Check availability","تحقق من التوافر")} <span aria-hidden="true" className={checking?styles.checkSpinner:undefined}>{checking?"":ar?"←":"→"}</span></button>
   </form>
   {catalog==="error"&&<div className={styles.notice} role="alert">{t("Live room data could not be loaded. The layout is still available.","تعذّر تحميل بيانات الغرف. لا يزال المخطط متاحًا.")} <button type="button" onClick={()=>setRetry(v=>v+1)}>{t("Retry","إعادة المحاولة")}</button></div>}
   <div className={styles.workspace}>
    <section className={styles.mapCard} aria-label={t("Room layout","مخطط الغرف")}>
     <div className={styles.mapHead}><div><span className={styles.kicker}>{t("02 / EXPLORE","٠٢ / استكشف")}</span><h2>{t("The poolside plan","مخطط الفندق")}</h2></div><span className={styles.mapStatus} data-checking={checking} role="status"><i data-tone={checked&&availableCount>0?"available":"unknown"}/>{statusText}</span></div>
     <div className={styles.toolbar}>
      <div className={styles.filters} role="group" aria-label={t("Room type","نوع الغرفة")}>{(["all",...roomKinds] as const).map(kind=><button type="button" key={kind} aria-pressed={filter===kind} onClick={()=>chooseFilter(kind)}>{kind==="all"?t("All","الكل"):roomTypeLabel(kind)} <small dir="ltr">{kind==="all"?roomPlan.length:roomPlan.filter(r=>r.kind===kind).length}</small></button>)}</div>
      <label className={styles.only}><input type="checkbox" checked={availableOnly} disabled={!checked} onChange={e=>{setAvailableOnly(e.target.checked);setSelected(null);}}/>{t("Available only","المتاح فقط")}</label>
     </div>
     <div className={styles.planStage}>
      <div className={styles.plan} dir="ltr" data-room-plan aria-busy={checking}>
       <svg className={styles.landscape} viewBox="0 0 794 738" aria-hidden="true" focusable="false">
        <defs>
         <pattern id="opal-deck-tiles" width="24" height="24" patternUnits="userSpaceOnUse"><rect width="24" height="24" fill="#e4d5b8"/><path d="M0 0H24V24" fill="none" stroke="#b8a681" strokeOpacity=".35" strokeWidth=".8"/></pattern>
         <pattern id="opal-water" width="46" height="30" patternUnits="userSpaceOnUse"><path d="M-8 8Q4 0 16 8T40 8T64 8M-8 23Q4 15 16 23T40 23T64 23" fill="none" stroke="#cbf6eb" strokeOpacity=".45" strokeWidth="1.1"/></pattern>
         <linearGradient id="opal-pool-water" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#79bcb2"/><stop offset=".47" stopColor="#388d90"/><stop offset="1" stopColor="#236570"/></linearGradient>
         <linearGradient id="opal-pool-stone" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#fff9e8"/><stop offset="1" stopColor="#cdbb95"/></linearGradient>
         <g id="opal-palm"><ellipse cx="5" cy="6" rx="17" ry="15" fill="#344b3730"/><circle r="14" fill="#426951"/>{[0,60,120,180,240,300].map(angle=><path key={angle} transform={`rotate(${angle})`} d="M0 1Q-8 -17 0 -22Q8 -17 0 1Z" fill={angle%120===0?"#78966b":"#547b55"}/>)}<circle r="3" fill="#b4b57a"/></g>
        </defs>
        <rect x="158" y="132" width="473" height="566" rx="14" fill="url(#opal-deck-tiles)" stroke="#bba986" strokeWidth="2"/>
        <rect x="170" y="144" width="449" height="542" rx="10" fill="none" stroke="#fff7df" strokeWidth="3"/>
        <path d="M174 186H615M174 653H615" fill="none" stroke="#9b87694f" strokeDasharray="5 7"/>
        <rect x="238" y="230" width="312" height="356" rx="40" fill="#384e3e28" transform="translate(5 8)"/>
        <path d="M244 548V372a150 150 0 0 1 300 0v176q0 30-30 30H274q-30 0-30-30Z" fill="url(#opal-pool-stone)" stroke="#9e967c" strokeWidth="1.5"/>
        <path d="M257 548V372a137 137 0 0 1 274 0v176q0 17-17 17H274q-17 0-17-17Z" fill="url(#opal-pool-water)"/>
        <path d="M257 548V372a137 137 0 0 1 274 0v176q0 17-17 17H274q-17 0-17-17Z" fill="url(#opal-water)" stroke="#e9f7e8" strokeOpacity=".7" strokeWidth="2"/>
        <path d="M269 534h40m-40 8h40m-40 8h40" stroke="#c6e8e2" strokeWidth="1.5" opacity=".65"/>
        {[196,594].map(x=>[197,328,459,617].map(y=><use key={x+"-"+y} href="#opal-palm" x={x} y={y}/>))}
        {[218,570].map(x=>[268,381,494].map(y=><g key={x+"-"+y} transform={`translate(${x} ${y})`}><rect x="-8" y="-21" width="18" height="44" rx="4" fill="#766c5540" transform="translate(3 3)"/><rect x="-8" y="-21" width="18" height="44" rx="4" fill="#f9f1db" stroke="#ad9c7b"/><path d="M-6 -10H8M-6 -8H8" stroke="#79958a" strokeWidth="2"/></g>))}
        <text x="394" y="414" textAnchor="middle" fill="#fffdf2" fontSize="20" fontFamily="Georgia, serif" letterSpacing="5">POOL</text>
        <text x="394" y="434" textAnchor="middle" fill="#e8f4ee" fontSize="9" letterSpacing="2">OPAL POOLSIDE</text>
        <text x="394" y="646" textAnchor="middle" fill="#746344" fontSize="10" letterSpacing="2">COURTYARD</text>
       </svg>
       {roomPlan.map(room=>{const state=statusFor(room);return <button key={room.number} type="button" data-room-number={room.number} data-room-kind={room.kind} data-room-status={state} aria-pressed={selected===room.number} aria-label={`${t("Room","غرفة")} ${room.number} · ${roomKindNames[room.kind][locale]} · ${labels[state]}`} disabled={!showRoom(room)} onClick={()=>selectRoom(room.number)} style={{left:room.x/794*100+"%",top:room.y/738*100+"%",width:room.w/794*100+"%",height:room.h/738*100+"%"}} className={styles.room}><i className={styles.roomDot} aria-hidden="true"/>{selected===room.number&&<span className={styles.roomCheck} aria-hidden="true">✓</span>}<strong>{String(room.number).padStart(2,"0")}</strong><small>{roomTypeLabel(room.kind)}</small></button>})}
      </div>
     </div>
     <div className={styles.mapFoot}><div className={styles.legend}><span><i data-tone="unknown"/>{labels.unknown}</span><span><i data-tone="available"/>{labels.available}</span><span><i data-tone="unavailable"/>{t("Unavailable","غير متاحة")}</span><span><i data-tone="selected"/>{t("Selected","مختارة")}</span></div><p className={styles.note}>{t("Illustrative layout · not to scale","مخطط توضيحي · غير مطابق للمقياس")}</p></div>
    </section>
    <aside ref={detailsRef} tabIndex={-1} className={styles.details} aria-label={t("Room selection","اختيار الغرفة")}>
     <div className={styles.detailHeader}><span className={styles.kicker}>{t("03 / YOUR ROOM","٠٣ / غرفتك")}</span>{current&&<button className={styles.clear} type="button" onClick={clearRoom} aria-label={t("Clear selection","إلغاء الاختيار")}>×</button>}</div>
     {detailKind&&<RoomTypePhotos key={detailKind+":"+photos.map(p=>p.src).join("|")} photos={photos} locale={locale} typeName={roomKindNames[detailKind][locale]}/>}
     <div className={styles.detailBody} aria-live="polite">
      {current?<><h2 key={current.number} className={styles.selectionTitle} data-selection-title>{t("Room","غرفة")} <b dir="ltr">{String(current.number).padStart(2,"0")}</b></h2><span className={styles.status} data-tone={currentStatus}><i/>{labels[currentStatus]}</span></>:<><h2>{detailKind?roomKindNames[detailKind][locale]:t("Find your favorite","اختر مكانك المفضل")}</h2><p>{detailKind?t("Tap a room on the plan, or choose a number below.","اضغط على غرفة في المخطط أو اختر رقمها أدناه."):t("Choose a room type or any numbered room on the plan.","اختر نوع الغرفة أو اضغط على أي غرفة في المخطط.")}</p></>}
      {detailProduct&&<><div className={styles.facts}><div><span>{t("Capacity","السعة")}</span><strong>{detailProduct.max_guests} {t("guests","ضيوف")}</strong></div><div><span>{t("Per night","لليلة")}</span><strong dir="ltr">{nightly??"—"}</strong></div></div>{description&&<details className={styles.roomDescription}><summary>{t("About this room type","عن نوع الغرفة")}</summary><p>{description}</p></details>}</>}
      {current&&<div className={styles.staySummary}>
       <div className={styles.summaryTop}><strong>{t("Your stay","إقامتك")}</strong><button type="button" onClick={editStay}>{t("Edit dates","تعديل التواريخ")}</button></div>
       <div className={styles.stayDates}><span>{formatShort(checkIn,locale)} – {formatShort(checkOut,locale)}</span><span>{nightsLabel(stayNights,locale)} · {guests} {t("guests","ضيوف")}</span></div>
       {estimate&&<div className={styles.quote} data-room-estimate><span>{t("Estimated stay total","إجمالي الإقامة التقديري")}</span><strong dir="ltr">{estimate}</strong><small>{t("Final total confirmed during booking","الإجمالي النهائي يتأكد أثناء الحجز")}</small></div>}
       {currentStatus==="unknown"&&<button type="button" className={styles.secondaryAction} disabled={!valid||checking||catalog!=="ready"} onClick={requestAvailability}>{checking?t("Checking…","جارٍ التحقق…"):checked?t("Retry availability","إعادة التحقق من التوافر"):t("Check this stay","تحقق من الإقامة")}</button>}
       {(currentStatus==="unavailable"||currentStatus==="unsuitable")&&<div className={styles.alternative}><p>{alternatives.length?t("Other rooms are available for your dates.","توجد غرف أخرى متاحة لنفس التواريخ."):t("Try different dates or a different room type.","جرّب تواريخ أخرى أو نوع غرفة آخر.")}</p><button type="button" className={styles.secondaryAction} onClick={()=>{if(alternatives.length){setSelected(null);setAvailableOnly(true);}else{editStay();}}}>{alternatives.length?t("Show available rooms","عرض الغرف المتاحة"):t("Change stay","تغيير الإقامة")}</button></div>}
      </div>}
      {bookingEnabled&&current&&product&&bookable&&<><Link className={styles.continueBooking} href={exactRoomBookingPath(locale,product,{number:current.number,id:bookable.id},checkIn,checkOut,guests)}>{t("Continue with room","تابع حجز الغرفة")} {current.number} ↗</Link><small>{t("Availability will be checked again before booking.","سيتم التحقق من التوافر مجددًا قبل الحجز.")}</small></>}
     </div>
     <div className={styles.roomPicker}><div className={styles.pickerHead}><strong>{t("Room numbers","أرقام الغرف")}</strong><span>{scope.filter(showRoom).length} {t("shown","ظاهرة")}</span></div><div className={styles.list} aria-label={t("Room list","قائمة الغرف")}>{scope.filter(showRoom).map(room=><button type="button" key={room.number} data-tone={statusFor(room)} aria-pressed={selected===room.number} aria-label={`${t("Select room","اختر غرفة")} ${room.number} · ${labels[statusFor(room)]}`} onClick={()=>selectRoom(room.number)}>{String(room.number).padStart(2,"0")}</button>)}</div>{scope.filter(showRoom).length===0&&<p>{t("No confirmed available rooms for this selection.","لا توجد غرف مؤكدة التوافر لهذا الاختيار.")}</p>}</div>
     {!bookingEnabled&&<div className={styles.bookingNotice}><i aria-hidden="true"/>{t("Explore now · Online booking is not open yet.","استكشف الغرف · الحجز الإلكتروني غير متاح حاليًا.")}</div>}
    </aside>
   </div>
  </div>
  {current&&<div className={styles.mobileSelection} data-selection-dock>
   <div aria-live="polite"><strong>{t("Room","غرفة")} <b dir="ltr">{String(current.number).padStart(2,"0")}</b></strong><small>{roomKindNames[current.kind][locale]} · {labels[currentStatus]}</small></div>
   <button type="button" onClick={()=>{detailsRef.current?.scrollIntoView({block:"start",behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});detailsRef.current?.focus({preventScroll:true});}}>{t("View details","عرض التفاصيل")} <span aria-hidden="true">↓</span></button>
   <button type="button" className={styles.mobileClear} aria-label={t("Clear room selection","إلغاء اختيار الغرفة")} onClick={clearRoom}>×</button>
  </div>}
 </main>;
}
