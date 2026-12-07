"use client";
import { useId, useEffect, useRef } from "react";
import type { Locale } from "@/lib/hotel-content";

type Kind="hero"|"overview"|"facilities"|"location"|"rooms"|"gallery"|"reviews"|"contact"|"footer"|"day"|"event";
const copy:Record<Kind,[string,string,string,string]> = {
 hero:["OPAL","POOLSIDE","أوبال","بول سايد"],
 overview:["EXPERIENCE","01","تجربة","٠١"],
 facilities:["SLOW","LIVING","راحة","وهدوء"],
 location:["LUXOR","FOLLOW THE FLOW","الأقصر","على ضفاف النيل"],
 rooms:["UNWIND","02","استرخِ","٠٢"],
 gallery:["DISCOVER","OPAL","اكتشف","أوبال"],
 reviews:["“","BELONG","“","انتماء"],
 contact:["CONNECT","03","تواصل","٠٣"],
 footer:["OPAL","POOLSIDE","أوبال","بول سايد"],
 day:["DAYLIGHT","UNWIND","نهار","واسترخاء"],
 event:["CELEBRATE","OPAL","احتفل","أوبال"]
};
export function KineticType({kind,locale}:{kind:Kind;locale:Locale}){
 const ar=locale==="ar",words=copy[kind],word=words[ar?2:0],sub=words[ar?3:1];
 const id=useId().replace(/:/g,"");
 return <div className={"opal-kinetic-art opal-kinetic-art--"+kind} data-kinetic-scene={kind} aria-hidden="true" dir={ar?"rtl":"ltr"}>
   {kind==="location"&&<><span className="opal-kinetic-trail" data-trail="2">{word}</span><span className="opal-kinetic-trail" data-trail="1">{word}</span></>}
   <span className="opal-kinetic-primary">{kind==="hero"&&!ar?word.split("").map((letter,i)=><span key={i} className="opal-kinetic-letter" style={{"--letter-offset":i-1.5} as React.CSSProperties}>{letter}</span>):word}</span>
   {kind==="facilities"||kind==="hero"||kind==="day"||kind==="gallery"||kind==="footer"?<span className="opal-kinetic-secondary">{sub}</span>:kind!=="location"&&kind!=="event"?<span className="opal-kinetic-index">{sub}</span>:null}
   {kind==="location"&&!ar&&<svg className="opal-kinetic-river" viewBox="0 0 900 120" preserveAspectRatio="xMidYMid meet"><defs><path id={id} d="M-60 92 Q150 -15 450 62 T960 28"/></defs><path d="M-60 92 Q150 -15 450 62 T960 28" fill="none" stroke="currentColor" strokeWidth=".5"/><text><textPath href={"#"+id}>FOLLOW THE FLOW ✧ DISCOVER OPAL ✧ LUXOR</textPath></text></svg>}
   {kind==="location"&&ar&&<span className="opal-kinetic-river-ar">{sub}</span>}
   {kind==="day"&&<span className="opal-kinetic-fill">{word}</span>}
   {kind==="overview"&&<><span className="opal-kinetic-arch"/><span className="opal-kinetic-vertical">{ar?"أوبال · الأقصر":"OPAL · LUXOR"}</span></>}{kind==="facilities"&&<span className="opal-kinetic-cursor-copy">{word}</span>}<span className="opal-kinetic-rule"/>
 </div>;
}
export function KineticSeal({locale}:{locale:Locale}){
 const id=useId().replace(/:/g,"");
 return <div className="opal-kinetic-seal" dir={locale==="ar"?"rtl":"ltr"} aria-hidden="true" data-kinetic-scene="seal">
 <svg viewBox="0 0 150 150" role="presentation"><defs><path id={id} d="M75 20 A55 55 0 1 1 74.99 20"/></defs><circle cx="75" cy="75" r="73" fill="none" stroke="currentColor" strokeWidth=".5"/><g className="opal-kinetic-seal-ring"><text fontSize="9.2" letterSpacing="2.2" fill="currentColor"><textPath href={"#"+id}>OPAL POOLSIDE ✧ LUXOR ✧ OPAL POOLSIDE ✧ LUXOR ✧ </textPath></text></g><text x="75" y="96" textAnchor="middle" fontSize="61" fill="currentColor" fontFamily="Georgia">O</text></svg>
 </div>;
}
/** Reuse the already decoded approved photo's currentSrc, not a new asset or
 * an unapproved CMS URL. If the image fails or is absent, retain outline type. */
export function KineticPhotoType({locale,small=false}:{locale:Locale;small?:boolean}){
 const ref=useRef<HTMLSpanElement>(null);
 useEffect(()=>{
  const node=ref.current,img=node?.parentElement?.querySelector<HTMLImageElement>("img[data-media-origin='hotel-approved'],img[data-catalog-photo]");
  if(!node||!img)return;
  const sync=()=>{
   if(img.complete&&img.naturalWidth>0&&img.dataset.placeholder!=="true"&&img.dataset.photoFallback!=="true"&&img.currentSrc){
    node.style.setProperty("--kinetic-photo",`url(${JSON.stringify(img.currentSrc)})`);
    node.dataset.kineticPhoto="ready";
   }else{node.style.removeProperty("--kinetic-photo");delete node.dataset.kineticPhoto;}
  };
  img.addEventListener("load",sync);img.addEventListener("error",sync);sync();
  return()=>{img.removeEventListener("load",sync);img.removeEventListener("error",sync);};
 },[]);
 return <span ref={ref} className={"opal-kinetic-photo-type"+(small?" opal-kinetic-photo-type--small":"")} aria-hidden="true" data-kinetic-scene="photo" dir={locale==="ar"?"rtl":"ltr"}>{locale==="ar"?"أوبال":"OPAL"}</span>;
}
export function KineticChapters({locale}:{locale:Locale}){
 const ar=locale==="ar";
 const chapters=ar?[["الوصول","ابتعد عن المألوف."],["استرخِ","دع يومك يمضي على مهل."],["انتماء","لحظات تخصك."]]:[["ARRIVE.","Leave the ordinary behind."],["UNWIND.","Let the day slow down."],["BELONG.","Make the moment yours."]];
 return <div className="opal-kinetic-chapters" data-kinetic-scene="chapters" aria-hidden="true" dir={ar?"rtl":"ltr"}>
  <div className="opal-kinetic-chapters-stage">
   <div className="opal-kinetic-chapters-tunnel">{[0,1,2].map(i=><span key={i}>{chapters[i][0]}</span>)}</div>
   {chapters.map(([word,sub],i)=><div key={word} className="opal-kinetic-chapter" data-chapter={i}><small>0{i+1} / 03</small><span>{word}</span><em>{sub}</em></div>)}
   <div className="opal-kinetic-chapter-steps"><i/><i/><i/></div>
  </div>
 </div>;
}
