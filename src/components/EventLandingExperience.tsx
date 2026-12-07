"use client";
import Link from "next/link";
import {useEffect,useState} from "react";
import {makeOpalApi,OpalApiError,type Gateway,type EventLanding,type EventLandingPreview,type OpalLocale} from "@/lib/opal-api";
import {EventPackageSelection} from "./EventPackageSelection";
import styles from "./event-landing.module.css";
function media(url:string|null,origin:string){
 try{if(!url)return null;const u=new URL(url);return u.origin===new URL(origin).origin&&!u.username&&!u.password?u.href:null;}catch{return null;}
}
function date(value:string|null,locale:OpalLocale){
 if(!value)return null;
 const d=new Date(value.length===10?value+"T12:00:00Z":value);
 return Number.isNaN(d.getTime())?null:new Intl.DateTimeFormat(locale==="ar"?"ar-EG":"en-GB",{dateStyle:"long",...(value.length===10?{}:{timeStyle:"short"}),timeZone:"Africa/Cairo"}).format(d);
}
function money(value:string,currency:string,locale:OpalLocale){
 try{return new Intl.NumberFormat(locale==="ar"?"ar-EG":"en-GB",{style:"currency",currency}).format(Number(value));}catch{return currency+" "+value;}
}
export function EventLandingExperience({locale,slug,origin,bookingEnabled,previewData,gateway}:{locale:OpalLocale;slug:string;origin:string;bookingEnabled:boolean;previewData?:EventLandingPreview;gateway?:Gateway}){
 const ar=locale==="ar",t=(en:string,a:string)=>ar?a:en;
 const [result,setResult]=useState<{key:string;data:EventLanding|null;error:number|null}|null>(null);
 const [retry,setRetry]=useState(0);
 const key=locale+"|"+slug+"|"+origin+"|"+retry;
 useEffect(()=>{
  if(previewData)return;
  if(!origin){setResult({key,data:null,error:503});return;}
  const controller=new AbortController();
  makeOpalApi(origin,locale).eventLanding(slug,controller.signal).then(data=>{
   if(!controller.signal.aborted)setResult({key,data,error:null});
  }).catch(e=>{if(!controller.signal.aborted)setResult({key,data:null,error:e instanceof OpalApiError?e.status:0});});
  return()=>controller.abort();
 },[locale,slug,origin,key,previewData]);
 const current=previewData?{key,data:previewData,error:null}:result?.key===key?result:null;
 const data=current?.data;
 const home=previewData?null:<Link href={"/"+locale} className={styles.back}>{t("← Back to Opal Poolside","العودة إلى أوبال بول سايد →")}</Link>;
 const statusLabels={sales_not_open:t("Reservations open soon","الحجز لم يبدأ بعد"),booking_open:t("Reservations open","الحجز مفتوح"),sold_out:t("Sold out","نفدت الأماكن"),sales_closed:t("Reservations closed","انتهى الحجز"),archived:t("Past event","فعالية سابقة"),cancelled:t("Event cancelled","الفعالية ملغاة")};
 if(!current)return <main className={styles.page}>{home}<p role="status">{t("Loading the experience…","جارٍ تحميل الفعالية…")}</p></main>;
 if(!data)return <main className={styles.page}>{home}<section className={styles.panel}><h1>{current.error===404?t("Event not found","الفعالية غير موجودة"):t("Experience unavailable","الفعالية غير متاحة")}</h1>{current.error!==404&&<button className={styles.back} onClick={()=>setRetry(v=>v+1)}>{t("Try again","إعادة المحاولة")}</button>}</section></main>;
 const title=ar?data.name_ar:data.name_en;
 if(data.availability_state==="archived"||data.availability_state==="cancelled"||!("packages" in data))return <main className={styles.page}>{home}<section className={styles.panel}><span className={styles.kicker}>OPAL POOLSIDE</span><h1>{title}</h1><p>{statusLabels[data.availability_state]}</p></section></main>;
 const cover=media(data.cover_url,origin);
 const gallery=[...data.gallery].sort((a,b)=>a.sort_order-b.sort_order).map(x=>media(x.url,origin)).filter((x):x is string=>!!x);
 const description=ar?data.description_ar:data.description_en;
 const dates=[[t("Event starts","بداية الفعالية"),data.event_starts_at],[t("Event ends","نهاية الفعالية"),data.event_ends_at],[t("Admission opens","بداية الدخول"),data.admission_opens_at],[t("Admission closes","نهاية الدخول"),data.admission_closes_at],[t("Sales open","بداية الحجز"),data.sales_opens_at],[t("Sales close","نهاية الحجز"),data.sales_closes_at]] as const;
 return <main className={styles.page}>{home}
 <header className={styles.hero}>{cover&&<img src={cover} alt="" width={1440} height={720} referrerPolicy="no-referrer" fetchPriority="high" onError={e=>{e.currentTarget.hidden=true;}}/>}<div className={styles.heroCopy}><span className={styles.kicker}>OPAL POOLSIDE · {t("SPECIAL EXPERIENCE","تجربة خاصة")}</span><h1>{title}</h1><p>{data.availability_state==="booking_open"&&!(bookingEnabled&&data.purchase_enabled&&data.public_sales_enabled&&!data.is_preview)?t("Online reservations are currently unavailable","الحجز الإلكتروني غير متاح حاليًا"):statusLabels[data.availability_state]}</p></div></header>
 {description&&<section className={styles.panel}><h2>{t("The experience","عن الفعالية")}</h2><p className={styles.description}>{description}</p></section>}
 <section className={styles.panel}><h2>{t("Your visit","موعد زيارتك")}</h2>{data.schedule_meta.is_single_day&&<p>{date(data.schedule_meta.resolved_visit_date,locale)}</p>}<dl className={styles.dates}>{dates.map(([label,value])=>{const formatted=date(value,locale);return formatted&&<div key={label}><dt>{label}</dt><dd>{formatted}</dd></div>;})}</dl></section>
 {gallery.length>0&&<section className={styles.panel}><h2>{t("Gallery","معرض الصور")}</h2><div className={styles.gallery}>{gallery.map((url,i)=><img key={url+i} src={url} alt="" width={640} height={400} loading="lazy" referrerPolicy="no-referrer" onError={e=>{e.currentTarget.hidden=true;}}/>)}</div></section>}
 <section id="event-packages" className={styles.panel}><h2>{t("Experiences & packages","التجارب والباقات")}</h2><div className={styles.packages}>{data.packages.filter(p=>p.is_active).map(p=>{const image=media(p.image_url,origin);return <article key={p.id} className={styles.package}>{image&&<img src={image} alt="" width={640} height={400} loading="lazy" referrerPolicy="no-referrer" onError={e=>{e.currentTarget.hidden=true;}}/>}<div className={styles.packageCopy}><h3>{ar?p.name_ar:p.name_en}</h3><p>{ar?p.description_ar:p.description_en}</p><p>{p.guests_per_package} {t("guests per package","ضيوف لكل باقة")}</p><strong>{money(p.website_price,data.currency,locale)}</strong>{p.max_purchasable_units===0&&<p>{t("Unavailable","غير متاح")}</p>}</div></article>;})}</div>{!previewData&&<EventPackageSelection key={locale+"|"+slug} landing={data} locale={locale} origin={origin} bookingEnabled={bookingEnabled} gateway={gateway}/>}</section>
 </main>;
}
