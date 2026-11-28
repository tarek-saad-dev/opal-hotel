"use client";

import Link from "next/link";
import { useEffect,useState } from "react";
import { resolvePoolsideMedia } from "@/lib/room-concepts";
import { useHotelMedia } from "@/components/CmsProvider";
import { makeOpalApi,type DayUse,type Accommodation } from "@/lib/opal-api";
import type { Locale } from "@/lib/hotel-content";
import { bookingPath,productPath } from "@/lib/poolside-products";
import { countPhysicalRooms,roomDisplayText } from "@/lib/room-display";
import styles from "./poolside-catalog.module.css";

type Props={locale:Locale;origin:string;onOpenPhoto:(index:number)=>void};
export function PoolsideCatalog({locale,origin,onOpenPhoto}:Props){
  const ar=locale==="ar",t=(en:string,arabic:string)=>ar?arabic:en;
  const media=useHotelMedia();
  const [days,setDays]=useState<DayUse[]>([]);
  const [stays,setStays]=useState<Accommodation[]>([]);
  const [state,setState]=useState<"loading"|"ready"|"error">("loading");
  const [retry,setRetry]=useState(0);
  const [roomCount,setRoomCount]=useState<number|null>(null);
  useEffect(()=>{
    if(!origin){setRoomCount(null);setState("error");return;}
    const controller=new AbortController();
    setState("loading");setRoomCount(null);
    const api=makeOpalApi(origin,locale);
    Promise.all([api.dayUse(controller.signal),api.accommodations(controller.signal)]).then(([d,s])=>{
      if(controller.signal.aborted)return;
      if(!Array.isArray(d)||!Array.isArray(s))throw new Error("Invalid catalog");
      const active=s.filter(p=>p.is_active===true);
      setDays(d.filter(p=>p.is_active===true));setStays(active);setState("ready");
      // The list may omit physical units; request the existing detail endpoints.
      // Never calculate the hotel total from date-specific available_bubbles.
      Promise.all(active.map(p=>Array.isArray(p.bubbles)?Promise.resolve(p):api.accommodation(p.slug_en,controller.signal).then(detail=>{
        if(detail.id!==p.id||detail.is_active!==true)throw new Error("Inventory mismatch");
        return detail;
      }))).then(full=>{
        if(!controller.signal.aborted)setRoomCount(countPhysicalRooms(full));
      }).catch(()=>{if(!controller.signal.aborted)setRoomCount(null);});
    }).catch(()=>{if(!controller.signal.aborted)setState("error");});
    return()=>controller.abort();
  },[locale,origin,retry]);
  const renderGroup=(kind:"day_use"|"bubble_stay",products:(DayUse|Accommodation)[])=>{
    const day=kind==="day_use";
    return <div className={styles.group}>
      <h3>{day?t("Day Use","الاستخدام اليومي"):t("Rooms","الغرف")}</h3>
      {!products.length?<p>{day?t("No experiences available right now.","لا توجد تجارب متاحة حاليًا."):t("No room types available right now.","لا توجد أنواع غرف متاحة حاليًا.")}</p>:<div className={styles.grid}>
        {products.map(p=>{
          const slug="slug" in p?p.slug:p.slug_en;
          const mapping=resolvePoolsideMedia(media.roomMedia,kind,slug);
          const gallery=mapping?Array.from(new Set([mapping.cover,...mapping.gallery])).filter(i=>media.isReal(i)):[];
          const cover=gallery[0];
          const movie=mapping?.video;
          const title=day?(ar?p.name_ar:p.name_en):roomDisplayText(ar?p.name_ar:p.name_en);
          const price="price_per_guest" in p?p.price_per_guest:p.price_per_night;
          const href=bookingPath(locale,kind,slug);
          return <article className={styles.card} key={slug} data-product-kind={kind} data-product-slug={slug}>
            {cover!==undefined?<button type="button" className={styles.photo} onClick={()=>onOpenPhoto(cover)} aria-label={t("View photo: ","عرض صورة: ")+title}>
              <img src={media.images[cover].src} alt={ar?media.images[cover].altAr:media.images[cover].alt} loading="lazy" width={640} height={400} onError={e=>{e.currentTarget.hidden=true;}}/>
            </button>:<div className={styles.placeholder} aria-hidden="true">OPAL <span>POOLSIDE</span></div>}
            <div className={styles.body}>
              <span className={styles.kicker}>{day?t("DAY EXPERIENCE","تجربة يومية"):t("ROOM","غرفة")}</span>
              <h4><Link href={productPath(locale,kind,slug)}>{title}</Link></h4>
              <p>{day?(ar?p.description_ar:p.description_en):roomDisplayText(ar?p.description_ar:p.description_en)}</p>
              {"max_guests" in p&&<p className={styles.capacity}>{t("Up to","حتى")} <b dir="ltr">{p.max_guests}</b> {t("guests per room","ضيوف لكل غرفة")}</p>}
              {gallery.length>1&&<div className={styles.thumbs}>{gallery.slice(1,5).map(i=><button type="button" key={i} onClick={()=>onOpenPhoto(i)} aria-label={t("View photo","عرض الصورة")}><img loading="lazy" src={media.images[i].src} alt={ar?media.images[i].altAr:media.images[i].alt}/></button>)}</div>}
              {movie&&<video className={styles.video} src={movie.src} controls playsInline preload="none" aria-label={t("Experience video: ","فيديو التجربة: ")+title}/>}
              <div className={styles.bottom}><div><strong dir="ltr">{p.currency} {price}</strong><small>{day?t("per guest","للفرد"):t("per room, per night","للغرفة في الليلة")}</small></div>
              <Link href={productPath(locale,kind,slug)} className={styles.details}>{t("View details","عرض التفاصيل")}</Link>
              <Link href={href} className={styles.cta}>{t("Book now","احجز الآن")} <span aria-hidden="true">↗</span></Link></div>
            </div>
          </article>;
        })}
      </div>}
    </div>;
  };
  return <div className={styles.wrap}>
    <span className={styles.kicker}>OPAL POOLSIDE · EXPERIENCES</span>
    <h2>{t("Make it your escape.","اختار تجربتك في أوبال.")}</h2>
    <p className={styles.intro}>{t("Spend the day or stay overnight. Explore current experiences and rates.","اقضِ يومك أو اختار إقامة ليلية. اكتشف التجارب والأسعار الحالية.")}</p>
    {state==="loading"?<p role="status">{t("Loading experiences…","جارٍ تحميل التجارب…")}</p>:state==="error"?<div role="alert"><p>{t("Experiences are temporarily unavailable. Please try again.","التجارب غير متاحة مؤقتًا. حاول مرة أخرى.")}</p><button type="button" className={styles.cta} onClick={()=>setRetry(v=>v+1)}>{t("Retry","إعادة المحاولة")}</button></div>:<>{roomCount!==null&&<p className={styles.inventory} data-room-count={roomCount}><strong>{new Intl.NumberFormat(ar?"ar-EG":"en").format(roomCount)}</strong> {t(roomCount===1?"Room":"Rooms",roomCount===1?"غرفة":roomCount===2?"غرفتان":"غرف")}</p>}{renderGroup("day_use",days)}{renderGroup("bubble_stay",stays)}</>}
  </div>;
}
