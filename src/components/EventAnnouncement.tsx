"use client";
import Link from "next/link";
import {useEffect,useState} from "react";
import {makeOpalApi,type OpalLocale} from "@/lib/opal-api";
import {announcementView} from "@/lib/event-announcement";
import styles from "./event-announcement.module.css";
export function EventAnnouncement({locale,origin}:{locale:OpalLocale;origin:string}){
 const [result,setResult]=useState<{key:string;view:ReturnType<typeof announcementView>}|null>(null);
 const key=locale+"|"+origin;
 useEffect(()=>{
  if(!origin)return;
  const controller=new AbortController();
  makeOpalApi(origin,locale).eventAnnouncement(controller.signal).then(value=>{
   if(!controller.signal.aborted)setResult({key,view:announcementView(value,locale,origin)});
  }).catch(()=>{if(!controller.signal.aborted)setResult({key,view:null});});
  return()=>controller.abort();
 },[locale,origin,key]);
 const view=result?.key===key?result.view:null;
 return <EventAnnouncementView locale={locale} view={view}/>;
}
export function EventAnnouncementView({locale,view,preview=false}:{locale:OpalLocale;view:ReturnType<typeof announcementView>;preview?:boolean}){
 if(!view)return null;
 return <aside className={styles.shell} aria-label={locale==="ar"?"فعاليات أوبال":"Opal events"}>
  <div className={view.type==="card"?styles.card:styles.banner}>
   {view.image&&view.type==="card"&&<img className={styles.image} src={view.image} alt="" width={640} height={400} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={e=>{e.currentTarget.hidden=true;}}/>}
   <div className={styles.copy}><span className={styles.kicker}>{locale==="ar"?"تجربة خاصة · أوبال بول سايد":"A SPECIAL EXPERIENCE · OPAL POOLSIDE"}</span><h2>{view.title}</h2>{view.description&&<p>{view.description}</p>}{preview?<span className={styles.link} aria-disabled="true">{locale==="ar"?"اكتشف الفعالية":"Discover the event"} <span aria-hidden="true">{locale==="ar"?"↖":"↗"}</span></span>:<Link className={styles.link} href={view.href}>{locale==="ar"?"اكتشف الفعالية":"Discover the event"} <span aria-hidden="true">{locale==="ar"?"↖":"↗"}</span></Link>}</div>
  </div>
 </aside>;
}
