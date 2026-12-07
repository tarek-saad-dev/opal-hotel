"use client";

import Link from "next/link";
import { KineticType, KineticPhotoType } from "@/components/KineticTypography";
import { CatalogPhoto } from "@/components/CatalogPhoto";
import { loadRoomCatalog } from "@/lib/room-catalog-cache";
import { useEffect,useState } from "react";
import { resolvePoolsideMedia } from "@/lib/room-concepts";
import { useCmsSite,useHotelMedia,useVisibleSections } from "@/components/CmsProvider";
import { makeOpalApi,type DayUse,type Accommodation } from "@/lib/opal-api";
import type { Locale } from "@/lib/hotel-content";
import { bookingPath,productPath,physicalRoomCount } from "@/lib/poolside-products";
import { roomKinds,roomKindNames,roomMediaKey,roomMapPath,matchRoomTypes } from "@/lib/room-layout";
import styles from "./poolside-catalog.module.css";

type Props={locale:Locale;origin:string;bookingEnabled:boolean;channels?:{day_use:boolean;bubble_stay:boolean};onOpenPhoto:(index:number)=>void};
export function PoolsideCatalog({locale,origin,bookingEnabled,channels,onOpenPhoto}:Props){
  const ar=locale==="ar",t=(en:string,arabic:string)=>ar?arabic:en;
  const media=useHotelMedia();
  const heading=useCmsSite().locales[locale].headings.rooms;
  const visible=useVisibleSections();
  const exploreTarget=visible.includes("gallery")?"gallery":visible.includes("overview")?"overview":visible.includes("facilities")?"facilities":visible.includes("location")?"location":"top";
  const exploreLabel=exploreTarget==="gallery"?t("Explore the gallery","استكشف معرض الصور"):t("Discover the hotel","اكتشف الفندق");
  const [days,setDays]=useState<DayUse[]>([]);
  const [stays,setStays]=useState<Accommodation[]>([]);
  const [state,setState]=useState<"loading"|"ready"|"error">("loading");
  const [retry,setRetry]=useState(0);
  const [dayState,setDayState]=useState<"loading"|"ready"|"error">("loading");
  useEffect(()=>{
    if(!origin){setState("error");setDayState("error");return;}
    const controller=new AbortController();
    setState("loading");setDayState("loading");
    const api=makeOpalApi(origin,locale);
    loadRoomCatalog(origin,locale,retry>0).then(s=>{
      if(!controller.signal.aborted){setStays(s.filter(p=>p.is_active));setState("ready");}
    }).catch(()=>{if(!controller.signal.aborted)setState("error");});
    api.dayUse(controller.signal).then(d=>{
      if(controller.signal.aborted)return;
      if(!Array.isArray(d))throw new Error("Invalid day use catalog");
      setDays(d.filter(p=>p.is_active));setDayState("ready");
    }).catch(()=>{if(!controller.signal.aborted)setDayState("error");});
    return()=>controller.abort();
  },[locale,origin,retry]);
  const totalRooms=physicalRoomCount(stays);
  const matched=matchRoomTypes(stays);
  const mappedKinds=roomKinds.filter(kind=>Boolean(matched[kind]));
  const mappedIds=new Set(mappedKinds.map(kind=>matched[kind]!.id));
  const otherStays=stays.filter(p=>!mappedIds.has(p.id));
  const allEmpty=state==="ready"&&dayState==="ready"&&!days.length&&!stays.length;
  const renderRooms=()=> <div className={styles.group}>
    <div className={styles.groupHeading}><div><span className={styles.kicker}>{t("01 / STAY","٠١ / الإقامة")}</span><h3>{t("Rooms · Overnight Stay","الغرف · إقامة ليلية")}</h3></div><span className={styles.groupCount}>{mappedKinds.length} {t("room types","أنواع غرف")}</span></div>
    <div className={styles.roomGrid}>{mappedKinds.map(kind=>{
      const p=matched[kind]!,mapping=media.roomMedia[roomMediaKey(kind)];
      const exact=resolvePoolsideMedia(media.roomMedia,"bubble_stay",p.slug_en);
      const cover=[...(mapping?[mapping.cover,...mapping.gallery]:[]),...(exact?[exact.cover,...exact.gallery]:[])].find(i=>media.isReal(i));
      const title=roomKindNames[kind][locale];
      return <Link key={kind} className={styles.roomCardLink} data-opal-motion-card data-opal-motion-stable href={roomMapPath(locale)} prefetch={false} data-no-route-transition="true" aria-label={title} data-room-kind={kind}>
        {cover!==undefined&&media.isReal(cover)?<div className={styles.photo}><CatalogPhoto key={media.images[cover].src} src={media.images[cover].src} alt={ar?media.images[cover].altAr:media.images[cover].alt}/><KineticPhotoType locale={locale} small/></div>:<div className={styles.placeholder} aria-hidden="true">OPAL <span>POOLSIDE</span></div>}
        <div className={styles.body}><span className={styles.kicker}>{t("OVERNIGHT STAY","إقامة ليلية")}</span><h4>{title}</h4>
        {p&&(ar?p.description_ar:p.description_en)&&<p className={styles.description}>{ar?p.description_ar:p.description_en}</p>}
        {p&&<p className={styles.capacity}>{t("Up to","حتى")} <b dir="ltr">{p.max_guests}</b> {t("guests per room","ضيوف لكل غرفة")}</p>}
        <div className={styles.bottom}>{p?<div><strong dir="ltr">{p.currency} {p.price_per_night}</strong><small>{t("per night","لليلة")}</small></div>:<small>{t("Rate not confirmed","السعر غير مؤكد")}</small>}<span className={styles.details}>{t("Explore room layout","استكشف مخطط الغرف")} ↗</span>{!(channels?.bubble_stay??bookingEnabled)&&<small>{t("Booking coming soon","الحجز قريبًا")}</small>}</div></div>
      </Link>;
    })}</div>
  </div>;
  const renderGroup=(kind:"day_use"|"bubble_stay",products:(DayUse|Accommodation)[])=>{
    const day=kind==="day_use";
    return <div className={styles.group} data-kinetic-catalog={day?"day":undefined}>
      {day&&<KineticType kind="day" locale={locale}/>}
      <div className={styles.groupHeading}><div><span className={styles.kicker}>{day?t("02 / DAY","٠٢ / اليوم"):t("01 / STAY","٠١ / الإقامة")}</span><h3>{day?t("Day Use","الاستخدام اليومي"):t("Rooms · Overnight Stay","الغرف · إقامة ليلية")}</h3></div>{products.length>0&&<span className={styles.groupCount}>{products.length} {day?t("experiences","تجارب"):t("room types","أنواع غرف")}</span>}</div>
      {!products.length?<div className={styles.groupEmpty}><p>{day?t("Day use details are not available yet.","تفاصيل الاستخدام اليومي غير متاحة بعد."):t("Room details are not available yet.","تفاصيل الغرف غير متاحة بعد.")}</p></div>:<div className={styles.grid}>
        {products.map(p=>{
          const slug="slug" in p?p.slug:p.slug_en;
          const mapping=resolvePoolsideMedia(media.roomMedia,kind,slug);
          const gallery=mapping?Array.from(new Set([mapping.cover,...mapping.gallery])).filter(i=>media.isReal(i)):[];
          const cover=gallery[0];
          const movie=mapping?.video;
          const title=ar?p.name_ar:p.name_en;
          const price="price_per_guest" in p?p.price_per_guest:p.price_per_night;
          const href=bookingPath(locale,kind,slug);
          return <article className={styles.card} data-opal-motion-card key={slug}>
            {cover!==undefined?<button type="button" className={styles.photo} onClick={()=>onOpenPhoto(cover)} aria-label={t("View photo: ","عرض صورة: ")+title}>
              <CatalogPhoto key={media.images[cover].src} src={media.images[cover].src} alt={ar?media.images[cover].altAr:media.images[cover].alt}/>
            </button>:<div className={styles.placeholder} aria-hidden="true">OPAL <span>POOLSIDE</span></div>}
            <div className={styles.body}>
              <span className={styles.kicker}>{day?t("DAY EXPERIENCE","تجربة يومية"):t("OVERNIGHT STAY","إقامة ليلية")}</span>
              <h4><Link href={productPath(locale,kind,slug)}>{title}</Link></h4>
              {(ar?p.description_ar:p.description_en)&&<p className={styles.description}>{ar?p.description_ar:p.description_en}</p>}
              {"max_guests" in p&&<p className={styles.capacity}><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><circle cx="12" cy="7" r="3"/><path d="M5 21v-3a7 7 0 0 1 14 0v3"/></svg>{t("Up to","حتى")} <b dir="ltr">{p.max_guests}</b> {t("guests per room","ضيوف لكل غرفة")}</p>}
              {gallery.length>1&&<div className={styles.thumbs}>{gallery.slice(1,5).map(i=><button type="button" key={i} onClick={()=>onOpenPhoto(i)} aria-label={t("View photo","عرض الصورة")}><CatalogPhoto src={media.images[i].src} alt={ar?media.images[i].altAr:media.images[i].alt} thumbnail/></button>)}</div>}
              {movie&&<video className={styles.video} src={movie.src} controls playsInline preload="none" aria-label={t("Experience video: ","فيديو التجربة: ")+title}/>}
              <div className={styles.bottom}><div><strong dir="ltr">{p.currency} {price}</strong><small>{day?t("per guest","للفرد"):t("per night","لليلة")}</small></div>
              <Link href={productPath(locale,kind,slug)} className={styles.details}>{t("View details","عرض التفاصيل")} <span aria-hidden="true">↗</span></Link>
              {(channels?.[kind]??bookingEnabled)?<Link href={href} className={styles.cta}>{t("Book now","احجز الآن")} <span aria-hidden="true">↗</span></Link>:<span className={styles.notice}>{t("Coming soon","قريبًا")}</span>}</div>
            </div>
          </article>;
        })}
      </div>}
    </div>;
  };
  return <div className={styles.wrap} data-catalog-state={allEmpty?"empty":state}>
    <div className={styles.heading}>
      <div><span className={styles.kicker}>OPAL POOLSIDE · {heading.kicker}</span>
        <h2>{heading.title} <em>{heading.accent}</em></h2>
        <p className={styles.intro}>{heading.description}</p></div>
      {state==="ready"&&totalRooms!==null&&<div className={styles.inventory}><strong dir="ltr">{totalRooms}</strong><span>{t("rooms in the current catalog","غرفة ضمن الكتالوج الحالي")}</span></div>}
    </div>
    {!bookingEnabled&&!allEmpty&&<div className={styles.notice}><span className={styles.statusDot} aria-hidden="true"/><span>{t("Online booking is not open yet.","الحجز الإلكتروني غير متاح حاليًا.")}</span></div>}
    {state==="loading"?<div className={styles.loading} role="status"><span>{t("Loading experiences…","جارٍ تحميل التجارب…")}</span><div className={styles.grid} aria-hidden="true">{[0,1].map(i=><div className={styles.skeleton} key={i}><i/><i/><i/></div>)}</div></div>
    :state==="error"?<div className={styles.statePanel} role="alert"><span className={styles.kicker}>{t("CATALOG UPDATE","تحديث الكتالوج")}</span><h3>{t("We couldn't load the catalog.","تعذّر تحميل الكتالوج.")}</h3><p>{t("Please try again. You can still explore the hotel.","حاول مرة أخرى، أو استكمل استكشاف الفندق.")}</p><div className={styles.actions}><button type="button" className={styles.cta} onClick={()=>setRetry(v=>v+1)}>{t("Retry","إعادة المحاولة")}</button><a className={styles.details} href={"#"+exploreTarget}>{exploreLabel} ↗</a></div></div>
    :allEmpty?<div className={styles.emptyPanel}>
      <div className={styles.emptyArt} aria-hidden="true"><div className={styles.sun}/><div className={styles.arch}/><div className={styles.archInner}/><span>OPAL<br/>POOLSIDE</span><small>LUXOR · EGYPT</small></div>
      <div className={styles.emptyCopy} role="status"><span className={styles.kicker}>{t("ROOMS & DAY USE","الغرف والاستخدام اليومي")}</span><h3>{t("Discover your next escape.","اكتشف وجهتك القادمة.")}</h3><p>{t("Our room and day use details are not available online yet. Discover Opal Poolside while the catalog is being prepared.","تفاصيل الغرف والاستخدام اليومي غير متاحة على الموقع بعد. استكشف أوبال بول سايد لحين تجهيز الكتالوج.")}</p>
      {!bookingEnabled&&<span className={styles.emptyStatus}><i className={styles.statusDot}/>{t("Online booking is not open yet.","الحجز الإلكتروني غير متاح حاليًا.")}</span>}
      <a href={"#"+exploreTarget} className={styles.cta}>{exploreLabel}<span aria-hidden="true">↗</span></a></div>
      </div>:<>{mappedKinds.length>0&&renderRooms()}{(otherStays.length>0||!mappedKinds.length)&&renderGroup("bubble_stay",otherStays)}{dayState==="ready"?renderGroup("day_use",days):<div className={styles.groupEmpty} role="status"><p>{dayState==="loading"?t("Loading day use…","جارٍ تحميل الاستخدام اليومي…"):t("Day use is temporarily unavailable.","الاستخدام اليومي غير متاح مؤقتًا.")}</p>{dayState==="error"&&<button type="button" className={styles.details} onClick={()=>setRetry(v=>v+1)}>{t("Retry","إعادة المحاولة")}</button>}</div>}</>}
  </div>;
}
