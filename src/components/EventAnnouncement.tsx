"use client";
import {useEffect,useRef,useState} from "react";
import {makeOpalApi,type OpalLocale,type EventLanding} from "@/lib/opal-api";
import {announcementView,announcementDetails} from "@/lib/event-announcement";
import card from "./featured-event-card.module.css";
export function useEventAnnouncement({locale,origin,bookingEnabled=false}:{locale:OpalLocale;origin:string;bookingEnabled?:boolean}){
 const [result,setResult]=useState<{key:string;view:ReturnType<typeof announcementView>}|null>(null);
 const [edition,setEdition]=useState<{key:string;data:EventLanding}|null>(null);
 const key=locale+"|"+origin;
 useEffect(()=>{
  if(!origin)return;
  const controller=new AbortController();
  makeOpalApi(origin,locale).eventAnnouncement(controller.signal).then(value=>{
   if(controller.signal.aborted)return;
   const view=announcementView(value,locale,origin);
   setResult({key,view});
   setEdition(null);
   if(view)makeOpalApi(origin,locale).eventLanding(view.slug,controller.signal).then(data=>{
    if(!controller.signal.aborted)setEdition({key,data});
   }).catch(()=>{});

  }).catch(()=>{if(!controller.signal.aborted)setResult({key,view:null});});
  return()=>controller.abort();
 },[locale,origin,key]);
 const view=result?.key===key?result.view:null;
 return {view,details:view?announcementDetails(view,edition?.key===key?edition.data:null,locale,bookingEnabled):null};
}
export function EventAnnouncementView({locale,view,preview=false,details=null,inHero=false}:{locale:OpalLocale;view:ReturnType<typeof announcementView>;preview?:boolean;inHero?:boolean;details?:ReturnType<typeof announcementDetails>}){
 if(!view)return null;
 if(view.type==="card")return <FeaturedCard key={view.href+"|"+view.image} locale={locale} view={view} preview={preview} inHero={inHero} details={preview?null:details}/>;
 return <FeaturedBanner key={view.href+"|"+view.image} locale={locale} view={view} preview={preview} inHero={inHero} details={preview?null:details}/>;
}

function FeaturedBanner({locale,view,preview,details,inHero}:{locale:OpalLocale;view:NonNullable<ReturnType<typeof announcementView>>;preview:boolean;inHero:boolean;details:ReturnType<typeof announcementDetails>}){
 const ar=locale==="ar",t=(en:string,a:string)=>ar?a:en;
 const slot=useRef<HTMLElement>(null);
 const [visible,setVisible]=useState(false),[revealed,setRevealed]=useState(false),[imageFailed,setImageFailed]=useState(false);
 const image=view.image&&!imageFailed;
 useEffect(()=>{
  const el=slot.current;if(!el)return;
  if(typeof IntersectionObserver==="undefined"){setVisible(true);setRevealed(true);return;}
  const observer=new IntersectionObserver(([entry])=>{const shown=entry.isIntersecting;setVisible(shown);if(shown)setRevealed(true);});
  observer.observe(el);return()=>observer.disconnect();
 },[]);
 return <aside ref={slot} className={card[inHero?"hero-banner-shell":"banner-preview-shell"]} dir={ar?"rtl":"ltr"} aria-label={t("Special event","فعالية خاصة")} data-event-banner-visible={visible?"true":"false"} data-event-banner-reveal={revealed?"revealed":"idle"}>
  <section data-event-announcement="banner" className={[card["event-feature"],card["event-feature--banner"],image?card["event-feature--media"]:"",preview?card["event-feature--preview"]:""].join(" ")}>
   <div className={card["event-banner-atmosphere"]} aria-hidden="true"><div className={card["event-banner-atmosphere__cover"]}/><div className={card["event-banner-atmosphere__glow"]}/><div className={card["event-banner-atmosphere__sheen"]}/></div>
   <div className={card["event-feature__badge"]}><Icon name="sparkle"/><span>{preview?t("Preview","معاينة"):t("Special event","فعالية خاصة")}</span></div>
   {image&&<div className={card["event-feature__image"]}><img src={view.image!} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={()=>setImageFailed(true)}/></div>}
   <div className={card["event-feature__copy"]}><h2>{view.title}</h2>{details?.status&&<span className={card["event-feature__status"]}>{details.status}</span>}{view.description&&<p>{view.description}</p>}</div>
   {!preview&&<div className={card["event-feature__meta"]}>
    {details?.day&&<div><Icon name="calendar"/><span>{details.day}</span></div>}
    {details?.start&&<div><Icon name="clock"/><span>{details.start}{details.end?" – "+details.end:""}</span></div>}
    <div><Icon name="pin"/><span><span>{t("Opal Poolside","أوبال بول سايد")}</span><small>{t("Luxor, Egypt","الأقصر، مصر")}</small></span></div>
   </div>}
   {!preview&&<div className={card["event-feature__actions"]}>{details?.canBook&&<a href={view.href+"#event-packages"} className={card["event-feature__primary"]}>{t("Book now","احجز الآن")}<Icon name="arrow"/></a>}<a href={view.href} className={card["event-feature__secondary"]}>{t("View event","تفاصيل الفعالية")}<Icon name="external"/></a></div>}
  </section>
 </aside>;
}

function Icon({name}:{name:"sparkle"|"calendar"|"clock"|"pin"|"arrow"|"external"}){
 const paths={sparkle:<><path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2L12 3Z"/><path d="M5 3v4M3 5h4M19 17v4M17 19h4"/></>,calendar:<><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></>,clock:<><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,pin:<><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></>,arrow:<path d="M4 12h16m-7-7 7 7-7 7"/>,external:<path d="M7 17 17 7M7 7h10v10"/>};
 return <svg width={name==="sparkle"?15:18} height={name==="sparkle"?15:18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}
function FeaturedCard({locale,view,preview,details,inHero}:{locale:OpalLocale;view:NonNullable<ReturnType<typeof announcementView>>;preview:boolean;inHero:boolean;details:ReturnType<typeof announcementDetails>}){
 const ar=locale==="ar",t=(en:string,a:string)=>ar?a:en;
 const slot=useRef<HTMLDivElement>(null);
 const [visible,setVisible]=useState(false),[revealed,setRevealed]=useState(false),[imageFailed,setImageFailed]=useState(false);
 const image=view.image&&!imageFailed;
 useEffect(()=>{
  const element=slot.current;
  if(!element)return;
  if(typeof IntersectionObserver==="undefined"){setVisible(true);setRevealed(true);return;}
  const observer=new IntersectionObserver(([entry])=>{
   const inView=entry.isIntersecting&&entry.intersectionRatio>=.1;
   setVisible(inView);if(inView)setRevealed(true);
  },{threshold:[0,.1]});
  observer.observe(element);return()=>observer.disconnect();
 },[]);
 return <aside className={card[inHero?"hero-card-shell":"card-shell"]} dir={ar?"rtl":"ltr"} aria-label={t("Featured event","فعالية مميزة")}>
  <div ref={slot} className={card["lux-hero-event-slot"]} data-event-card-reveal={revealed?"revealed":"idle"} data-event-card-in-view={visible?"true":"false"}>
   <section data-event-announcement="card" className={[card["event-feature"],card["event-feature--card"],image?card["event-feature--media"]:""].join(" ")}>
    <div className={card["event-card-atmosphere"]} aria-hidden="true"><div className={card["event-card-atmosphere__cover"]}/><div className={card["event-card-atmosphere__glow"]}/><div className={card["event-card-atmosphere__sheen"]}/><div className={card["event-card-atmosphere__sparkles"]}><i/><i/><i/><i/></div></div>
    <div className={card["event-card-top"]}><div className={card["event-feature__badge"]}><Icon name="sparkle"/><span>{preview?t("Preview","معاينة"):t("Featured event","فعالية مميزة")}</span></div>{details?.status&&<span className={[card["event-feature__status"],details.canBook?card["event-feature__status--open"]:""].join(" ")}><span className={card["event-card-status-dot"]} aria-hidden="true"/>{details.status}</span>}</div>
    {image&&<div className={card["event-feature__image"]}><img src={view.image!} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={()=>setImageFailed(true)}/></div>}
    <div className={card["event-feature__copy"]}><h2>{view.title}</h2>{view.description&&<p>{view.description}</p>}</div>
    {!preview&&<div className={card["event-feature__meta"]}>{details?.day&&<div><Icon name="calendar"/><span>{details.day}{details.start&&<small>{t("From ","من ")}{details.start}</small>}</span></div>}<div><Icon name="pin"/><span><span className={card["event-feature__venue"]}>{t("Opal Poolside","أوبال بول سايد")}</span><small>{t("Luxor, Egypt","الأقصر، مصر")}</small></span></div></div>}
    {!preview&&<div className={card["event-feature__actions"]}>{details?.canBook&&<a className={card["event-feature__primary"]} href={view.href+"#event-packages"}>{t("Book now","احجز الآن")}<Icon name="arrow"/></a>}<a className={card["event-feature__secondary"]} href={view.href}>{t("View event","تفاصيل الفعالية")}<Icon name="external"/></a></div>}
   </section>
  </div>
 </aside>;
}
