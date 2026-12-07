"use client";

import { useEffect, useState } from "react";
import { Clock3 } from "./EventIcons";
import { getEventCountdown } from "@/lib/event-countdown";

export function EventCountdown({ startsAt, ar }: { startsAt: string | null; ar: boolean }) {
  const [now,setNow]=useState<number|null>(null);
  useEffect(()=>{
    if(!startsAt||!Number.isFinite(Date.parse(startsAt)))return;
    let timer:ReturnType<typeof setTimeout>|undefined;
    const tick=()=>{const instant=Date.now();setNow(instant);if(!document.hidden&&Date.parse(startsAt)>instant)timer=setTimeout(tick,1000-instant%1000);};
    const sync=()=>{clearTimeout(timer);tick();};
    tick();document.addEventListener("visibilitychange",sync);
    return()=>{clearTimeout(timer);document.removeEventListener("visibilitychange",sync);};
  },[startsAt]);
  const remaining=now===null?null:getEventCountdown(startsAt,now);
  if(!remaining)return null;
  const values=[{n:remaining.days,label:ar?"يوم":"DAYS"},{n:remaining.hours,label:ar?"ساعة":"HOURS"},{n:remaining.minutes,label:ar?"دقيقة":"MINUTES"},{n:remaining.seconds,label:ar?"ثانية":"SECONDS"}];
  return <section className="event-countdown" aria-labelledby="event-countdown-title">
    <div className="event-countdown-copy"><div className="event-eyebrow"><Clock3 size={15} aria-hidden="true"/>{ar?"موعد الفعالية":"THE COUNTDOWN"}</div><h2 id="event-countdown-title">{ar?"الوقت المتبقي لبداية الفعالية":"Until the event begins"}</h2><p>{ar?"بتوقيت الأقصر، مصر":"Luxor, Egypt local time"} · <time dateTime={startsAt!}>{new Intl.DateTimeFormat(ar?"ar-EG":"en-GB",{dateStyle:"long",timeZone:"Africa/Cairo"}).format(new Date(startsAt!))}</time></p></div>
    <div className="event-countdown-digits" role="timer" aria-live="off">{values.map(({n,label})=><div className="event-countdown-cell" key={label}><bdi>{String(n).padStart(2,"0")}</bdi><span>{label}</span></div>)}</div>
  </section>;
}
