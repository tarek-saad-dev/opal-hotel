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
const SCROLL="[data-opal-motion-bridge],.opal-story-media:not(.is-video),.opal-gallery-grid,[data-kinetic-scene]";
const clamp=(n:number,min=0,max=1)=>Math.max(min,Math.min(max,n));

/** One homepage-scoped observer and a coalesced passive scroll pipeline.
 * Default HTML is visible; no scroll hijacking, no React state per frame. */
export function useHomepageMotion(root:RefObject<HTMLElement|null>,locale:Locale){
  useEffect(()=>{
    const el=root.current;
    if(!el||typeof IntersectionObserver==="undefined")return;
    const scope=el.closest<HTMLElement>(".opal-kinetic-root")??el;
    const reduced=window.matchMedia("(prefers-reduced-motion: reduce)");
    const connection=(navigator as Navigator & {connection?:{saveData?:boolean;effectiveType?:string;addEventListener?:(type:string,fn:()=>void)=>void;removeEventListener?:(type:string,fn:()=>void)=>void}}).connection;
    const seen=new WeakSet<Element>(),tracked=new Set<HTMLElement>(),active=new Set<HTMLElement>();
    let frame=0,enabled=false,disposed=false;
    const fine=window.matchMedia("(hover: hover) and (pointer: fine)");
    let cursor:{node:HTMLElement;x:number;y:number}|null=null,previousCursor:HTMLElement|null=null;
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
        const middle=clamp(-rect.top/Math.max(rect.height-height,1));
        return {node,p,middle};
      });
      const pointer=cursor&&fine.matches&&cursor.node.isConnected?{...cursor,rect:cursor.node.getBoundingClientRect()}:null;
      const range=Math.max(document.documentElement.scrollHeight-height,1);
      const page=clamp(window.scrollY/range);
      for(const {node,p,middle} of changes){
        if(node.hasAttribute("data-opal-motion-bridge")){
          const direction=(locale==="ar"?-1:1)*(node.dataset.opalMotionBridge==="stay"?1:-1);
          node.style.setProperty("--opal-bridge-x",(direction*(p-.5)*2*(width<600?24:70)).toFixed(2)+"px");
        }else if(node.hasAttribute("data-kinetic-scene")){
          const d=(locale==="ar"?-1:1);
          const travel=(p-.5)*2;
          const focus=Math.sin(Math.PI*p);
          const vars={"--kinetic-p":p.toFixed(4),"--kinetic-focus":focus.toFixed(4),"--kinetic-x":(travel*d*(width<600?42:145)).toFixed(2)+"px","--kinetic-y":(-travel*(width<600?25:90)).toFixed(2)+"px","--kinetic-angle":(travel*d*8).toFixed(2)+"deg","--kinetic-seal":(travel*d*95).toFixed(2)+"deg","--kinetic-spread":(focus*(width<600?8:32)).toFixed(2)+"px","--kinetic-fill":Math.round(focus*100)+"%"};
          for(const [key,value] of Object.entries(vars))node.style.setProperty(key,value);
          const phase=p<.3?"enter":p>.7?"exit":"focus";if(node.dataset.kineticPhase!==phase)node.dataset.kineticPhase=phase;
          if(node.dataset.kineticScene==="chapters"){const chapter=String(Math.min(2,Math.floor(middle*3)));if(node.dataset.kineticChapter!==chapter)node.dataset.kineticChapter=chapter;}
        }else{
          node.style.setProperty("--opal-photo-y",((p-.5)*2*(width<600?5:12)).toFixed(2)+"px");
        }
      }
      if(previousCursor&&previousCursor!==pointer?.node){delete previousCursor.dataset.kineticPointer;previousCursor.style.removeProperty("--kinetic-cursor-x");previousCursor.style.removeProperty("--kinetic-cursor-y");}
      if(pointer){const {node,rect,x,y}=pointer;node.dataset.kineticPointer="true";node.style.setProperty("--kinetic-cursor-x",(x-rect.left).toFixed(0)+"px");node.style.setProperty("--kinetic-cursor-y",(y-rect.top).toFixed(0)+"px");}
      previousCursor=pointer?.node??null;
      progress?.style.setProperty("--opal-page-progress",String(page));
    };
    const request=()=>{if(enabled&&!disposed&&!frame)frame=requestAnimationFrame(update);};
    const pointerMove=(event:PointerEvent)=>{if(!enabled||!fine.matches||event.pointerType==="touch")return;const target=event.target instanceof Element?event.target.closest(".opal-stage-facilities"):null;const art=target?.querySelector<HTMLElement>("[data-kinetic-scene=facilities]");if(!art&&!cursor)return;cursor=art?{node:art,x:event.clientX,y:event.clientY}:null;request();};
    const pointerLeave=()=>{cursor=null;request();};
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
    },{threshold:[0,0.08]});
    const sync=()=>{
      for(const node of tracked)if(!node.isConnected||!scope.contains(node)){observer.unobserve(node);tracked.delete(node);active.delete(node);}
      scope.querySelectorAll<HTMLElement>(REVEAL+","+SCROLL).forEach(node=>{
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
    const clearKinetic=(node:HTMLElement)=>{
      for(const key of ["p","focus","x","y","angle","seal","spread","fill"])node.style.removeProperty("--kinetic-"+key);
      delete node.dataset.kineticPhase;delete node.dataset.kineticChapter;
    };
    const preference=()=>{
      const next=allowed();
      if(next!==enabled){
        enabled=next;
        if(enabled){window.addEventListener("scroll",request,{passive:true});window.addEventListener("resize",request);scope.addEventListener("pointermove",pointerMove,{passive:true});scope.addEventListener("pointerleave",pointerLeave);}
        else{
          window.removeEventListener("scroll",request);window.removeEventListener("resize",request);scope.removeEventListener("pointermove",pointerMove);scope.removeEventListener("pointerleave",pointerLeave);
          cursor=null;if(previousCursor){delete previousCursor.dataset.kineticPointer;previousCursor.style.removeProperty("--kinetic-cursor-x");previousCursor.style.removeProperty("--kinetic-cursor-y");previousCursor=null;}
          if(frame)cancelAnimationFrame(frame);frame=0;
          for(const node of tracked){node.style.removeProperty("--opal-bridge-x");node.style.removeProperty("--opal-photo-y");clearKinetic(node);}
          progress?.style.removeProperty("--opal-page-progress");
        }
      }
      el.dataset.opalMotion=enabled?"full":"reduced";
      scope.dataset.kineticMotion=enabled?"full":"reduced";
      request();
    };
    const mutation=typeof MutationObserver!=="undefined"?new MutationObserver(sync):undefined;
    mutation?.observe(scope,{childList:true,subtree:true});
    reduced.addEventListener("change",preference);
    connection?.addEventListener?.("change",preference);
    document.addEventListener("visibilitychange",preference);
    preference();sync();
    return()=>{
      disposed=true;mutation?.disconnect();observer.disconnect();
      if(frame)cancelAnimationFrame(frame);
      window.removeEventListener("scroll",request);window.removeEventListener("resize",request);scope.removeEventListener("pointermove",pointerMove);scope.removeEventListener("pointerleave",pointerLeave);
      if(previousCursor){delete previousCursor.dataset.kineticPointer;previousCursor.style.removeProperty("--kinetic-cursor-x");previousCursor.style.removeProperty("--kinetic-cursor-y");}
      reduced.removeEventListener("change",preference);connection?.removeEventListener?.("change",preference);
      document.removeEventListener("visibilitychange",preference);
      delete el.dataset.opalMotion;delete scope.dataset.kineticMotion;
      scope.querySelectorAll<HTMLElement>("[data-kinetic-scene]").forEach(clearKinetic);
      el.querySelectorAll<HTMLElement>("[data-opal-motion-reveal],[data-opal-motion-bridge],.opal-story-media,.opal-gallery-grid").forEach(node=>{
        delete node.dataset.opalMotionSeen;delete node.dataset.opalMotionReveal;
        node.style.removeProperty("--opal-bridge-x");node.style.removeProperty("--opal-photo-y");node.style.removeProperty("--opal-reveal-delay");
      });
      progress?.style.removeProperty("--opal-page-progress");
    };
  },[root,locale]);
}
