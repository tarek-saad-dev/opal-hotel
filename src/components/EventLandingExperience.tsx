"use client";
import Link from "next/link";
import {useEffect,useRef,useState} from "react";
import {makeOpalApi,OpalApiError,type Gateway,type EventLanding,type EventLandingPreview,type OpalLocale} from "@/lib/opal-api";
import {EventPackageSelection} from "./EventPackageSelection";
import {EventGallery} from "./EventGallery";
import {EventCountdown} from "./EventCountdown";
import {KineticType} from "./KineticTypography";
import {useEventLandingMotion} from "./useEventLandingMotion";
import {ArrowLeft,ArrowDown,Sparkles,CalendarDays,MapPin} from "./EventIcons";
function media(url:string|null,origin:string){
 try{if(!url)return null;const u=new URL(url);return u.origin===new URL(origin).origin&&!u.username&&!u.password?u.href:null;}catch{return null;}
}
function date(value:string|null,locale:OpalLocale){
 if(!value)return null;
 const d=new Date(value.length===10?value+"T12:00:00Z":value);
 return Number.isNaN(d.getTime())?null:new Intl.DateTimeFormat(locale==="ar"?"ar-EG":"en-GB",{dateStyle:"long",...(value.length===10?{}:{timeStyle:"short"}),timeZone:"Africa/Cairo"}).format(d);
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
 const root=useRef<HTMLElement>(null);
 useEventLandingMotion(root,key+"|"+Boolean(data));
 const preview=Boolean(previewData);
 const home=preview?null:<Link href={"/"+locale} className="event-landing-back"><ArrowLeft className="event-icon-rtl"/>{t("Back to Opal Poolside","العودة إلى أوبال بول سايد")}</Link>;
 const statusLabels={sales_not_open:t("Reservations open soon","الحجز لم يبدأ بعد"),booking_open:t("Booking open","الحجز متاح"),sold_out:t("Sold out","نفدت الأماكن"),sales_closed:t("Reservations closed","انتهى الحجز"),archived:t("Past event","فعالية سابقة"),cancelled:t("Event cancelled","الفعالية ملغاة")};
 const pageClass="event-landing event-landing--immersive event-landing--invitation";
 if(!current||!data)return <main ref={root} className={pageClass} dir={ar?"rtl":"ltr"}><section className="event-landing-container" style={{paddingBlock:40}}>{home}{!current?<p role="status">{t("Loading the experience…","جارٍ تحميل الفعالية…")}</p>:<><h1>{current.error===404?t("Event not found","الفعالية غير موجودة"):t("Experience unavailable","الفعالية غير متاحة")}</h1>{current.error!==404&&<button className="event-landing-primary" onClick={()=>setRetry(v=>v+1)}>{t("Try again","إعادة المحاولة")}</button>}</>}</section></main>;
 const full="packages" in data;
 const cover=full?media(data.cover_url,origin):null;
 const gallery=full?[...data.gallery].sort((a,b)=>a.sort_order-b.sort_order).map(x=>media(x.url,origin)).filter((x):x is string=>!!x):[];
 const title=ar?data.name_ar:data.name_en;
 const description=full?(ar?data.description_ar:data.description_en):null;
 const canBook=full&&bookingEnabled&&!preview&&!data.is_preview&&data.availability_state==="booking_open"&&data.purchase_enabled===true&&data.public_sales_enabled===true;
 const localizedDay=full?date(data.event_starts_at||data.schedule_meta.resolved_visit_date||data.schedule_meta.event_start_date,locale):null;
 const venue=t("Opal Poolside, Luxor, Egypt","أوبال بول سايد، الأقصر، مصر");
 const scheduleRows=full?[[t("Event schedule","موعد الفعالية"),date(data.event_starts_at,locale)||localizedDay,date(data.event_ends_at,locale)],[t("Admission","الدخول"),date(data.admission_opens_at,locale),date(data.admission_closes_at,locale)],[t("Reservations","الحجز"),date(data.sales_opens_at,locale),date(data.sales_closes_at,locale)]]:[];
 return <main ref={root} className={pageClass} dir={ar?"rtl":"ltr"}>
  {full&&!preview&&<div className="event-journey-progress" aria-hidden="true"><i/></div>}
  <header className={"event-landing-hero"+(cover?" event-landing-hero--media":"")+(full?"":" event-landing-hero--status")}>
   {cover&&<div className="event-poster-art"><img className="event-landing-hero__image" src={cover} alt="" referrerPolicy="no-referrer" fetchPriority="high" onError={e=>{e.currentTarget.hidden=true;}}/></div>}
   <div className="event-landing-hero__shade" aria-hidden="true"/><KineticType kind="event" locale={locale}/><div className="event-hero-atmosphere" aria-hidden="true"><i/><i/><i/><i/><span/></div><div className="event-poster-outline" aria-hidden="true"><i/><i/><i/><i/></div>
   <div className="event-landing-container event-landing-hero__inner">{home}{preview&&<p className="event-preview-notice">{t("Preview only — booking is disabled","معاينة فقط — الحجز غير متاح")}</p>}
    <div className="event-landing-hero__copy"><div className="event-poster-kicker"><span/><Sparkles size={16}/>{t("OPAL POOLSIDE · EVENTS","فعاليات أوبال بول سايد")}<span/></div>
     <p role="status" className="event-landing-status"><span className="event-poster-status-dot" aria-hidden="true"/>{data.availability_state==="booking_open"&&!canBook?t("Online reservations are currently unavailable","الحجز الإلكتروني غير متاح حاليًا"):statusLabels[data.availability_state]}</p>
     <div className="event-poster-title-mask"><h1>{title.split(/(\b20\d{2}\b)/g).map((part,index)=>/^20\d{2}$/.test(part)?<em key={index}>{part}</em>:part)}</h1></div>
     <div className="event-poster-rule" aria-hidden="true"><span/><i/><span/></div>
     {full&&<><div className="event-landing-hero__details">{localizedDay&&<span><CalendarDays size={21}/><span><small>{t("THE DATE","التاريخ")}</small>{localizedDay}</span></span>}<span><MapPin size={21}/><span><small>{t("THE VENUE","المكان")}</small>{venue}</span></span></div>
     {!preview&&<div className="event-poster-actions">{canBook&&<a href="#event-packages" className="event-landing-primary event-hero-cta">{t("Explore packages","اختر باقتك")}<ArrowDown/></a>}<a href="#event-overview-title" className="event-hero-story">{t("Discover the experience","اكتشف التجربة")}<ArrowDown size={15}/></a></div>}</>}
    </div>
   </div><div className="event-hero-edge" aria-hidden="true"/>{full&&!preview&&<div className="event-scroll-cue" aria-hidden="true"><span/>{t("SCROLL TO EXPLORE","اكتشف المزيد")}</div>}
  </header>
  {full&&<div className="event-landing-container event-landing-body">
   {!preview&&<nav className="event-journey-nav" aria-label={t("Event sections","أقسام الفعالية")}>{[{id:"event-overview-title",label:t("Experience","التجربة")},...(gallery.length?[{id:"event-gallery-title",label:t("Gallery","الصور")}]:[]),{id:"event-packages",label:t("Packages","الباقات")}].map((item,index)=><a key={item.id} href={"#"+item.id}><span>{String(index+1).padStart(2,"0")}</span>{item.label}</a>)}</nav>}
   {!preview&&<EventCountdown startsAt={data.event_starts_at} ar={ar}/>}
   <section data-event-reveal className="event-overview" aria-labelledby="event-overview-title"><div className="event-overview__copy"><div className="event-eyebrow"><span/>{t("The experience","التجربة")}</div><h2 id="event-overview-title">{t("About the event","عن الفعالية")}</h2><div className="event-editorial-rule" aria-hidden="true"/>{description&&<p>{description}</p>}</div>
    <div className="event-info-panel"><div className="event-panel-kicker"><Sparkles size={14}/>{t("Event details","تفاصيل الفعالية")}</div>{scheduleRows.map(([label,start,end])=>(start||end)&&<div key={label} className="event-info-row"><CalendarDays/><div><strong>{label}</strong><p>{start}{end&&end!==start&&<><br/>{t("Until ","حتى ")}{end}</>}</p></div></div>)}<div className="event-info-row"><MapPin/><div><strong>{t("Location","المكان")}</strong><p>{venue}</p></div></div></div>
   </section>
   {gallery.length>0&&<section data-event-reveal className="event-gallery-section" aria-labelledby="event-gallery-title"><div className="event-eyebrow"><span/>{t("A glimpse of Opal","لحظات من أوبال")}</div><h2 id="event-gallery-title">{t("Event gallery","معرض الفعالية")}</h2><EventGallery key={slug+"|"+gallery.join("|")} images={gallery} ar={ar} preview={preview}/></section>}
   <section id="event-packages" className="event-booking-form"><div data-event-reveal className="event-booking-intro"><div className="event-eyebrow"><span/>{t("Your experience","تجربتك")}</div><h2>{canBook?t("Choose your packages","اختر باقاتك"):t("Explore the packages","استكشف الباقات")}</h2><div className="event-editorial-rule" aria-hidden="true"/><p>{canBook?t("Choose one or more packages and select the quantities for your group.","اختر باقة واحدة أو أكثر وحدد الكميات المناسبة لمجموعتك."):preview?t("Package preview only.","معاينة الباقات فقط."):t("Explore the package details.","اكتشف تفاصيل الباقات.")}</p></div><EventPackageSelection key={locale+"|"+slug} landing={data} locale={locale} origin={origin} bookingEnabled={canBook} gateway={gateway} preview={preview}/></section>
  </div>}
  <footer className="event-landing-footer"><span>OPAL POOLSIDE</span><span>{t("Luxor, Egypt","الأقصر، مصر")}</span></footer>
 </main>;
}
