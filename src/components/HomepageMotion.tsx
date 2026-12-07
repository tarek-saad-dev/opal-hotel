"use client";

import { useEffect, type RefObject } from "react";
import type { Locale } from "@/lib/hotel-content";

/** Decorative editorial breaks inspired by Creative Marketing's SectionBridge. */
export function MotionBridge({locale,kind}:{locale:Locale;kind:"stay"|"discover"}){
  const words=locale==="ar"?
    (kind==="stay"?["إقامة","راحة","لحظات"]:["أوبال","الأقصر","اكتشف"]):
    (kind==="stay"?["STAY","UNWIND","DISCOVER"]:["OPAL","LUXOR","SLOW LIVING"]);
  return <div className={`opal-motion-bridge opal-motion-bridge--${kind}`} data-opal-motion-bridge={kind} aria-hidden="true" dir={locale==="ar"?"rtl":"ltr"}>
    <div className="opal-motion-bridge-track">{words.map((word,i)=><span key={word}><span>{word}</span>{i<words.length-1&&<i>✧</i>}</span>)}</div>
  </div>;
}
const REVEAL=".opal-stage-section h2,.opal-feature,.opal-rooms-photo,.opal-gallery-tile,[data-opal-motion-card],.opal-reveal";
const SCROLL="[data-opal-motion-bridge],.opal-story-media:not(.is-video),.opal-gallery-grid";
const clamp=(n:number,min=0,max=1)=>Math.max(min,Math.min(max,n));

/** One homepage-scoped observer and a coalesced passive scroll pipeline.
 * Default HTML is visible; no scroll hijacking, no React state per frame. */
export function useHomepageMotion(root:RefObject<HTMLElement|null>,locale:Locale){
  useEffect(()=>{
    const el=root.current;
    if(!el||typeof IntersectionObserver==="undefined")return;
    const reduced=window.matchMedia("(prefers-reduced-motion: reduce)");
    const connection=(navigator as Navigator & {connection?:{saveData?:boolean;effectiveType?:string;addEventListener?:(type:string,fn:()=>void)=>void;removeEventListener?:(type:string,fn:()=>void)=>void}}).connection;
    const seen=new WeakSet<Element>(),tracked=new Set<HTMLElement>(),active=new Set<HTMLElement>();
    let frame=0,enabled=false,disposed=false;
    const progress=el.querySelector<HTMLElement>(".opal-scroll-progress");
    const allowed=()=>!reduced.matches&&!connection?.saveData&&(!connection?.effectiveType||!["slow-2g","2g"].includes(connection.effectiveType))&&!document.hidden;
    const update=()=>{
      frame=0;
      if(!enabled||disposed)return;
      const height=window.innerHeight,width=window.innerWidth;
      // Read geometry first; then batch compositor-only custom property writes.
      const changes=[...active].filter(node=>node.isConnected).map(node=>{
        const rect=node.getBoundingClientRect();
        const p=clamp((height-rect.top)/(height+Math.max(rect.height,1)));
        return {node,p};
      });
      const range=Math.max(document.documentElement.scrollHeight-height,1);
      const page=clamp(window.scrollY/range);
      for(const {node,p} of changes){
        if(node.hasAttribute("data-opal-motion-bridge")){
          const direction=(locale==="ar"?-1:1)*(node.dataset.opalMotionBridge==="stay"?1:-1);
          node.style.setProperty("--opal-bridge-x",(direction*(p-.5)*2*(width<600?24:70)).toFixed(2)+"px");
        }else{
          node.style.setProperty("--opal-photo-y",((p-.5)*2*(width<600?5:12)).toFixed(2)+"px");
        }
      }
      progress?.style.setProperty("--opal-page-progress",String(page));
    };
    const request=()=>{if(enabled&&!disposed&&!frame)frame=requestAnimationFrame(update);};
    const observer=new IntersectionObserver(entries=>{
      for(const entry of entries){
        const node=entry.target as HTMLElement;
        if(node.matches(SCROLL)){
          if(entry.isIntersecting)active.add(node);else active.delete(node);
        }
        if(entry.isIntersecting&&node.matches(REVEAL)&&!seen.has(node)){
          seen.add(node);
          node.classList.add("is-visible");
          if(enabled)node.dataset.opalMotionSeen="true";
          if(!node.matches(SCROLL)){observer.unobserve(node);tracked.delete(node);}
        }
      }
      request();
    },{threshold:0.08});
    const sync=()=>{
      for(const node of tracked)if(!node.isConnected||!el.contains(node)){observer.unobserve(node);tracked.delete(node);active.delete(node);}
      el.querySelectorAll<HTMLElement>(REVEAL+","+SCROLL).forEach(node=>{
        if(tracked.has(node)||seen.has(node)&&!node.matches(SCROLL))return;
        if(node.matches(REVEAL)){
          node.dataset.opalMotionReveal="true";
          if(node.matches(".opal-feature,.opal-rooms-photo,.opal-gallery-tile,[data-opal-motion-card]")){
            const siblings=node.parentElement?Array.from(node.parentElement.children):[];
            node.style.setProperty("--opal-reveal-delay",String(Math.min(siblings.indexOf(node)%3,2)*70)+"ms");
          }
        }
        tracked.add(node);observer.observe(node);
      });
      request();
    };
    const preference=()=>{
      const next=allowed();
      if(next!==enabled){
        enabled=next;
        if(enabled){window.addEventListener("scroll",request,{passive:true});window.addEventListener("resize",request);}
        else{
          window.removeEventListener("scroll",request);window.removeEventListener("resize",request);
          if(frame)cancelAnimationFrame(frame);frame=0;
          for(const node of tracked){node.style.removeProperty("--opal-bridge-x");node.style.removeProperty("--opal-photo-y");}
          progress?.style.removeProperty("--opal-page-progress");
        }
      }
      el.dataset.opalMotion=enabled?"full":"reduced";
      request();
    };
    const mutation=typeof MutationObserver!=="undefined"?new MutationObserver(sync):undefined;
    mutation?.observe(el,{childList:true,subtree:true});
    reduced.addEventListener("change",preference);
    connection?.addEventListener?.("change",preference);
    document.addEventListener("visibilitychange",preference);
    preference();sync();
    return()=>{
      disposed=true;mutation?.disconnect();observer.disconnect();
      if(frame)cancelAnimationFrame(frame);
      window.removeEventListener("scroll",request);window.removeEventListener("resize",request);
      reduced.removeEventListener("change",preference);connection?.removeEventListener?.("change",preference);
      document.removeEventListener("visibilitychange",preference);
      delete el.dataset.opalMotion;
      el.querySelectorAll<HTMLElement>("[data-opal-motion-reveal],[data-opal-motion-bridge],.opal-story-media,.opal-gallery-grid").forEach(node=>{
        delete node.dataset.opalMotionSeen;delete node.dataset.opalMotionReveal;
        node.style.removeProperty("--opal-bridge-x");node.style.removeProperty("--opal-photo-y");node.style.removeProperty("--opal-reveal-delay");
      });
      progress?.style.removeProperty("--opal-page-progress");
    };
  },[root,locale]);
}
