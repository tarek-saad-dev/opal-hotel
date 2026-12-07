"use client";

import { useEffect, type RefObject } from "react";

export function useEventLandingMotion(root: RefObject<HTMLElement|null>, slug: string) {
  useEffect(() => {
    const el = root.current;
    if (!el || typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    let disposed = false, started = false, frame = 0;
    let summary: Element | null = null;
    const hero = el.querySelector<HTMLElement>(".event-landing-hero");
    const nav = el.querySelector<HTMLElement>(".event-journey-nav");
    const links = Array.from(nav?.querySelectorAll<HTMLAnchorElement>("a[href^='#']") || []);
    const clamp = (n: number) => Math.max(0,Math.min(1,n));
    const update = () => {
      frame = 0;
      if (disposed) return;
      const h = hero?.getBoundingClientRect();
      const visible = Boolean(h && h.bottom > 0 && h.top < window.innerHeight);
      el.dataset.eventHeroVisible = String(visible);
      const progress = h ? clamp(-h.top / Math.max(h.height,1)) : 0;
      el.style.setProperty("--event-scroll-y", mq.matches ? "0px" : (progress*72).toFixed(2)+"px");
      el.style.setProperty("--event-scroll-progress", String(progress));
      const kinetic=hero?.querySelector<HTMLElement>("[data-kinetic-scene=event]");
      if(kinetic&&visible&&!mq.matches&&!document.hidden){
        kinetic.style.setProperty("--kinetic-x",((el.dir==="rtl"?-1:1)*(progress-.5)*100).toFixed(2)+"px");
        kinetic.style.setProperty("--kinetic-y",(-progress*60).toFixed(2)+"px");
        kinetic.style.setProperty("--kinetic-focus",String(1-progress));
      }else if(kinetic){for(const key of ["x","y","focus"])kinetic.style.removeProperty("--kinetic-"+key);}
      const rect = el.getBoundingClientRect();
      el.style.setProperty("--event-page-progress",String(clamp(-rect.top / Math.max(rect.height-window.innerHeight,1))));
      let active: HTMLAnchorElement | undefined;
      for (const link of links) {
        const target = document.getElementById(link.hash.slice(1));
        if (target && target.getBoundingClientRect().top <= Math.min(240,window.innerHeight*.38)) active=link;
      }
      for (const link of links) { if (link===active) link.setAttribute("aria-current","location"); else link.removeAttribute("aria-current"); }
    };
    const request = () => { if (!disposed && !frame) frame=window.requestAnimationFrame(update); };
    const begin = () => {
      if (disposed || started) return;
      started=true;el.dataset.eventHeroReady="true";
    };
    const enter = typeof IntersectionObserver !== "undefined" ? new IntersectionObserver(entries=>{
      for(const entry of entries) if(entry.isIntersecting) { (entry.target as HTMLElement).dataset.eventSeen="true";enter?.unobserve(entry.target); }
    },{threshold:0.08}) : undefined;
    const summaryObserver = typeof IntersectionObserver !== "undefined" ? new IntersectionObserver(entries=>{
      el.dataset.eventSummaryVisible=String(entries.some(entry=>entry.target===summary&&entry.isIntersecting));
    },{threshold:0.05}) : undefined;
    const observed = new WeakSet<Element>();
    const sync = () => {
      begin();
      el.querySelectorAll("[data-event-reveal]").forEach(node=>{if(!observed.has(node)){observed.add(node);enter?.observe(node);}});
      const panel=el.querySelector("#event-order-summary");
      if(panel!==summary){if(summary)summaryObserver?.unobserve(summary);summary=panel;el.dataset.eventSummaryVisible="false";if(panel)summaryObserver?.observe(panel);}
      request();
    };
    const watch=typeof MutationObserver!=="undefined"?new MutationObserver(sync):undefined;
    watch?.observe(el,{childList:true,subtree:true});
    const preference=()=>{el.dataset.eventMotion=mq.matches?"reduced":"full";request();};
    window.addEventListener("scroll",request,{passive:true});window.addEventListener("resize",request);mq.addEventListener("change",preference);document.addEventListener("visibilitychange",request);
    preference();sync();
    const safety=window.setTimeout(()=>{if(!disposed&&!started){started=true;el.dataset.eventHeroReady="true";}},6500);
    return()=>{disposed=true;window.clearTimeout(safety);if(frame)window.cancelAnimationFrame(frame);watch?.disconnect();enter?.disconnect();summaryObserver?.disconnect();window.removeEventListener("scroll",request);window.removeEventListener("resize",request);mq.removeEventListener("change",preference);document.removeEventListener("visibilitychange",request);};
  },[root,slug]);
}
