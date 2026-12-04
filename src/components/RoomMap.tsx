"use client";
import Link from "next/link";
import {loadRoomCatalog} from "@/lib/room-catalog-cache";
import {CatalogPhoto} from "@/components/CatalogPhoto";
import {useEffect,useMemo,useRef,useState,type CSSProperties} from "react";
import {nextDay,parseDateStamp} from "@/lib/booking-preview";
import {DateRangePicker} from "@/components/DateRangePicker";
import {formatShort,nightsCount,nightsLabel} from "@/lib/date-range";
import type {Locale} from "@/lib/hotel-content";
import {makeOpalApi,OpalApiError,type Accommodation,type Availability} from "@/lib/opal-api";
import {useHotelMedia} from "@/components/CmsProvider";
import {resolvePoolsideMedia} from "@/lib/room-concepts";
import {roomPlan,roomKinds,roomKindNames,roomMediaKey,roomMapDraftPath,roomMoneyLabel,matchRoomTypes,mapAvailableUnits,exactRoomUnit,exactRoomBookingPath,exactRoomCartBookingPath,MAX_ROOM_GUESTS,MAX_PARTY_GUESTS,parsePartySize,type RoomKind} from "@/lib/room-layout";
import {toggleCartRoom,togglePartyRoom,changeCartGuests,totalCartGuests,roomCartTotal,type RoomCartItem} from "@/lib/room-cart";
import styles from "./room-map.module.css";
type Filter=RoomKind|"all";
const emptySelection:RoomCartItem[]=[];
const MAX_GUESTS=MAX_ROOM_GUESTS; // Per-room API/checkout limit, never the group limit.
const todayInCairo=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Cairo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
// A type-level photo gallery: never substitute a different room type or stock photo.
function RoomTypePhotos({photos,locale,typeName}:{photos:{src:string;alt:string}[];locale:Locale;typeName:string}){
 const ar=locale==="ar";
 const [index,setIndex]=useState(0);
 const photo=photos[index];
 return <div className={styles.cover}>
  {photo?<CatalogPhoto key={photo.src} src={photo.src} alt={photo.alt||typeName} sizes="(max-width: 760px) 92vw, 50vw"/>:<div className={styles.coverPlaceholder}><svg viewBox="0 0 120 85" fill="none" stroke="currentColor" strokeWidth="1" aria-hidden="true"><path d="M19 76V42a41 41 0 0 1 82 0v34M29 76V43a31 31 0 0 1 62 0v33M9 76h102M60 8V2"/><path d="M38 62h44M42 55h36M49 47h22" opacity=".5"/></svg><span>{ar?"صور هذا النوع قريبًا":"Room photos coming soon"}</span></div>}
  <span className={styles.typeBadge}>{typeName}</span>
  {photos.length>1&&<div className={styles.photoControls}><button type="button" aria-label={ar?"الصورة السابقة":"Previous photo"} onClick={()=>setIndex(i=>(i+photos.length-1)%photos.length)}>{ar?"›":"‹"}</button><span aria-live="polite" dir="ltr">{index+1} / {photos.length}</span><button type="button" aria-label={ar?"الصورة التالية":"Next photo"} onClick={()=>setIndex(i=>(i+1)%photos.length)}>{ar?"‹":"›"}</button></div>}
 </div>;
}
export function RoomMap({locale,origin,bookingEnabled,initialKind,initialSelection=emptySelection,initialParty,initialCheckIn="",initialCheckOut="",invalidDraft=false}:{locale:Locale;origin:string;bookingEnabled:boolean;initialKind:Filter;initialSelection?:RoomCartItem[];initialParty?:number;initialCheckIn?:string;initialCheckOut?:string;invalidDraft?:boolean}){
 const ar=locale==="ar",t=(en:string,arabic:string)=>ar?arabic:en;
 const media=useHotelMedia();
 const [filter,setFilter]=useState<Filter>("all");
 const [selection,setSelection]=useState<RoomCartItem[]>(initialSelection);
 const selectedRooms=useMemo(()=>selection.map(r=>r.number),[selection]);
 const totalGuests=totalCartGuests(selection);
 const [partyInput,setPartyInput]=useState(String(initialParty??Math.max(1,totalCartGuests(initialSelection))));
 const partySize=parsePartySize(partyInput);
 const remaining=partySize===null?0:partySize-totalGuests;
 const partyComplete=partySize!==null&&remaining===0;
 const partyStatus=partySize===null?t("Enter a valid group size","أدخل عددًا صحيحًا للمجموعة"):remaining>0?t(remaining+" guests still need a room",remaining+" ضيوف يحتاجون غرفًا"):remaining<0?t((-remaining)+" guests over the group size",(-remaining)+" ضيوف زيادة عن المجموعة"):t("Everyone is assigned","تم توزيع جميع الضيوف");
 const changeParty=(delta:number)=>setPartyInput(old=>String(Math.max(1,Math.min(MAX_PARTY_GUESTS,(parsePartySize(old)??Math.max(1,totalGuests))+delta))));
 const selected=selectedRooms.at(-1)??null;
 const [step,setStep]=useState<2|3>(2);
 const [view,setView]=useState<"map"|"list">("map");
 const [zoom,setZoom]=useState(1);
 const headingRef=useRef<HTMLHeadingElement>(null);
 const stageRef=useRef<HTMLDivElement>(null);
 const [types,setTypes]=useState<Partial<Record<RoomKind,Accommodation>>>({});
 const [catalog,setCatalog]=useState<"loading"|"ready"|"error">("loading");
 const [retry,setRetry]=useState(0);
 const [today,setToday]=useState("");
 const [draftNotice,setDraftNotice]=useState(invalidDraft);
 const [checkIn,setCheckIn]=useState("");
 const [checkOut,setCheckOut]=useState("");
 const guestCount=(number:number)=>selection.find(r=>r.number===number)?.guests??1;
 const quoteCache=useRef(new Map<string,{at:number;result:Availability}>());
 const cooldown=useRef(0);
 const [query,setQuery]=useState(0);
 const [results,setResults]=useState<Record<string,Availability>>({});
 const [checkedKey,setCheckedKey]=useState("");
 const [checking,setChecking]=useState(false);
 const [rateLimitedUntil,setRateLimitedUntil]=useState(0);
 useEffect(()=>{if(!rateLimitedUntil)return;const timer=setTimeout(()=>setRateLimitedUntil(0),Math.max(0,rateLimitedUntil-Date.now()));return()=>clearTimeout(timer);},[rateLimitedUntil]);

 useEffect(()=>{
  const date=todayInCairo();setToday(date);
  if(parseDateStamp(initialCheckIn)!==null&&parseDateStamp(initialCheckOut)!==null&&initialCheckIn>=date&&initialCheckOut>initialCheckIn){setCheckIn(initialCheckIn);setCheckOut(initialCheckOut);}
  else{setCheckIn(nextDay(date));setCheckOut(nextDay(nextDay(date)));if(initialSelection.length||initialCheckIn||initialCheckOut)setDraftNotice(true);}
 },[initialCheckIn,initialCheckOut,initialSelection]);
 useEffect(()=>{
  setCatalog("loading");setTypes({});setCheckedKey("");
  if(!origin){setCatalog("error");return;}
  const controller=new AbortController();
  loadRoomCatalog(origin,locale,retry>0).then(items=>{
   if(controller.signal.aborted)return;
   if(!Array.isArray(items))throw Error("Invalid catalog");
   setTypes(matchRoomTypes(items));setCatalog("ready");
  }).catch(()=>{if(!controller.signal.aborted)setCatalog("error");});
  return()=>controller.abort();
 },[origin,locale,retry]);
 const valid=Boolean(today&&parseDateStamp(checkIn)!==null&&parseDateStamp(checkOut)!==null&&checkIn>=today&&checkOut>checkIn);
 const quoteKey=(kind:RoomKind,count:number)=>kind+":"+count;
 const needed=new Set(roomKinds.filter(kind=>types[kind]&&types[kind]!.max_guests>=1).map(kind=>quoteKey(kind,1)));
 for(const number of selectedRooms){const room=roomPlan[number-1],p=types[room.kind],count=guestCount(number);if(p&&count<=p.max_guests)needed.add(quoteKey(room.kind,count));}
 const requestKeys=Array.from(needed).sort().join(",");
 const scopeKey=JSON.stringify([origin,locale,checkIn,checkOut,query,retry]);
 const key=JSON.stringify([scopeKey,requestKeys]);
 const [resultScope,setResultScope]=useState("");
 const scopedResults=resultScope===scopeKey&&valid&&catalog==="ready"?results:undefined;
 useEffect(()=>{
  setCheckedKey("");setChecking(false);
  if(!valid||catalog!=="ready"||!origin)return;
  const controller=new AbortController(),api=makeOpalApi(origin,locale);
  const next:Record<string,Availability>={};
  const missing:{kind:RoomKind;count:number;request:string;cacheKey:string}[]=[];
  for(const request of requestKeys.split(",").filter(Boolean)){
   const [kind,countText]=request.split(":") as [RoomKind,string],count=Number(countText);
   const p=types[kind];if(!p)continue;
   const cacheKey=JSON.stringify([origin,locale,checkIn,checkOut,p.id,p.slug_en,count,query,retry]);
   const cached=quoteCache.current.get(cacheKey);
   if(cached&&Date.now()-cached.at<15000)next[request]=cached.result;
   else missing.push({kind,count,request,cacheKey});
  }
  setResults({...next});setResultScope(scopeKey);
  if(!missing.length){setCheckedKey(key);return;}
  setChecking(true);
  const timer=setTimeout(async()=>{
   for(let i=0;i<missing.length&&!controller.signal.aborted;i+=3){
    if(Date.now()<cooldown.current)break;
    await Promise.all(missing.slice(i,i+3).map(async item=>{
     try{
      const result=await api.availability(types[item.kind]!.slug_en,checkIn,checkOut,item.count,controller.signal);
      if(controller.signal.aborted||typeof result.availability!=="boolean"||!Array.isArray(result.bubbles)||!Number.isSafeInteger(result.available_bubbles)||result.available_bubbles<0)return;
      next[item.request]=result;quoteCache.current.set(item.cacheKey,{at:Date.now(),result});
      while(quoteCache.current.size>48)quoteCache.current.delete(quoteCache.current.keys().next().value!);
     }catch(e){if(!controller.signal.aborted&&e instanceof OpalApiError&&e.status===429){cooldown.current=Math.max(cooldown.current,Date.now()+Math.max(15000,(e.retryAfter??30)*1000));setRateLimitedUntil(cooldown.current);}}
    }));
    if(!controller.signal.aborted)setResults({...next});
   }
   if(!controller.signal.aborted){setCheckedKey(key);setChecking(false);}
  },missing.every(item=>item.count===1)?0:400);
  return()=>{clearTimeout(timer);controller.abort();};
 },[key,scopeKey,valid,catalog,origin,locale,types,checkIn,checkOut,requestKeys,query,retry]);
 const checked=checkedKey===key&&!checking&&Boolean(checkedKey);
 const resultFor=(room:typeof roomPlan[number])=>scopedResults?.[quoteKey(room.kind,guestCount(room.number))];
 const roomStates=useMemo(()=>{
  const states:Record<number,"unknown"|"available"|"unavailable"|"unsuitable">={};
  const mapped=new Map<string,ReturnType<typeof mapAvailableUnits>>();
  for(const room of roomPlan){
   const p=types[room.kind],count=selection.find(r=>r.number===room.number)?.guests??1,request=quoteKey(room.kind,count),result=scopedResults?.[request];
   let status:typeof states[number]="unknown";
   if(valid&&catalog==="ready"&&p){
    if(p.max_guests<count)status="unsuitable";
    else if(result){
     if(!mapped.has(request))mapped.set(request,mapAvailableUnits(result.bubbles,room.kind,p.id));
     const available=mapped.get(request)!;
     const inventory=mapAvailableUnits(p.bubbles??[],room.kind,p.id),unit=available.get(room.number),known=inventory.get(room.number);
     if(result.availability&&result.available_bubbles===available.size&&unit&&(!known||known.id===unit.id))status="available";
     else if(result.available_bubbles===available.size&&inventory.size===roomPlan.filter(r=>r.kind===room.kind).length&&known&&!unit)status="unavailable";
    }
   }
   states[room.number]=status;
  }
  return states;
 },[types,scopedResults,valid,catalog,selection]);
 const statusFor=(room:typeof roomPlan[number])=>roomStates[room.number]??"unknown";
 const knownCapacity=catalog==="ready"&&roomKinds.every(kind=>Number.isSafeInteger(types[kind]?.max_guests)&&types[kind]!.max_guests>0)?roomPlan.reduce((sum,room)=>sum+Math.min(MAX_GUESTS,types[room.kind]!.max_guests),0):null;
 const current=roomPlan.find(r=>r.number===selected);
 const product=current?types[current.kind]:undefined;
 const currentStatus=current?statusFor(current):"unknown";
 const candidate=current&&product&&currentStatus==="available"?mapAvailableUnits(resultFor(current)?.bubbles??[],current.kind,product.id).get(current.number):undefined;
 const bookable=current&&product&&candidate&&exactRoomUnit(product,resultFor(current),{number:current.number,id:candidate.id});
 const labels={unknown:t("Not checked","لم يتم التحقق"),available:t("Available","متاحة"),unavailable:t("Unavailable for these dates","غير متاحة لهذه التواريخ"),unsuitable:t("Guest count exceeds capacity","عدد الضيوف أكبر من السعة")};
 const scope=roomPlan.filter(room=>filter==="all"||room.kind===filter);
 const availableCount=scope.filter(room=>!selectedRooms.includes(room.number)&&statusFor(room)==="available").length;
 const unknownCount=scope.filter(room=>statusFor(room)==="unknown").length;
 const stayNights=nightsCount(checkIn,checkOut);
 const selectable=(room:typeof roomPlan[number])=>selectedRooms.includes(room.number)||(scope.includes(room)&&statusFor(room)==="available");
 const statusText=rateLimitedUntil?t("Too many requests. Please wait before retrying.","طلبات كثيرة، يرجى الانتظار قبل إعادة المحاولة."):!valid?t("Choose valid stay dates","اختر تواريخ إقامة صحيحة"):catalog==="error"?t("Room data could not be loaded","تعذّر تحميل بيانات الغرف"):checking||!checked?(availableCount?t(availableCount+" available to add · updating quotes",availableCount+" متاحة للإضافة · تحديث الأسعار"):t("Checking availability…","جارٍ التحقق من التوافر…")):unknownCount===scope.length?t("Availability could not be verified","تعذّر تأكيد التوافر"):t(availableCount+" available to add"+(unknownCount?" · some unverified":""),availableCount+" متاحة للإضافة"+(unknownCount?" · بعضها غير مؤكد":""));
 const detailKind=current?.kind??(filter!=="all"?filter:initialKind!=="all"?initialKind:undefined);
 const detailProduct=detailKind?types[detailKind]:undefined;
 const detailMedia=detailKind?media.roomMedia[roomMediaKey(detailKind)]:undefined;
 const exactMedia=detailProduct?resolvePoolsideMedia(media.roomMedia,"bubble_stay",detailProduct.slug_en):undefined;
 const approvedIndices=(mapping:typeof detailMedia)=>mapping?Array.from(new Set([mapping.cover,...mapping.gallery])).filter(i=>media.isReal(i)):[];
 const layoutPhotos=approvedIndices(detailMedia);
 const photos=(layoutPhotos.length?layoutPhotos:approvedIndices(exactMedia)).map(i=>({src:media.images[i].src,alt:ar?media.images[i].altAr:media.images[i].alt}));
 const liveQuote=current&&currentStatus==="available"&&bookable?resultFor(current):undefined;
 const nightly=liveQuote?roomMoneyLabel(liveQuote.price_per_night,liveQuote.currency):detailProduct?roomMoneyLabel(detailProduct.price_per_night,detailProduct.currency):null;
 const description=detailProduct?(ar?detailProduct.description_ar:detailProduct.description_en):null;
 const go=(next:2|3)=>{setStep(next);setZoom(1);requestAnimationFrame(()=>{window.scrollTo({top:0,behavior:"instant"});headingRef.current?.focus({preventScroll:true});});};
 const requestAvailability=()=>{if(valid&&!checking&&Date.now()>=cooldown.current)setQuery(v=>v+1);};
 const roomTypeLabel=(kind:RoomKind)=>roomKindNames[kind][locale].replace(/ Room$/,"").replace(/^غرفة /,"");
 const chooseFilter=(kind:Filter)=>{setFilter(kind);};
 const selectRoom=(number:number)=>{const room=roomPlan.find(r=>r.number===number);if(!room||!selectable(room))return;const p=types[room.kind];setSelection(old=>old.some(r=>r.number===number)?toggleCartRoom(old,number):togglePartyRoom(old,number,partySize??1,Math.min(MAX_GUESTS,p?.max_guests??0)));};
 const changeRoomGuests=(number:number,delta:number)=>{const p=types[roomPlan[number-1].kind];if(!p)return;setSelection(old=>changeCartGuests(old,number,delta,Math.min(MAX_GUESTS,p.max_guests)));};
 const cart=selectedRooms.map(number=>{
  const room=roomPlan.find(r=>r.number===number)!;
  const p=types[room.kind],result=resultFor(room);
  const unit=p&&result?mapAvailableUnits(result.bubbles,room.kind,p.id).get(number):undefined;
  const verified=statusFor(room)==="available"&&unit&&exactRoomUnit(p,result,{number,id:unit.id});
  return {room,product:p,guests:guestCount(number),unit:verified||undefined,quote:verified?result:undefined};
 });
 const distinct=cart.every(row=>row.unit)&&new Set(cart.map(row=>row.unit?.id)).size===cart.length;
 const cartTotal=distinct?roomCartTotal(cart.map(row=>row.quote)):null;
 const canReview=Boolean(valid&&cart.length&&distinct&&cartTotal&&partyComplete);
 const cartSummary=cartTotal?roomMoneyLabel(cartTotal.amount,cartTotal.currency):null;
 const titles=[t("Choose your rooms","اختر غرفك"),t("Review your stay","راجع إقامتك")];
 const stepNames=[t("Rooms & stay","الغرف والإقامة"),t("Review","المراجعة")];
 const setMapZoom=(value:number)=>{setZoom(value);requestAnimationFrame(()=>{const el=stageRef.current;if(el){el.scrollLeft=(el.scrollWidth-el.clientWidth)/2;el.scrollTop=(el.scrollHeight-el.clientHeight)/2;}});};
 return <main className={styles.page} data-guided-step={step} data-guided-view={view} dir={ar?"rtl":"ltr"}>
  <header className={styles.header}>
   <Link href={`/${locale}#rooms`} className={styles.brand}>OPAL <small>POOLSIDE</small></Link>
   <ol className={styles.progress} aria-label={t("Booking progress","مراحل الإقامة")}>{stepNames.map((name,i)=><li key={name} aria-current={step===i+2?"step":undefined} data-complete={step>i+2}><span>{step>i+2?"✓":i+1}</span><strong>{name}</strong></li>)}</ol>
   <nav className={styles.nav}><Link href={roomMapDraftPath(ar?"en":"ar",selection,checkIn,checkOut,partySize??undefined)}>{ar?"English":"العربية"}</Link></nav>
  </header>
  <div className={styles.shell}>
   <div className={styles.intro}><h1 ref={headingRef} tabIndex={-1}>{titles[step-2]}</h1><p>{step===2?t("Set your group size, then choose rooms for everyone.","حدد عدد مجموعتك ثم اختر غرفًا تكفي الجميع."):t("Make sure everything is right before continuing.","تأكد من تفاصيل إقامتك قبل المتابعة.")}</p></div>
   {step===2&&<section className={styles.stayScreen}>
    <form id="guided-stay" className={styles.dates} aria-label={t("Stay details","تفاصيل الإقامة")} onSubmit={e=>e.preventDefault()}>
     <DateRangePicker locale={locale} variant="page" checkin={checkIn} checkout={checkOut} min={today} named ids={{checkin:"room-map-checkin",checkout:"room-map-checkout"}} labels={{checkin:t("Check-in","الوصول"),checkout:t("Check-out","المغادرة")}} onChange={range=>{if(range.checkin!==checkIn||range.checkout!==checkOut){setCheckIn(range.checkin);setCheckOut(range.checkout);}}}/>
     <div className={styles.guestField}><div><label htmlFor="room-map-party"><strong>{t("Total guests","إجمالي الضيوف")}</strong></label><small>{t("Your whole group","عدد المجموعة بالكامل")}</small></div><div className={styles.partyStepper}><button type="button" aria-label={t("Fewer total guests","تقليل إجمالي الضيوف")} disabled={partySize===1} onClick={()=>changeParty(-1)}>−</button><input id="room-map-party" data-party-size type="text" inputMode="numeric" maxLength={3} value={partyInput} aria-invalid={partySize===null} onChange={e=>{const raw=e.target.value.replace(/[٠-٩]/g,d=>String(d.charCodeAt(0)-1632)).replace(/[۰-۹]/g,d=>String(d.charCodeAt(0)-1776));if(/^\d{0,3}$/.test(raw))setPartyInput(raw);}}/><button type="button" aria-label={t("More total guests","زيادة إجمالي الضيوف")} disabled={partySize===MAX_PARTY_GUESTS} onClick={()=>changeParty(1)}>+</button></div></div>
     <div className={styles.nightSummary}>{stayNights?nightsLabel(stayNights,locale):t("Choose a valid stay","حدد تواريخ الإقامة")}</div>
    </form>
    {draftNotice&&<p className={styles.notice} role="status">{t("Some saved stay details were invalid or expired. Review your dates and room selection.","بعض تفاصيل الإقامة السابقة غير صالحة أو انتهت. راجع التواريخ والغرف.")} <button type="button" onClick={()=>setDraftNotice(false)}>{t("Dismiss","إغلاق")}</button></p>}
    {catalog==="error"&&<p className={styles.notice} role="alert">{t("Room data could not be loaded.","تعذّر تحميل بيانات الغرف.")} <button type="button" onClick={()=>setRetry(v=>v+1)}>{t("Retry","إعادة المحاولة")}</button></p>}
   </section>}
   {step===2&&<section className={styles.mapCard} aria-label={t("Room layout","مخطط الغرف")}>
    <div className={styles.toolbar}>
     <div className={styles.filters} role="group" aria-label={t("Room type","نوع الغرفة")}>{(["all",...roomKinds] as const).map(kind=><button type="button" key={kind} aria-pressed={filter===kind} onClick={()=>chooseFilter(kind)}>{kind==="all"?t("All","الكل"):roomTypeLabel(kind)}</button>)}</div>
     <div className={styles.viewControls}>{view==="map"&&<div className={styles.zoomControls} data-map-zoom role="group" aria-label={t("Map zoom","تكبير المخطط")}><button type="button" disabled={zoom<=1} onClick={()=>setMapZoom(Math.max(1,zoom-.5))} aria-label={t("Zoom out","تصغير")}>−</button><button type="button" onClick={()=>setMapZoom(1)} aria-label={t("Reset zoom","إعادة الحجم")}>{Math.round(zoom*100)}%</button><button type="button" disabled={zoom>=2} onClick={()=>setMapZoom(Math.min(2,zoom+.5))} aria-label={t("Zoom in","تكبير")}>+</button></div>}<div className={styles.viewToggle} role="group" aria-label={t("Display","طريقة العرض")}><button type="button" aria-pressed={view==="map"} onClick={()=>setView("map")}>{t("Map","المخطط")}</button><button type="button" aria-pressed={view==="list"} onClick={()=>setView("list")}>{t("List","القائمة")}</button></div></div>
    </div>
    <div className={styles.mapMeta}><span role="status" data-availability-status>{statusText}</span>{checked&&(unknownCount>0||cart.some(row=>statusFor(row.room)==="unknown"))&&<button type="button" className={styles.retryAvailability} disabled={Boolean(rateLimitedUntil)} onClick={requestAvailability}>{t("Retry availability","إعادة التحقق من التوافر")}</button>}<span>{t("Illustrative plan · not to scale","مخطط توضيحي · غير مطابق للمقياس")}</span></div>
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
       {roomPlan.map(room=>{const state=statusFor(room);return <button key={room.number} type="button" data-room-number={room.number} data-room-kind={room.kind} data-room-status={state} aria-pressed={selectedRooms.includes(room.number)} aria-label={`${t("Room","غرفة")} ${room.number} · ${roomKindNames[room.kind][locale]} · ${labels[state]}`} title={types[room.kind]?t("Capacity: ","السعة: ")+types[room.kind]!.max_guests+" "+t("guests","ضيوف"):labels[state]} disabled={!selectable(room)} onClick={()=>selectRoom(room.number)} style={{left:(room.x-32)/730*100+"%",top:(room.y-30)/678*100+"%",width:room.w/730*100+"%",height:room.h/678*100+"%"}} className={styles.room}>{selectedRooms.includes(room.number)&&<span className={styles.roomCheck} aria-hidden="true">✓</span>}<strong>{String(room.number).padStart(2,"0")}</strong><small>{roomTypeLabel(room.kind)}</small></button>})}
      </div>
     </div>

    </div>:<div className={styles.roomList} aria-label={t("Room list","قائمة الغرف")}>{scope.map(room=>{const p=types[room.kind],state=statusFor(room);return <button type="button" key={room.number} data-room-kind={room.kind} data-room-status={state} data-list-room={room.number} aria-pressed={selectedRooms.includes(room.number)} disabled={!selectable(room)} onClick={()=>selectRoom(room.number)}><strong>{t("Room","غرفة")} {String(room.number).padStart(2,"0")}</strong><span>{roomKindNames[room.kind][locale]} · {p?String(p.max_guests)+" "+t("guests","ضيوف"):labels[state]}</span><small>{labels[state]}</small></button>})}</div>}
    <div className={styles.legend}><span><i data-tone="available"/>{labels.available}</span><span><i data-tone="unavailable"/>{t("Unavailable","غير متاحة")}</span><span><i data-tone="unknown"/>{t("Not verified","غير مؤكدة")}</span><span><i data-tone="selected"/>{t("Selected","مختارة")}</span></div>
    <section className={styles.cartPanel} data-room-cart aria-label={t("Selected rooms","الغرف المختارة")}>
      <h2>{t("Selected rooms","الغرف المختارة")} · {cart.length}</h2><div className={styles.partyProgress} data-party-complete={partyComplete} role="status"><div><strong><output data-guest-count>{totalGuests}</output> / {partySize??"—"} {t("guests assigned","ضيوف موزعون")}</strong><small data-party-status>{partyStatus}</small>{knownCapacity!==null&&partySize!==null&&partySize>knownCapacity&&<small>{t("Group exceeds the layout capacity ("+knownCapacity+"). Contact the hotel for group arrangements.","عدد المجموعة يتجاوز سعة المخطط ("+knownCapacity+"). تواصل مع الفندق لترتيب إقامة المجموعة.")}</small>}</div><progress max={partySize??1} value={Math.min(totalGuests,partySize??1)} aria-label={t("Guest allocation","توزيع الضيوف")}/></div>
      {!cart.length&&<div className={styles.cartEmpty}><strong>{t("Start with any available room","ابدأ باختيار أي غرفة متاحة")}</strong><p>{t("Guests are assigned as you add rooms. You can adjust each room separately.","يتم توزيع الضيوف عند إضافة الغرف، ويمكنك تعديل عددهم في كل غرفة.")}</p></div>}
      <div className={styles.cartRows}>{cart.map(row=><div key={row.room.number} className={styles.cartRow} data-room-cart-item={row.room.number}><div><strong>{t("Room","غرفة")} {String(row.room.number).padStart(2,"0")}</strong><small>{roomKindNames[row.room.kind][locale]} · {t("Up to","حتى")} {row.product?.max_guests??"—"} {t("guests","ضيوف")}</small><small>{t("Guests","الضيوف")}</small><div className={styles.cartGuests}><button type="button" disabled={row.guests<=1} aria-label={t("Remove guest from room ","تقليل ضيوف غرفة ")+row.room.number} onClick={()=>changeRoomGuests(row.room.number,-1)}>−</button><output aria-label={t("Guests in room ","ضيوف غرفة ")+row.room.number}>{row.guests}</output><button type="button" disabled={!row.product||row.guests>=Math.min(MAX_GUESTS,row.product.max_guests)} aria-label={t("Add guest to room ","زيادة ضيوف غرفة ")+row.room.number} onClick={()=>changeRoomGuests(row.room.number,1)}>+</button></div>{!row.unit&&<small role="status">{checked?labels[statusFor(row.room)]:t("Updating…","جارٍ التحديث…")}</small>}</div><span className={styles.cartPrice}><strong dir="ltr">{row.quote?roomMoneyLabel(row.quote.total_estimate,row.quote.currency):"—"}</strong>{row.quote&&<small>{nightsLabel(stayNights,locale)} · <b dir="ltr">{roomMoneyLabel(row.quote.price_per_night,row.quote.currency)}</b> {t("/ night","/ ليلة")}</small>}</span><button type="button" aria-label={t("Remove room ","إزالة غرفة ")+row.room.number} onClick={()=>setSelection(old=>toggleCartRoom(old,row.room.number))}>×</button></div>)}</div>
      {cart.length>0&&<p className={styles.cartTotal}><small>{t("Adding guests may not change a per-room rate. Final total is confirmed at booking.","قد لا يتغير سعر الغرفة بزيادة الضيوف داخل السعة. يؤكد الإجمالي النهائي عند الحجز.")}</small></p>}
    </section>
   </section>}
   {step===3&&current&&<section className={styles.reviewScreen}>
    <div>{cart.length>1&&<div className={styles.reviewCart}>{cart.map(row=><article key={row.room.number}><strong>{t("Room","غرفة")} {String(row.room.number).padStart(2,"0")} · {roomKindNames[row.room.kind][locale]}</strong><span>{row.guests} {t(row.guests===1?"guest":"guests","ضيوف")} · {nightsLabel(stayNights,locale)}</span><b dir="ltr">{row.quote?roomMoneyLabel(row.quote.total_estimate,row.quote.currency):"—"}</b></article>)}</div>}{cart.length===1&&detailKind&&<RoomTypePhotos key={detailKind+":"+photos.map(p=>p.src).join("|")} photos={photos} locale={locale} typeName={roomKindNames[detailKind][locale]}/>}</div>
    <div className={styles.reviewDetails}>
     <h2>{cart.length===1?<>{t("Room","غرفة")} <b dir="ltr">{String(current.number).padStart(2,"0")}</b></>:t("Your selected rooms","غرفك المختارة")}</h2>
     {cart.length===1&&<><p>{detailKind&&roomKindNames[detailKind][locale]} · {labels[currentStatus]}</p>
     {description&&<p>{description}</p>}</> }
     <dl className={styles.reviewRows}><div><dt>{t("Arrival – departure","الوصول – المغادرة")}</dt><dd>{formatShort(checkIn,locale)} – {formatShort(checkOut,locale)}</dd></div><div><dt>{t("Stay","الإقامة")}</dt><dd>{nightsLabel(stayNights,locale)} · {cart.reduce((sum,row)=>sum+row.guests,0)} {t("guests","ضيوف")}</dd></div>{cart.length===1&&<><div><dt>{t("Capacity","السعة")}</dt><dd>{detailProduct?.max_guests??"—"}</dd></div><div><dt>{t("Per night","لليلة")}</dt><dd dir="ltr">{nightly??"—"}</dd></div></>}</dl>
     {cartSummary&&<div className={styles.quote} data-room-estimate><span>{t("Estimated stay total","إجمالي الإقامة التقديري")}</span><strong dir="ltr">{cartSummary}</strong><small>{t("Final total confirmed during booking","الإجمالي النهائي يتأكد أثناء الحجز")}</small></div>}
     {!bookingEnabled&&<p className={styles.notice}>{t("Online booking is not open yet.","الحجز الإلكتروني غير متاح حاليًا.")}</p>}
    </div>
   </section>}
  </div>
  <footer className={styles.actionBar}>
   <div className={styles.actionInner}>
    <div className={styles.actionSummary} aria-live="polite"><strong>{cart.length?cart.length+" "+t(cart.length===1?"room":"rooms","غرف")+" · "+(step===2?totalGuests+"/"+(partySize??"—"):totalGuests)+" "+t("guests","ضيوف")+" · "+nightsLabel(stayNights,locale):t("Select rooms","اختر الغرف")}</strong><small>{cartSummary?<>{t("Estimated total","الإجمالي التقديري")} <b dir="ltr">{cartSummary}</b></>:cart.length?(checking||!checked?t("Updating estimate…","جارٍ تحديث التقدير…"):t("Check selected rooms","راجع الغرف المختارة")):partyStatus}</small></div>
    <div className={styles.actions}>
     {step===2?<Link className={styles.backAction} href={`/${locale}#rooms`}>{t("Back","رجوع")}</Link>:<button type="button" className={styles.backAction} onClick={()=>go(2)}>{t("Back","رجوع")}</button>}
     {step===2?<button type="button" className={styles.primaryAction} disabled={!canReview} onClick={()=>go(3)}>{t("Continue to review","متابعة للمراجعة")}</button>:bookingEnabled&&cart.length===1&&current&&product&&bookable&&canReview?<Link className={styles.primaryAction} href={exactRoomBookingPath(locale,product,{number:current.number,id:bookable.id},checkIn,checkOut,guestCount(current.number))}>{t("Continue with room","تابع حجز الغرفة")} {current.number}</Link>:bookingEnabled&&canReview?<Link className={styles.primaryAction} href={exactRoomCartBookingPath(locale,cart.map(row=>({number:row.room.number,id:row.unit!.id,guests:row.guests})),checkIn,checkOut)}>{t("Continue with rooms","تابع حجز الغرف")} ({cart.length})</Link>:<button type="button" className={styles.primaryAction} disabled>{t("Booking not open","الحجز غير متاح حاليًا")}</button>}
    </div>
   </div>
  </footer>
 </main>;
}
