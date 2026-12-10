"use client";
import {useBookingToday} from "@/lib/use-booking-today";

import Link from "next/link";
import {bookingMax,bookingDayValid,bookingStayValid,cairoToday,formatShort,nightsCount,nightsLabel} from "@/lib/date-range";
import { useEffect,useId,useMemo,useRef,useState,type FormEvent } from "react";
import { resolvePoolsideMedia } from "@/lib/room-concepts";
import { useHotelMedia } from "@/components/CmsProvider";
import "./poolside-booking.css";
import "./reservation-experience.css";
import { validBookingReference as referenceValid,bookingSessionKey as sessionKey } from "@/lib/poolside-recovery";
import { bookingStatusCopy } from "@/lib/poolside-status";
import { PoolsidePass } from "@/components/PoolsidePass";
import { DateRangePicker } from "@/components/DateRangePicker";
import {ReservationGuestSheet} from "@/components/ReservationGuestSheet";
import { makeOpalApi,bookingGateway,OpalApiError,isConfirmed,shouldPoll,paymentDestination,type Gateway,type DayUse,type Accommodation,type Availability,type Booking,type BookingInput,type Guest } from "@/lib/opal-api";
import { allocations,validUnits,MAX_ONLINE_UNITS,type UnitSelection,type UnitAvailability } from "@/lib/poolside-allocation";
import { exactRoomUnit,kindForNumber,roomMapDraftPath,roomMediaKey,matchRoomTypes,encodeExactRoomCart,MAX_MAP_ROOMS,type ExactRoomStay,type ExactRoom } from "@/lib/room-layout";
import { roomCartTotal,dayUseEstimate } from "@/lib/room-cart";
import { nextDay,type BookingPreviewInput } from "@/lib/booking-preview";

type Props={provenance?:boolean;locale:"en"|"ar";origin:string;gateway:Gateway;initial:BookingPreviewInput;reference:string;product?:"day_use"|"bubble_stay";slug?:string;exactRoom?:ExactRoom;exactRooms?:ExactRoomStay[];openTypes?:Record<"day_use"|"bubble_stay",boolean>};
function storeReference(reference:string){try{sessionStorage.setItem(sessionKey,reference);}catch{}}
function savedReference(){try{return sessionStorage.getItem(sessionKey)||"";}catch{return "";}}
function errorText(error:unknown,ar:boolean){
  const status=error instanceof OpalApiError?error.status:0;
  const messages:Record<number,[string,string]>={
    401:["Authentication required.","يلزم تسجيل الدخول."],403:["This action is not permitted.","هذا الإجراء غير متاح."],
    404:["Booking or product not found.","الحجز أو المنتج غير موجود."],
    409:["Availability or payment state changed. Refresh before continuing.","تغير التوافر أو حالة الدفع. حدّث البيانات قبل المتابعة."],
    422:["Check the details and current booking state.","راجع البيانات وحالة الحجز الحالية."],
    429:["Too many requests. Please wait before trying again.","طلبات كثيرة. يرجى الانتظار قبل المحاولة مجددًا."],
    500:["Service temporarily unavailable.","الخدمة غير متاحة مؤقتًا."],
  };
  return (messages[status]??["Unable to verify the request. Please try again later.","تعذر التحقق من الطلب. حاول لاحقًا."])[ar?1:0];
}
function GuestStepper({label,value,max,onChange,ar}:{label:string;value:number;max?:number;onChange:(value:number)=>void;ar:boolean}){
  const id=useId(),valid=Number.isSafeInteger(value)&&value>=1;
  const limit=max===undefined?Number.MAX_SAFE_INTEGER:max;
  return <div className="opal-res-guest-stepper"><label htmlFor={id}>{label}</label><div className="opal-res-stepper-controls">
    <button type="button" aria-label={ar?"تقليل "+label:"Decrease "+label} disabled={!valid||value<=1} onClick={()=>onChange(Math.max(1,value-1))}>−</button>
    <input id={id} type="number" inputMode="numeric" min={1} max={max} step={1} required value={value===0?"":value} onChange={e=>onChange(Number(e.target.value))}/>
    <button type="button" aria-label={ar?"زيادة "+label:"Increase "+label} disabled={value>=limit} onClick={()=>onChange(valid?Math.min(limit,value+1):1)}>+</button>
  </div>{max!==undefined&&<span className="opal-res-capacity">{ar?"السعة القصوى: ":"Room capacity: "}{max}</span>}</div>;
}
function money(value:string,currency:string,ar:boolean){
  // Preserve the API decimal string rather than converting money to floating point.
  return ar?value+" "+currency:currency+" "+value;
}
export function PoolsideBooking({provenance=false,locale,origin,gateway,initial,reference:initialRef,product="bubble_stay",slug="",exactRoom,exactRooms,openTypes={day_use:true,bubble_stay:true}}:Props){
  const ar=locale==="ar", t=(en:string,arabic:string)=>ar?arabic:en;
  const media=useHotelMedia();
  const fixedSelection=Boolean(exactRoom||exactRooms);
  const api=useMemo(()=>makeOpalApi(origin,locale,gateway,provenance),[origin,locale,gateway,provenance]);
  const [mode,setMode]=useState<"day_use"|"bubble_stay">(product);
  const [days,setDays]=useState<DayUse[]>([]);
  const [stays,setStays]=useState<Accommodation[]>([]);
  const [catalogLoading,setCatalogLoading]=useState(true);
  const [catalogError,setCatalogError]=useState("");
  const [catalogVersion,setCatalogVersion]=useState(0);
  const [dayId,setDayId]=useState<number|null>(null);
  const [units,setUnits]=useState<UnitSelection[]>(exactRooms?exactRooms.map(r=>({key:r.number,typeId:null,guests:r.guests,bubbleId:r.id})):[{key:1,typeId:null,guests:Math.max(1,initial.adults+initial.children),bubbleId:null}]);
  const nextUnitKey=useRef(2);
  const [automatic,setAutomatic]=useState(!fixedSelection);
  const [selectionNotice,setSelectionNotice]=useState("");
  const initialSelection=useRef(true);
  const today=useBookingToday();
  const [checkIn,setCheckIn]=useState(initial.checkin);
  const [checkOut,setCheckOut]=useState(initial.checkout);
  const [visit,setVisit]=useState(initial.checkin);
  const [guests,setGuests]=useState(Math.max(1,initial.adults+initial.children));
  const [availability,setAvailability]=useState<UnitAvailability>({});
  const [availabilityKey,setAvailabilityKey]=useState("");
  const [availabilityLoading,setAvailabilityLoading]=useState(false);
  const [guest,setGuest]=useState<Guest>({guest_name:"",guest_email:"",guest_phone:""});
  const [fields,setFields]=useState<Record<string,string[]>>({});
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const lock=useRef(false);
  const [reference,setReference]=useState(referenceValid(initialRef)?initialRef:"");
  const [lookup,setLookup]=useState("");
  const [booking,setBooking]=useState<Booking|null>(null);
  const [pollError,setPollError]=useState("");
  const [pollVersion,setPollVersion]=useState(0);
  const [now,setNow]=useState(0);
  const [unknownCreate,setUnknownCreate]=useState(false);
  const [recoveryOpen,setRecoveryOpen]=useState(false);
  const transitionFocus=useRef(false);
  const headingRef=useRef<HTMLHeadingElement>(null);
  const day=days.find(x=>x.id===dayId);
  const stay=stays.find(x=>x.id===units[0]?.typeId);
  const stayGuests=units.reduce((sum,u)=>sum+u.guests,0);
  const mapDraft=exactRooms?exactRooms.map(r=>({number:r.number,guests:units.find(u=>u.key===r.number)?.guests??r.guests})):exactRoom?[{number:exactRoom.number,guests:units[0]?.guests??1}]:[];
  const returnToMap=roomMapDraftPath(locale,mapDraft,checkIn,checkOut);
  const selectionKey=JSON.stringify([checkIn,checkOut,units.map(({key,typeId,guests})=>({key,typeId,guests}))]);
  const exactUnit=exactRoom&&units.length===1&&stay?.slug_en===slug&&availabilityKey===selectionKey?exactRoomUnit(stay,availability[units[0].key],exactRoom):undefined;
  const exactCartValid=(results:UnitAvailability)=>Boolean(exactRooms&&units.length===exactRooms.length&&exactRooms.every(r=>{
    const u=units.find(x=>x.key===r.number),p=stays.find(x=>x.id===u?.typeId);
    return u&&u.bubbleId===r.id&&u.guests>=1&&u.guests<=8&&exactRoomUnit(p,results[u.key],r);
  }));
  const selectedAllocations=availabilityKey===selectionKey?(exactRooms?(exactCartValid(availability)?allocations(units,availability,false):null):exactRoom?(exactUnit?allocations([{...units[0],bubbleId:exactUnit.id}],availability,false):null):allocations(units,availability,automatic)):null;
  const availabilityCurrent=selectedAllocations!==null;
  const validStay=Boolean((!fixedSelection||units.every(u=>u.guests<=8))&&bookingStayValid(checkIn,checkOut,today)&&validUnits(units,stays,exactRooms?MAX_MAP_ROOMS:MAX_ONLINE_UNITS));
  function editUnit(key:number,patch:Partial<Omit<UnitSelection,"key">>){
    setUnits(old=>old.map(u=>u.key===key?{...u,...patch,...(!exactRooms&&("typeId" in patch||"guests" in patch)?{bubbleId:null}:{})}:u));
    setSelectionNotice("");setError("");setFields({});
  }
  useEffect(()=>{
    const current=cairoToday();setNow(Date.now());
    setVisit(v=>bookingDayValid(v,current)?v:current);
    const start=bookingDayValid(initial.checkin,current)&&initial.checkin<bookingMax(current)?initial.checkin:current;
    setCheckIn(start);setCheckOut(v=>bookingStayValid(start,v,current)?v:nextDay(start));
    if(!reference){const saved=savedReference();if(referenceValid(saved))setLookup(saved);}
    const tick=setInterval(()=>setNow(Date.now()),1000);
    return()=>clearInterval(tick);
    // Only initialize once; an entered reference is never replaced by storage.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[]);
  useEffect(()=>{
    if(reference)return;
    const controller=new AbortController();
    setCatalogLoading(true);setCatalogError("");
    Promise.all([api.dayUse(controller.signal),api.accommodations(controller.signal)]).then(([d,s])=>{
      if(controller.signal.aborted)return;
      if(!Array.isArray(d)||!Array.isArray(s))throw new Error("Invalid catalog");
      setDays(d.filter(p=>p.is_active));setStays(s.filter(p=>p.is_active));
      const requested=initialSelection.current;
      initialSelection.current=false;
      const selectedDay=requested&&product==="day_use"&&slug?d.find(p=>p.slug===slug&&p.is_active):undefined;
      const selectedStay=requested&&product==="bubble_stay"&&slug?s.find(p=>p.slug_en===slug&&p.is_active):undefined;
      const missingDay=requested&&product==="day_use"&&!!slug&&!selectedDay;
      const missingStay=requested&&product==="bubble_stay"&&!!slug&&!selectedStay;
      if(missingDay||missingStay)setSelectionNotice(ar?"التجربة المختارة غير متاحة حاليًا. اختر تجربة أخرى.":"The selected experience is unavailable. Please choose another.");
      setDayId(old=>missingDay?null:selectedDay?.id??(d.some(p=>p.id===old&&p.is_active)?old:d.find(p=>p.is_active)?.id??null));
      if(exactRooms){const types=matchRoomTypes(s);setUnits(old=>old.map(u=>({...u,typeId:types[kindForNumber(u.key)]?.id??null})));}
      else setUnits(old=>old.map((u,i)=>({...u,typeId:i===0&&missingStay?null:(i===0?selectedStay?.id:undefined)??(s.some(p=>p.id===u.typeId&&p.is_active)?u.typeId:requested?s.find(p=>p.is_active)?.id??null:null),bubbleId:null})));
    }).catch(e=>{if(!controller.signal.aborted)setCatalogError(errorText(e,ar));}).finally(()=>{if(!controller.signal.aborted)setCatalogLoading(false);});
    return()=>controller.abort();
  },[api,ar,reference,catalogVersion,product,slug,exactRooms]);
  useEffect(()=>{
    setAvailability({});setAvailabilityKey("");setAvailabilityLoading(false);
    if(!exactRooms)setUnits(old=>old.map(u=>u.bubbleId===null?u:{...u,bubbleId:null}));
    if(reference||mode!=="bubble_stay"||!validStay)return;
    const controller=new AbortController();
    const [, , requested]=JSON.parse(selectionKey) as [string,string,Pick<UnitSelection,"key"|"typeId"|"guests">[]];
    setAvailabilityLoading(true);
    const timer=setTimeout(()=>{
      const requests=new Map<string,Promise<Availability>>();
      Promise.all(requested.map(async u=>{
        const type=stays.find(p=>p.id===u.typeId)!;
        const key=type.slug_en+":"+u.guests;
        if(!requests.has(key))requests.set(key,api.availability(type.slug_en,checkIn,checkOut,u.guests,controller.signal));
        return [u.key,await requests.get(key)!] as const;
      })).then(results=>{
        if(controller.signal.aborted)return;
        setAvailability(Object.fromEntries(results));setAvailabilityKey(selectionKey);
      }).catch(e=>{if(!controller.signal.aborted)setError(errorText(e,ar));}).finally(()=>{if(!controller.signal.aborted)setAvailabilityLoading(false);});
    },400);
    return()=>{clearTimeout(timer);controller.abort();};
  },[api,ar,reference,mode,stays,validStay,checkIn,checkOut,selectionKey,catalogVersion,exactRooms]);
  useEffect(()=>{
    if(!reference)return;
    const controller=new AbortController();
    let timer:ReturnType<typeof setTimeout>|undefined, attempts=0;
    const poll=async()=>{
      try{
        const b=await api.publicBooking(reference,controller.signal);
        if(controller.signal.aborted)return;
        if(!b||b.booking_reference!==reference)throw new OpalApiError(404,{},null,null);
        if(b.product_type==="event"){
          storeReference(reference);
          window.location.replace("/"+locale+"/booking/status?"+new URLSearchParams({reference}));
          return;
        }
        if(b.product_type!=="day_use"&&b.product_type!=="bubble_stay")throw new OpalApiError(404,{},null,null);
        setBooking(b);setPollError("");storeReference(reference);attempts++;
        if(shouldPoll(b.status)&&attempts<60)timer=setTimeout(poll,5000);
        else if(shouldPoll(b.status))setPollError(ar?"التحقق مستمر لدى الفندق. يمكنك تحديث الحالة.":"Verification is still pending. You can refresh the status.");
      }catch(e){
        if(controller.signal.aborted)return;
        setBooking(null);setPollError(errorText(e,ar));attempts++;
        if(attempts<60&&(!(e instanceof OpalApiError)||![401,403,404,422].includes(e.status))){
          const delay=e instanceof OpalApiError&&e.retryAfter?Math.max(5000,e.retryAfter*1000):10000;
          timer=setTimeout(poll,delay);
        }
      }
    };
    void poll();
    return()=>{controller.abort();if(timer)clearTimeout(timer);};
  },[api,ar,reference,pollVersion]);
  useEffect(()=>{
    if(transitionFocus.current){transitionFocus.current=false;headingRef.current?.focus({preventScroll:true});window.scrollTo({top:0,behavior:"instant"});}
  },[reference]);
  function openReference(value:string){
    const clean=value.trim();if(!referenceValid(clean))return;
    if(clean!==reference)transitionFocus.current=true;
    setReference(clean);setBooking(null);setPollError("");
    const url=new URL(window.location.href);url.searchParams.set("reference",clean);window.history.replaceState(null,"",url);
  }
  function reset(){
    transitionFocus.current=true;
    setReference("");setBooking(null);setPollError("");setError("");setLookup("");setUnknownCreate(false);
    try{sessionStorage.removeItem(sessionKey);}catch{}
    const url=new URL(window.location.href);url.searchParams.delete("reference");window.history.replaceState(null,"",url);
  }
  async function create(e:FormEvent){
    e.preventDefault();if(!openTypes[mode]||lock.current||unknownCreate||catalogLoading||catalogError)return;
    let input:BookingInput;
    if(exactRoom&&(mode!=="bubble_stay"||automatic||!exactUnit))return;
    if(exactRooms&&(mode!=="bubble_stay"||automatic||!exactCartValid(availability)))return;
    if(mode==="day_use"&&(!Number.isInteger(guests)||guests<1))return;
    const details={guest_name:guest.guest_name.trim(),guest_email:guest.guest_email.trim(),guest_phone:guest.guest_phone.trim()};
    if(!details.guest_name||!details.guest_email||!details.guest_phone)return;
    if(mode==="day_use"){
      if(!day||!bookingDayValid(visit))return;
      input={...details,product_type:"day_use",guests,visit_date:visit,day_use_product_id:day.id};
    }else{
      if(!validStay||!bookingStayValid(checkIn,checkOut)||!selectedAllocations)return;
      input={...details,product_type:"bubble_stay",guests:stayGuests,check_in:checkIn,check_out:checkOut,random_assignment:automatic,bubbles:selectedAllocations};
    }
    lock.current=true;setBusy(true);setError("");setFields({});
    try{
      if(exactRoom){
        // A read failure is not an uncertain booking write; no POST has happened yet.
        let fresh:Availability;
        try{fresh=await api.availability(stay!.slug_en,checkIn,checkOut,stayGuests);}catch(e){setError(errorText(e,ar));setAvailabilityKey("");setCatalogVersion(v=>v+1);return;}
        if(!exactRoomUnit(stay,fresh,exactRoom)){setError(t("This room is no longer available. Return to the layout to choose another.","الغرفة لم تعد متاحة. ارجع للمخطط لاختيار غرفة أخرى."));setAvailabilityKey("");setCatalogVersion(v=>v+1);return;}
      }else if(input.product_type==="bubble_stay"){
        // Recheck every distinct type/guest query immediately before creating.
        // A failed read must never be treated as an ambiguous booking write.
        try{
          const requests=new Map<string,Promise<Availability>>();
          const fresh=Object.fromEntries(await Promise.all(units.map(async u=>{
            const type=stays.find(p=>p.id===u.typeId)!;
            const key=type.slug_en+":"+u.guests;
            if(!requests.has(key))requests.set(key,api.availability(type.slug_en,checkIn,checkOut,u.guests));
            return [u.key,await requests.get(key)!] as const;
          })));
          const checked=exactRooms&&!exactCartValid(fresh)?null:allocations(units,fresh,automatic);
          if(!checked){
            setError(t("Room availability changed. Please review your selection.","تغير توافر الغرف. راجع اختياراتك."));
            setAvailability(fresh);setAvailabilityKey(selectionKey);return;
          }
          input={...input,bubbles:checked};
        }catch(e){
          setError(errorText(e,ar));setAvailabilityKey("");setCatalogVersion(v=>v+1);return;
        }
      }
      const created=await api.create(input);
      if(!referenceValid(created.booking_reference))throw new Error("Missing reference");
      openReference(created.booking_reference);storeReference(created.booking_reference);setBooking(created);setGuest({guest_name:"",guest_email:"",guest_phone:""});
    }catch(e){
      setError(errorText(e,ar));if(e instanceof OpalApiError)setFields(e.fields);
      if(!(e instanceof OpalApiError)||e.status===0||e.status>=500)setUnknownCreate(true);
      if(e instanceof OpalApiError&&e.status===409){setAvailability({});setAvailabilityKey("");setCatalogVersion(v=>v+1);}
    }finally{lock.current=false;setBusy(false);}
  }
  async function pay(){
    if(lock.current||!booking||booking.status!=="pending_payment"||!reference||expired)return;
    lock.current=true;setBusy(true);setError("");
    try{
      const data=await api.pay(reference,gateway);
      storeReference(reference);
      window.location.assign(paymentDestination(data.payment_url,data.gateway??gateway,origin));
    }catch(e){setError(errorText(e,ar));setPollVersion(v=>v+1);}
    finally{lock.current=false;setBusy(false);}
  }
  const expires=booking?.payment_expires_at?Date.parse(booking.payment_expires_at):NaN;
  const remaining=Number.isFinite(expires)&&now?Math.max(0,Math.ceil((expires-now)/1000)):null;
  const expired=remaining===0;
  const status=booking?bookingStatusCopy[booking.status]:undefined;
  const countdown=remaining===null?null:Math.floor(remaining/60)+":"+String(remaining%60).padStart(2,"0");
  const fieldLabels:Record<string,string>={guest_name:t("Full name","الاسم الكامل"),guest_email:t("Email","البريد الإلكتروني"),guest_phone:t("Phone","رقم الهاتف")};
  const langQuery=new URLSearchParams(); if(reference)langQuery.set("reference",reference);
  else {langQuery.set("product",mode);const selectedSlug=mode==="day_use"?day?.slug:stay?.slug_en;if(selectedSlug)langQuery.set("slug",selectedSlug);if(exactRooms)langQuery.set("rooms",encodeExactRoomCart(exactRooms.map(r=>({...r,guests:units.find(u=>u.key===r.number)?.guests??r.guests}))));if(exactRoom){langQuery.set("slug",slug);langQuery.set("roomNumber",String(exactRoom.number));langQuery.set("unitId",String(exactRoom.id));}langQuery.set("checkin",mode==="day_use"?visit:checkIn);langQuery.set("checkout",checkOut);langQuery.set("adults",String(mode==="day_use"?guests:units[0]?.guests??1));}
  const aggregate=mode==="bubble_stay"&&availabilityCurrent?roomCartTotal(units.map(u=>availability[u.key])):null;
  const selectedSlug=mode==="day_use"?day?.slug:stay?.slug_en;
  const productMedia=exactRooms?undefined:exactRoom?media.roomMedia[roomMediaKey(kindForNumber(exactRoom.number))]:selectedSlug?resolvePoolsideMedia(media.roomMedia,mode,selectedSlug):undefined;
  const cover=productMedia?[productMedia.cover,...productMedia.gallery].find(i=>media.isReal(i)):undefined;
  const mock=booking?bookingGateway(booking)==="mock":gateway==="mock";
  const confirmed=Boolean(booking&&isConfirmed(booking.status));
  const step=reference?(confirmed?3:2):1;
  const dayTotal=mode==="day_use"&&day?dayUseEstimate(day.price_per_guest,day.currency,guests):null;
  const estimate=mode==="day_use"?dayTotal:aggregate;
  const estimateText=estimate?money(estimate.amount,estimate.currency,ar):null;
  const experienceTitle=exactRooms?t("Your selected rooms","غرفك المختارة"):mode==="day_use"?(ar?day?.name_ar:day?.name_en):(ar?stay?.name_ar:stay?.name_en);
  const readyToCreate=!(busy||unknownCreate||!openTypes[mode]||!today||(mode==="day_use"?(!Number.isInteger(guests)||guests<1||!day||!bookingDayValid(visit,today)):(!validStay||!availabilityCurrent)));
  return <>
    <header className="opal-book-header opal-reservation-header"><div className="opal-book-header-inner">
      <Link href={`/${locale}`} className="opal-book-brand">{media.logoSrc?<img src={media.logoSrc} alt="" width={43} height={43}/>:<span className="opal-book-mark">O</span>}<strong>OPAL POOLSIDE</strong><small>LUXOR · EGYPT</small></Link>
      <nav className="opal-book-header-links"><Link href={`/${locale}`} className="opal-header-home">{t("Home","الرئيسية")}</Link><Link className="opal-book-lang" href={`/${ar?"en":"ar"}/booking?${langQuery}`}>{ar?"English":"العربية"}</Link></nav>
    </div></header>
    <main className="opal-book-page opal-reservation" id="booking-main" dir={ar?"rtl":"ltr"}>
      <div className="opal-reservation-inner">
      {mock&&<p role="status" className="opal-res-test"><span aria-hidden="true">◈</span>{t("TEST MODE — no real payment or hotel admission.","وضع اختبار — لا يتم تحصيل أموال أو اعتماد دخول للفندق.")}</p>}
      <ol className="opal-pool-step opal-res-step" aria-label={t("Booking progress","مراحل الحجز")}>{[t("Your experience","تجربتك"),t("Review & pay","المراجعة والدفع"),t("Confirmation","التأكيد")].map((label,i)=><li key={label} data-complete={step>i+1} aria-current={step===i+1?"step":undefined}><span aria-hidden="true">{step>i+1?"✓":"0"+(i+1)}</span><b>{label}</b></li>)}</ol>
      <div className="opal-res-heading"><div><span className="opal-book-eyebrow">{t("THE OPAL RESERVATION","تجربة الحجز في أوبال")} / 0{step}</span><h1 ref={headingRef} tabIndex={-1}>{confirmed?t("Your reservation","حجزك"):reference?t("One step closer.","خطوة واحدة تفصلك"):t("Make it yours.","صمّم تجربتك")}</h1><p>{confirmed?t("Your reservation details, all in one place.","كل تفاصيل حجزك في مكان واحد."):reference?t("Review the verified amount and reservation status.","راجع المبلغ المؤكد وحالة الحجز."):t("Choose your dates, rooms and guests. We’ll take care of the rest.","اختر المواعيد والغرف والضيوف، واترك الباقي لنا.")}</p></div>{!reference&&<button className="opal-res-text-button" type="button" aria-expanded={recoveryOpen} aria-controls="opal-res-recover" onClick={()=>setRecoveryOpen(v=>!v)}>{t("Already booked?","لديك حجز سابق؟")} <span aria-hidden="true">↗</span></button>}</div>
      {reference?<div className="opal-book-workspace opal-res-result" data-booking-stage={confirmed?"confirmation":"checkout"}>
        <div className="opal-res-reference"><span>{t("Booking reference","مرجع الحجز")}</span><strong dir="ltr">{reference}</strong></div>
        {booking?<><div className="opal-pool-status" data-tone={status?.tone??"waiting"} role="status"><span className="opal-pool-status-mark" aria-hidden="true">{status?.tone==="success"?"✓":status?.tone==="error"?"!":status?.tone==="closed"?"—":"◷"}</span><div><span className="opal-book-eyebrow">{t("BOOKING STATUS","حالة الحجز")}</span><h2>{mock&&booking.status==="confirmed"?t("Test reservation confirmed","تم تأكيد الحجز التجريبي"):status?.title[ar?1:0]??t("Status unavailable","الحالة غير متاحة")}</h2><p>{mock&&confirmed?t("The hotel system confirmed this test reservation. It is not valid for admission.","أكد نظام الفندق هذا الحجز التجريبي، وهو غير صالح للدخول."):booking.provenance_unverified&&confirmed?t("Contact the hotel to verify admission details.","تواصل مع الفندق للتحقق من بيانات الدخول."):status?.message[ar?1:0]??t("Refresh to verify the booking state.","حدّث الحالة للتحقق من الحجز.")}</p></div></div>
          <div className="opal-res-checkout-grid">
          <section className="opal-res-review"><span className="opal-book-eyebrow">{t("RESERVATION DETAILS","تفاصيل الحجز")}</span><h2>{booking.product_type==="day_use"?t("Day experience","استخدام يومي"):t("Overnight stay","إقامة ليلية")}</h2>
          <dl className="opal-res-facts"><div><dt>{t("Guests","الضيوف")}</dt><dd dir="ltr">{booking.guests}</dd></div>{booking.booking_code&&!mock&&!booking.provenance_unverified&&<div><dt>{t("Booking code","كود الحجز")}</dt><dd dir="ltr">{booking.booking_code}</dd></div>}</dl>
          <p className="opal-res-muted">{t("Your reservation status and amount are verified by the hotel system.","يتم التحقق من حالة الحجز والمبلغ بواسطة نظام الفندق.")}</p></section>
          <section className="opal-res-payment" aria-label={t("Payment summary","ملخص الدفع")}><span className="opal-book-eyebrow">{t("FINAL TOTAL","الإجمالي النهائي")}</span><strong className="opal-res-amount" dir="ltr">{money(booking.total,booking.currency,ar)}</strong>
          {booking.status==="pending_payment"&&<><div className="opal-pool-payment-clock"><div><strong>{expired?t("Payment window ended","انتهت مهلة الدفع"):t("Time remaining to pay","الوقت المتبقي للدفع")}</strong><p>{expired?t("Refresh to verify the final state before making a new booking.","حدّث الحالة للتحقق قبل حجز جديد."):t("Complete payment before the reservation expires.","أكمل الدفع قبل انتهاء مهلة الحجز.")}</p></div>{countdown!==null&&<strong className="opal-pool-countdown" dir="ltr">{countdown}</strong>}</div>
            <button className="opal-book-primary opal-res-cta" type="button" disabled={busy||expired||!!pollError||!!booking.provenance_unverified} onClick={()=>void pay()}>{busy?t("Opening payment…","جارٍ فتح الدفع…"):mock?t("Complete test payment","إكمال الدفع التجريبي"):t("Continue to payment","المتابعة للدفع")} <span aria-hidden="true">↗</span></button>
            {booking.provenance_unverified&&<p role="status">{t("Contact the hotel to verify the payment method.","تواصل مع الفندق للتحقق من طريقة الدفع.")}</p>}
            <p className="opal-res-muted">{mock?t("Simulation only. No real money is collected.","محاكاة فقط، دون تحصيل أموال حقيقية."):t("The final amount is set by the hotel.","المبلغ النهائي يحدده الفندق.")}</p></>}</section></div>
          {isConfirmed(booking.status)&&<PoolsidePass booking={booking} origin={origin} locale={locale}/>}
        </>:<div className="opal-pool-status" data-tone="waiting" role="status"><span className="opal-pool-status-mark" aria-hidden="true">◷</span><div><h2>{t("Checking booking status…","جارٍ التحقق من حالة الحجز…")}</h2><p>{t("Only the hotel system can confirm payment.","تأكيد الدفع يتم من نظام الفندق فقط.")}</p></div></div>}
        {pollError&&<p className="opal-book-error" role="alert">{pollError}</p>}{error&&<p className="opal-book-error" role="alert">{error}</p>}
        <div className="opal-book-actions opal-res-result-actions"><Link className="opal-book-back" href={`/${locale}`}>{t("Back to Opal Poolside","العودة إلى أوبال بول سايد")}</Link><button className="opal-book-back" type="button" disabled={busy} onClick={()=>setPollVersion(v=>v+1)}>{t("Refresh status","تحديث الحالة")}</button>{((booking&&!shouldPoll(booking.status))||(!booking&&!!pollError))&&<button className="opal-book-back" type="button" onClick={reset}>{t("New booking","حجز جديد")}</button>}</div>
      </div>:<>
      <form id="opal-res-recover" hidden={!recoveryOpen} className="opal-book-details opal-pool-recovery" onSubmit={e=>{e.preventDefault();openReference(lookup);}}><label>{t("Already have a booking? Enter reference","عندك حجز؟ أدخل المرجع")}<input dir="ltr" value={lookup} onChange={e=>setLookup(e.target.value)} maxLength={256}/></label><button className="opal-book-back" type="submit" disabled={!referenceValid(lookup.trim())}>{t("Find booking","عرض الحجز")}</button></form>
      {catalogLoading?<p role="status">{t("Loading experiences…","جارٍ تحميل التجارب…")}</p>:catalogError?<div role="alert"><p>{catalogError}</p><button className="opal-book-back" onClick={()=>setCatalogVersion(v=>v+1)}>{t("Retry","حاول مرة أخرى")}</button></div>:
      <div className="opal-book-layout opal-res-layout"><form className="opal-book-workspace opal-book-details opal-res-form" onSubmit={create}>
        <fieldset disabled={busy||unknownCreate||!openTypes[mode]} className="opal-res-fields">
        <section className="opal-res-section"><div className="opal-res-section-head"><span aria-hidden="true">01</span><div><h2>{t("Your experience","تجربتك")}</h2><p>{t("Set the dates and choose your stay.","حدد المواعيد واختر إقامتك.")}</p></div></div>
        {exactRooms?<div className="opal-pool-unit"><strong>{t("Selected rooms","الغرف المختارة")} · {exactRooms.length}</strong><p>{t("All selected rooms will be verified again before reservation.","سيتم التحقق مجددًا من جميع الغرف المختارة قبل الحجز.")}</p><Link className="opal-book-back" href={returnToMap}>{t("Return to room layout","العودة للمخطط")}</Link></div>:exactRoom?<div className="opal-pool-unit" data-exact-room={exactRoom.number}><strong>{t("Selected room","الغرفة المختارة")} {exactRoom.number}</strong><p>{t("Your specific room is checked again before reservation.","يتم التحقق من الغرفة المحددة مجددًا قبل الحجز.")}</p><Link className="opal-book-back" href={returnToMap}>{t("Choose another room","اختر غرفة أخرى")}</Link></div>:<div className="opal-book-actions"><button className="opal-book-back" aria-pressed={mode==="day_use"} disabled={!openTypes.day_use} type="button" onClick={()=>{setMode("day_use");setError("");setFields({});}}>{t("Day Use","استخدام يومي")}</button><button className="opal-book-back" aria-pressed={mode==="bubble_stay"} disabled={!openTypes.bubble_stay} type="button" onClick={()=>{setMode("bubble_stay");setError("");setFields({});}}>{t("Overnight Stay","إقامة ليلية")}</button></div>}
        {selectionNotice&&<p role="alert" className="opal-book-error">{selectionNotice}</p>}
        <div className="opal-book-field-grid">
          {mode==="day_use"?<><label>{t("Experience","التجربة")}<select aria-label={t("Experience","التجربة")} value={dayId??""} onChange={e=>{setDayId(e.target.value?Number(e.target.value):null);setSelectionNotice("");}}><option value="">{t("Choose experience","اختر التجربة")}</option>{days.map(p=><option value={p.id} key={p.id}>{ar?p.name_ar:p.name_en}</option>)}</select></label><label>{t("Visit date","تاريخ الزيارة")}<input type="date" min={today} max={bookingMax(today)} required value={visit} onChange={e=>setVisit(e.target.value)}/></label></>:
          null}
          {mode==="day_use"&&<div className="opal-res-guest-tools"><GuestStepper label={t("Guests","عدد الضيوف")} ar={ar} value={guests} onChange={setGuests}/><ReservationGuestSheet ar={ar} disabled={busy||unknownCreate||!openTypes[mode]} rows={[{key:0,label:t("Guests","عدد الضيوف"),guests}]} onApply={values=>setGuests(values[0])}/></div>} 
        </div>
        {mode==="bubble_stay"&&<>
          <DateRangePicker variant="page" locale={locale} checkin={checkIn} checkout={checkOut} min={today} labels={{checkin:t("Check-in","الوصول"),checkout:t("Check-out","المغادرة")}} onChange={r=>{setCheckIn(r.checkin);setCheckOut(r.checkout);}}/>
          <div className="opal-pool-units">
            <div className="opal-res-rooms-head"><h3>{t("Your rooms","غرفك")}</h3>{!fixedSelection&&<Link className="opal-res-text-button" href={roomMapDraftPath(locale,[],checkIn,checkOut,stayGuests)}>{t("Choose on hotel map","اختر من مخطط الفندق")} <span aria-hidden="true">↗</span></Link>}</div>
            {!fixedSelection&&<label className="opal-pool-assignment"><input type="checkbox" checked={automatic} onChange={e=>{setAutomatic(e.target.checked);setUnits(old=>old.map(u=>({...u,bubbleId:null})));}}/>{t("Automatically assign all units","اختيار كل الوحدات تلقائيًا")}</label>}
            {units.map((u,i)=>{
              const type=stays.find(p=>p.id===u.typeId);
              const result=availabilityKey===selectionKey?availability[u.key]:undefined;
              return <section className="opal-pool-unit" data-cart-room={exactRooms?u.key:undefined} key={u.key} aria-label={t("Unit ","الوحدة ")+(i+1)}>
                <div className="opal-pool-unit-head"><strong>{exactRooms?t("Room","غرفة")+" "+String(u.key).padStart(2,"0"):t("Room","غرفة")+" "+(i+1)}</strong>{!fixedSelection&&units.length>1&&<button type="button" className="opal-book-back" onClick={()=>setUnits(old=>old.filter(x=>x.key!==u.key))}>{t("Remove","حذف")}</button>}</div>
                <div className="opal-book-field-grid">
                  <label>{t("Accommodation","نوع الإقامة")}<select aria-label={t("Accommodation","نوع الإقامة")} disabled={fixedSelection} value={u.typeId??""} onChange={e=>editUnit(u.key,{typeId:e.target.value?Number(e.target.value):null})}><option value="">{t("Choose accommodation","اختر نوع الإقامة")}</option>{stays.map(p=><option key={p.id} value={p.id}>{ar?p.name_ar:p.name_en}</option>)}</select></label>
                  <GuestStepper label={t("Guests in this room","ضيوف الغرفة")} ar={ar} value={u.guests} max={fixedSelection?Math.min(8,type?.max_guests??8):type?.max_guests} onChange={guests=>editUnit(u.key,{guests})}/>
                </div>
                {result&&<p role="status">{result.availability?t("Available rooms: ","الغرف المتاحة: ")+result.available_bubbles:t("No availability for this selection.","لا يوجد توافر لهذا الاختيار.")}</p>}
                {!fixedSelection&&!automatic&&result?.availability&&<label>{t("Choose physical unit","اختر الوحدة الفعلية")}<select aria-label={t("Choose physical unit","اختر الوحدة الفعلية")} value={u.bubbleId??""} onChange={e=>editUnit(u.key,{bubbleId:e.target.value?Number(e.target.value):null})}><option value="">{t("Assign automatically","تعيين تلقائي")}</option>{result.bubbles.filter(b=>b.accommodation_type_id===u.typeId).map(b=><option key={b.id} value={b.id} disabled={units.some(x=>x.key!==u.key&&x.bubbleId===b.id)}>{b.code}</option>)}</select></label>}
              </section>;
            })}
            {!fixedSelection&&<button type="button" className="opal-book-back" disabled={units.length>=MAX_ONLINE_UNITS} onClick={()=>{const key=nextUnitKey.current++;setUnits(old=>[...old,{key,typeId:old[0]?.typeId??null,guests:1,bubbleId:null}]);}}>{t("+ Add another room","+ إضافة غرفة أخرى")}</button>}
            <div className="opal-res-guest-tools"><ReservationGuestSheet ar={ar} disabled={busy||unknownCreate||!openTypes[mode]} rows={units.map((u,i)=>{const type=stays.find(p=>p.id===u.typeId);return {key:u.key,label:t("Room","غرفة")+" "+(exactRooms?u.key:i+1),detail:type?(ar?type.name_ar:type.name_en):undefined,guests:u.guests,max:fixedSelection?Math.min(8,type?.max_guests??8):type?.max_guests};})} onApply={values=>{setUnits(old=>old.map(u=>values[u.key]===u.guests?u:{...u,guests:values[u.key],...(!exactRooms?{bubbleId:null}:{})}));setSelectionNotice("");setError("");setFields({});}}/></div>
            <p className="opal-book-helper">{t("Total guests","إجمالي الضيوف")}: <b dir="ltr">{stayGuests}</b>{!fixedSelection&&<> · {t("Online limit: 6 units","الحد الإلكتروني: ٦ وحدات")}</>}</p>
            {availabilityLoading?<p role="status">{t("Checking availability…","جارٍ التحقق من التوافر…")}</p>:validStay&&availabilityKey===selectionKey&&!availabilityCurrent?<p role="status">{exactRooms?t("One or more selected rooms are not available. Change dates or return to the layout.","غرفة أو أكثر من الغرف المختارة غير متاحة. عدّل التواريخ أو ارجع للمخطط."):fixedSelection?t("The selected room is not available for these dates and guests. Change dates or return to the layout.","الغرفة المختارة غير متاحة لهذه التواريخ والضيوف. عدّل التواريخ أو ارجع للمخطط."):t("Not enough distinct units, or a manual assignment is missing. Adjust your selection.","الوحدات المختلفة المتاحة غير كافية أو لم يتم اختيار وحدة يدويًا. عدّل الاختيار.")}</p>:!validStay?<p role="status">{t("Select valid dates and guest counts for each unit.","اختر تواريخ وعدد ضيوف مناسبًا لكل وحدة.")}</p>:null}
          </div>
        </>}
        </section><section className="opal-res-section"><div className="opal-res-section-head"><span aria-hidden="true">02</span><div><h2>{t("Guest details","بيانات الضيف")}</h2><p>{t("Who should we contact about this reservation?","مع من نتواصل بخصوص هذا الحجز؟")}</p></div></div><div className="opal-book-field-grid">{(Object.keys(guest) as (keyof Guest)[]).map(key=><label key={key}>{fieldLabels[key]}<input required name={key} type={key==="guest_email"?"email":key==="guest_phone"?"tel":"text"} autoComplete={key==="guest_name"?"name":key==="guest_email"?"email":"tel"} value={guest[key]} onChange={e=>{setGuest(v=>({...v,[key]:e.target.value}));setFields(v=>({...v,[key]:[]}));}} aria-invalid={!!fields[key]?.length}/>{fields[key]?.map((message,i)=><span key={i} className="opal-book-error">{message}</span>)}</label>)}</div></section>
        </fieldset>
        {Object.entries(fields).filter(([key])=>!(key in guest)).map(([key,errors])=><p className="opal-book-error" key={key}>{key}: {errors.join(" · ")}</p>)}
        {error&&<p role="alert" className="opal-book-error">{error}</p>}
        {unknownCreate&&<p role="alert">{t("The booking result is uncertain. Do not submit again; contact the hotel to verify.","نتيجة إنشاء الحجز غير مؤكدة. لا تكرر الطلب؛ تواصل مع الفندق للتحقق.")}</p>}
        <div className="opal-res-submit">{<div className="opal-res-mobile-price"><span>{t("Estimated total","الإجمالي التقديري")}</span><strong dir="ltr">{estimateText??"—"}</strong></div>}<button className="opal-book-primary opal-res-cta" type="submit" disabled={!readyToCreate}>{busy?t("Creating booking…","جارٍ إنشاء الحجز…"):t("Create booking & review total","إنشاء الحجز ومراجعة الإجمالي")} <span aria-hidden="true">↗</span></button></div>
      </form><aside className="opal-book-summary opal-res-summary"><div className="opal-book-summary-top"><span className="opal-book-eyebrow">{t("YOUR RESERVATION","ملخص حجزك")}</span></div>
        {cover!==undefined&&<div className="opal-book-summary-image"><img className="opal-book-photo" src={media.images[cover].src} alt={ar?media.images[cover].altAr:media.images[cover].alt} width={640} height={400} onError={e=>{e.currentTarget.hidden=true;}}/></div>}
        <h2>{experienceTitle??t("Your experience","تجربتك")}</h2>
        <div className="opal-res-summary-meta">{mode==="day_use"?<span>{formatShort(visit,locale)}</span>:<><span>{formatShort(checkIn,locale)} — {formatShort(checkOut,locale)}</span><span>{nightsLabel(nightsCount(checkIn,checkOut),locale)} · {units.length} {t("room(s)","غرفة")}</span></>}<span>{mode==="day_use"?guests:stayGuests} {t("guest(s)","ضيف")}</span></div>
        
        <div className="opal-book-summary-rows">{mode==="day_use"&&day?<div><span>{t("Per guest","للفرد")}</span><strong dir="ltr">{money(day.price_per_guest,day.currency,ar)}</strong></div>:stay&&!exactRooms&&units.length===1?<div><span>{t("Per night","لليلة")}</span><strong dir="ltr">{money(stay.price_per_night,stay.currency,ar)}</strong></div>:null}
        {mode==="bubble_stay"&&availabilityKey===selectionKey&&units.map((u,i)=>availability[u.key]?.availability&&<div key={u.key}><span>{t("Room estimate","تقدير الغرفة")} {i+1}</span><strong dir="ltr">{money(availability[u.key].total_estimate,availability[u.key].currency,ar)}</strong></div>)}</div>
        {<div className="opal-res-estimate" data-day-estimate={dayTotal?true:undefined} data-cart-total={aggregate?true:undefined}><span>{t("Estimated total","الإجمالي التقديري")}</span><strong dir="ltr">{estimateText??t("Awaiting estimate","في انتظار التقدير")}</strong></div>}
        <p className="opal-book-helper">{t("The final price is calculated by the booking system before payment.","يحدد نظام الحجز السعر النهائي قبل الدفع.")}</p>
      </aside></div>}
      </>}
      </div>
    </main>
  </>;
}
