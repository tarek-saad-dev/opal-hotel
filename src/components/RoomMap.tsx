"use client";
import Link from "next/link";
import {useEffect,useMemo,useRef,useState,type CSSProperties} from "react";
import {nextDay} from "@/lib/booking-preview";
import {DateRangePicker} from "@/components/DateRangePicker";
import {formatShort,nightsCount,nightsLabel} from "@/lib/date-range";
import type {Locale} from "@/lib/hotel-content";
import {makeOpalApi,type Accommodation,type Availability} from "@/lib/opal-api";
import {useHotelMedia} from "@/components/CmsProvider";
import {resolvePoolsideMedia} from "@/lib/room-concepts";
import {roomPlan,roomKinds,roomKindNames,roomMediaKey,roomMapPath,roomMoneyLabel,matchRoomTypes,mapAvailableUnits,exactRoomUnit,exactRoomBookingPath,type RoomKind} from "@/lib/room-layout";
import {toggleRoom,roomCartTotal} from "@/lib/room-cart";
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
 const [filter,setFilter]=useState<Filter>("all");
 const [selectedRooms,setSelectedRooms]=useState<number[]>([]);
 const selected=selectedRooms.at(-1)??null;
 const [step,setStep]=useState<1|2|3>(1);
 const [view,setView]=useState<"map"|"list">("map");
 const [zoom,setZoom]=useState(1);
 const headingRef=useRef<HTMLHeadingElement>(null);
 const stageRef=useRef<HTMLDivElement>(null);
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
  setCheckedKey("");setResults({});setChecking(false);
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
      if(result.availability&&Number.isSafeInteger(result.available_bubbles)&&result.available_bubbles>0&&unit&&(!known||known.id===unit.id))status="available";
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
 const scope=roomPlan.filter(room=>filter==="all"||room.kind===filter);
 const availableCount=scope.filter(room=>statusFor(room)==="available").length;
 const unknownCount=scope.filter(room=>statusFor(room)==="unknown").length;
 const checked=checkedKey===key&&!checking&&Boolean(checkedKey);
 const stayNights=nightsCount(checkIn,checkOut);
 const selectable=(room:typeof roomPlan[number])=>scope.includes(room)&&statusFor(room)==="available"&&checked;
 const statusText=checking||!checked?t("Checking availability…","جارٍ التحقق من التوافر…"):unknownCount===scope.length?t("Availability could not be verified","تعذّر تأكيد التوافر"):t(availableCount+" available"+(unknownCount?" · some unverified":""),availableCount+" متاحة"+(unknownCount?" · بعضها غير مؤكد":""));
 const detailKind=current?.kind??(filter!=="all"?filter:initialKind!=="all"?initialKind:undefined);
 const detailProduct=detailKind?types[detailKind]:undefined;
 const detailMedia=detailKind?media.roomMedia[roomMediaKey(detailKind)]:undefined;
 const exactMedia=detailProduct?resolvePoolsideMedia(media.roomMedia,"bubble_stay",detailProduct.slug_en):undefined;
 const approvedIndices=(mapping:typeof detailMedia)=>mapping?Array.from(new Set([mapping.cover,...mapping.gallery])).filter(i=>media.isReal(i)):[];
 const layoutPhotos=approvedIndices(detailMedia);
 const photos=(layoutPhotos.length?layoutPhotos:approvedIndices(exactMedia)).map(i=>({src:media.images[i].src,alt:ar?media.images[i].altAr:media.images[i].alt}));
 const liveQuote=current&&currentStatus==="available"&&checked&&bookable?results[current.kind]:undefined;
 const nightly=liveQuote?roomMoneyLabel(liveQuote.price_per_night,liveQuote.currency):detailProduct?roomMoneyLabel(detailProduct.price_per_night,detailProduct.currency):null;
 const estimate=liveQuote?roomMoneyLabel(liveQuote.total_estimate,liveQuote.currency):null;
 const description=detailProduct?(ar?detailProduct.description_ar:detailProduct.description_en):null;
 const go=(next:1|2|3)=>{if(next===1){setQuery(0);setCheckedKey("");setSelectedRooms([]);setChecking(false);}setStep(next);setZoom(1);requestAnimationFrame(()=>{window.scrollTo({top:0,behavior:"instant"});headingRef.current?.focus({preventScroll:true});});};
 const requestAvailability=()=>{if(valid&&catalog==="ready"&&!checking){setSelectedRooms([]);setCheckedKey("");setChecking(true);setQuery(v=>v+1);go(2);}};
 const roomTypeLabel=(kind:RoomKind)=>roomKindNames[kind][locale].replace(/ Room$/,"").replace(/^غرفة /,"");
 const chooseFilter=(kind:Filter)=>{setFilter(kind);};
 const invalidateAvailability=()=>{setQuery(0);setCheckedKey("");setSelectedRooms([]);};
 const changeGuests=(delta:number)=>{const next=Math.max(1,Math.min(MAX_GUESTS,guests+delta));if(next!==guests){invalidateAvailability();setGuests(next);}};
 const selectRoom=(number:number)=>{const room=roomPlan.find(r=>r.number===number);if(room&&selectable(room))setSelectedRooms(old=>toggleRoom(old,number));};
 const cart=selectedRooms.map(number=>{
  const room=roomPlan.find(r=>r.number===number)!;
  const p=types[room.kind],result=results[room.kind];
  const unit=p&&result?mapAvailableUnits(result.bubbles,room.kind,p.id).get(number):undefined;
  const verified=checked&&statusFor(room)==="available"&&unit&&exactRoomUnit(p,result,{number,id:unit.id});
  return {room,product:p,unit:verified||undefined,quote:verified?result:undefined};
 });
 const cartTotal=roomCartTotal(cart.map(row=>row.quote));
 const distinct=cart.every(row=>row.unit)&&new Set(cart.map(row=>row.unit?.id)).size===cart.length;
 const canReview=Boolean(checked&&cart.length&&distinct&&cartTotal);
 const cartSummary=cartTotal?roomMoneyLabel(cartTotal.amount,cartTotal.currency):null;
 const titles=[t("Plan your stay","حدد موعد إقامتك"),t("Choose your rooms","اختر غرفك"),t("Review your stay","راجع إقامتك")];
 const stepNames=[t("Stay","الإقامة"),t("Rooms","الغرف"),t("Review","المراجعة")];
 const setMapZoom=(value:number)=>{setZoom(value);requestAnimationFrame(()=>{const el=stageRef.current;if(el){el.scrollLeft=(el.scrollWidth-el.clientWidth)/2;el.scrollTop=(el.scrollHeight-el.clientHeight)/2;}});};
 return <main className={styles.page} data-guided-step={step} data-guided-view={view} dir={ar?"rtl":"ltr"}>
  <header className={styles.header}>
   <Link href={`/${locale}#rooms`} className={styles.brand}>OPAL <small>POOLSIDE</small></Link>
   <ol className={styles.progress} aria-label={t("Booking progress","مراحل الإقامة")}>{stepNames.map((name,i)=><li key={name} aria-current={step===i+1?"step":undefined} data-complete={step>i+1}><span>{step>i+1?"✓":i+1}</span><strong>{name}</strong></li>)}</ol>
   <nav className={styles.nav}><Link href={roomMapPath(ar?"en":"ar",filter==="all"?undefined:filter)}>{ar?"English":"العربية"}</Link></nav>
  </header>
  <div className={styles.shell}>
   <div className={styles.intro}><h1 ref={headingRef} tabIndex={-1}>{titles[step-1]}</h1><p>{step===1?t("Choose the dates and guests for your poolside escape.","اختر تواريخ إقامتك وعدد الضيوف."):step===2?t("Select one or more available rooms on the plan or list.","اختر غرفة أو أكثر من المخطط أو القائمة."):t("Make sure everything is right before continuing.","تأكد من تفاصيل إقامتك قبل المتابعة.")}</p></div>
   {step===1&&<section className={styles.stayScreen}>
    <form id="guided-stay" className={styles.dates} aria-label={t("Stay details","تفاصيل الإقامة")} onSubmit={e=>{e.preventDefault();requestAvailability();}}>
     <DateRangePicker locale={locale} variant="page" checkin={checkIn} checkout={checkOut} min={today} named ids={{checkin:"room-map-checkin",checkout:"room-map-checkout"}} labels={{checkin:t("Check-in","الوصول"),checkout:t("Check-out","المغادرة")}} onChange={range=>{if(range.checkin!==checkIn||range.checkout!==checkOut){invalidateAvailability();setCheckIn(range.checkin);setCheckOut(range.checkout);}}}/>
     <div className={styles.guestField}><div><strong id="room-map-guests-label">{t("Guests","الضيوف")}</strong><small>{t("Guests per room","عدد الضيوف لكل غرفة")}</small></div><div className={styles.guestStepper} role="group" aria-labelledby="room-map-guests-label"><button type="button" aria-label={t("Remove guest","تقليل عدد الضيوف")} disabled={guests<=1} onClick={()=>changeGuests(-1)}>−</button><output aria-live="polite" data-guest-count>{guests}</output><button type="button" aria-label={t("Add guest","زيادة عدد الضيوف")} disabled={guests>=MAX_GUESTS} onClick={()=>changeGuests(1)}>+</button></div></div>
     <div className={styles.nightSummary}>{stayNights?nightsLabel(stayNights,locale):t("Choose a valid stay","حدد تواريخ الإقامة")}</div>
    </form>
    {catalog==="error"&&<p className={styles.notice} role="alert">{t("Room data could not be loaded.","تعذّر تحميل بيانات الغرف.")} <button type="button" onClick={()=>setRetry(v=>v+1)}>{t("Retry","إعادة المحاولة")}</button></p>}
   </section>}
   {step===2&&<section className={styles.mapCard} aria-label={t("Room layout","مخطط الغرف")}>
    <div className={styles.toolbar}>
     <div className={styles.filters} role="group" aria-label={t("Room type","نوع الغرفة")}>{(["all",...roomKinds] as const).map(kind=><button type="button" key={kind} aria-pressed={filter===kind} onClick={()=>chooseFilter(kind)}>{kind==="all"?t("All","الكل"):roomTypeLabel(kind)}</button>)}</div>
     <div className={styles.viewToggle} role="group" aria-label={t("Display","طريقة العرض")}><button type="button" aria-pressed={view==="map"} onClick={()=>setView("map")}>{t("Map","المخطط")}</button><button type="button" aria-pressed={view==="list"} onClick={()=>setView("list")}>{t("List","القائمة")}</button></div>
    </div>
    <div className={styles.mapMeta}><span role="status" data-availability-status>{statusText}</span><span>{t("Illustrative plan · not to scale","مخطط توضيحي · غير مطابق للمقياس")}</span></div>
    {view==="map"?<div className={styles.mapFrame}>
     <div className={styles.planStage} ref={stageRef} dir="ltr" data-zoom={zoom} tabIndex={0} role="region" aria-label={t("Scrollable room map","مخطط الغرف القابل للتحريك")}>
      <div className={styles.plan} dir="ltr" data-room-plan aria-busy={checking} style={{"--zoom":zoom} as CSSProperties}>
       <svg className={styles.landscape} viewBox="32 30 730 678" aria-hidden="true" focusable="false">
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
       {roomPlan.map(room=>{const state=statusFor(room);return <button key={room.number} type="button" data-room-number={room.number} data-room-kind={room.kind} data-room-status={state} aria-pressed={selectedRooms.includes(room.number)} aria-label={`${t("Room","غرفة")} ${room.number} · ${roomKindNames[room.kind][locale]} · ${labels[state]}`} disabled={!selectable(room)} onClick={()=>selectRoom(room.number)} style={{left:(room.x-32)/730*100+"%",top:(room.y-30)/678*100+"%",width:room.w/730*100+"%",height:room.h/678*100+"%"}} className={styles.room}>{selectedRooms.includes(room.number)&&<span className={styles.roomCheck} aria-hidden="true">✓</span>}<strong>{String(room.number).padStart(2,"0")}</strong><small>{roomTypeLabel(room.kind)}</small></button>})}
      </div>
     </div>
     <div className={styles.zoomControls} role="group" aria-label={t("Map zoom","تكبير المخطط")}><button type="button" disabled={zoom<=1} onClick={()=>setMapZoom(Math.max(1,zoom-.5))} aria-label={t("Zoom out","تصغير")}>−</button><button type="button" onClick={()=>setMapZoom(1)} aria-label={t("Reset zoom","إعادة الحجم")}>{Math.round(zoom*100)}%</button><button type="button" disabled={zoom>=2} onClick={()=>setMapZoom(Math.min(2,zoom+.5))} aria-label={t("Zoom in","تكبير")}>+</button></div>
    </div>:<div className={styles.roomList} aria-label={t("Room list","قائمة الغرف")}>{scope.map(room=>{const p=types[room.kind],state=statusFor(room);return <button type="button" key={room.number} data-room-kind={room.kind} data-room-status={state} data-list-room={room.number} aria-pressed={selectedRooms.includes(room.number)} disabled={!selectable(room)} onClick={()=>selectRoom(room.number)}><strong>{t("Room","غرفة")} {String(room.number).padStart(2,"0")}</strong><span>{roomKindNames[room.kind][locale]} · {p?String(p.max_guests)+" "+t("guests","ضيوف"):labels[state]}</span><small>{labels[state]}</small></button>})}</div>}
    <div className={styles.legend}><span><i data-tone="available"/>{labels.available}</span><span><i data-tone="unavailable"/>{t("Unavailable or unverified","غير متاحة أو غير مؤكدة")}</span><span><i data-tone="selected"/>{t("Selected","مختارة")}</span></div>
    {cart.length>0&&<section className={styles.cartPanel} aria-label={t("Selected rooms","الغرف المختارة")}>
      <h2>{t("Selected rooms","الغرف المختارة")} · {cart.length}</h2>
      <div className={styles.cartRows}>{cart.map(row=><div key={row.room.number} className={styles.cartRow}><span><strong>{t("Room","غرفة")} {String(row.room.number).padStart(2,"0")}</strong><small>{roomKindNames[row.room.kind][locale]} · {guests} {t("guests","ضيوف")}</small></span><span dir="ltr">{row.quote?roomMoneyLabel(row.quote.total_estimate,row.quote.currency):"—"}</span><button type="button" aria-label={t("Remove room ","إزالة غرفة ")+row.room.number} onClick={()=>setSelectedRooms(old=>toggleRoom(old,row.room.number))}>×</button></div>)}</div>
      <p className={styles.cartTotal} aria-live="polite">{t("Estimated stay total","إجمالي الإقامة التقديري")} <strong dir="ltr">{cartSummary??"—"}</strong></p>
    </section>}
   </section>}
   {step===3&&current&&<section className={styles.reviewScreen}>
    <div>{detailKind&&<RoomTypePhotos key={detailKind+":"+photos.map(p=>p.src).join("|")} photos={photos} locale={locale} typeName={roomKindNames[detailKind][locale]}/>}</div>
    <div className={styles.reviewDetails}>
     <h2>{cart.length===1?<>{t("Room","غرفة")} <b dir="ltr">{String(current.number).padStart(2,"0")}</b></>:t("Your selected rooms","غرفك المختارة")}</h2>{cart.length>1&&<ul>{cart.map(row=><li key={row.room.number}>{t("Room","غرفة")} {String(row.room.number).padStart(2,"0")} · {roomKindNames[row.room.kind][locale]} · {row.quote?roomMoneyLabel(row.quote.total_estimate,row.quote.currency):"—"}</li>)}</ul>}
     <p>{detailKind&&roomKindNames[detailKind][locale]} · {labels[currentStatus]}</p>
     {description&&<p>{description}</p>}
     <dl className={styles.reviewRows}><div><dt>{t("Arrival – departure","الوصول – المغادرة")}</dt><dd>{formatShort(checkIn,locale)} – {formatShort(checkOut,locale)}</dd></div><div><dt>{t("Stay","الإقامة")}</dt><dd>{nightsLabel(stayNights,locale)} · {guests*cart.length} {t("guests","ضيوف")}</dd></div>{cart.length===1&&<><div><dt>{t("Capacity","السعة")}</dt><dd>{detailProduct?.max_guests??"—"}</dd></div><div><dt>{t("Per night","لليلة")}</dt><dd dir="ltr">{nightly??"—"}</dd></div></>}</dl>
     {cartSummary&&<div className={styles.quote} data-room-estimate><span>{t("Estimated stay total","إجمالي الإقامة التقديري")}</span><strong dir="ltr">{cartSummary}</strong><small>{t("Final total confirmed during booking","الإجمالي النهائي يتأكد أثناء الحجز")}</small></div>}
     {!bookingEnabled&&<p className={styles.notice}>{t("Online booking is not open yet.","الحجز الإلكتروني غير متاح حاليًا.")}</p>}
    </div>
   </section>}
  </div>
  <footer className={styles.actionBar}>
   <div className={styles.actionInner}>
    <div className={styles.actionSummary} aria-live="polite">{step===1?<><strong>{stayNights?nightsLabel(stayNights,locale):t("Your stay","إقامتك")}</strong><small>{guests} {t("guests","ضيوف")}</small></>:current?<><strong>{cart.length} {t("selected rooms","غرف مختارة")}</strong><small>{cartSummary??t("Estimate unavailable","التقدير غير متاح")}</small></>:<><strong>{checking?t("Checking…","جارٍ التحقق…"):t("Select a room","اختر غرفة")}</strong><small>{checked?statusText:t("Please wait for availability","انتظر التحقق من التوافر")}</small></>}</div>
    <div className={styles.actions}>
     {step===1?<Link className={styles.backAction} href={`/${locale}#rooms`}>{t("Back","رجوع")}</Link>:<button type="button" className={styles.backAction} onClick={()=>go(step===2?1:2)}>{t("Back","رجوع")}</button>}
     {step===1?<button form="guided-stay" type="submit" className={styles.primaryAction} disabled={!valid||catalog!=="ready"||checking}>{t("Show available rooms","عرض الغرف المتاحة")}</button>:step===2?(checked&&!current&&availableCount===0?<button type="button" className={styles.primaryAction} onClick={unknownCount?requestAvailability:()=>go(1)}>{unknownCount?t("Retry availability","إعادة التحقق من التوافر"):t("Change stay","تغيير الإقامة")}</button>:<button type="button" className={styles.primaryAction} disabled={!canReview} onClick={()=>go(3)}>{t("Continue to review","متابعة للمراجعة")}</button>):bookingEnabled&&cart.length===1&&current&&product&&bookable&&canReview?<Link className={styles.primaryAction} href={exactRoomBookingPath(locale,product,{number:current.number,id:bookable.id},checkIn,checkOut,guests)}>{t("Continue with room","تابع حجز الغرفة")} {current.number}</Link>:<button type="button" className={styles.primaryAction} disabled>{bookingEnabled&&cart.length>1?t("Multi-room checkout pending","إتمام حجز الغرف المتعددة غير متاح بعد"):t("Booking not open","الحجز غير متاح حاليًا")}</button>}
    </div>
   </div>
  </footer>
 </main>;
}
