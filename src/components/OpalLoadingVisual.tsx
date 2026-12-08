"use client";
import { HOTEL_MARK_SRC } from "@/lib/brand-assets";

type Props={locale:"ar"|"en";overlay?:boolean};

/** Calm brand interlude for slow guest navigation and Next.js suspense.
 * No external images/fonts, fake progress numbers or artificial wait. */
export function OpalLoadingVisual({locale,overlay=false}:Props){
  const ar=locale==="ar";
  return <div
    className={`opal-route-loading${overlay?" is-overlay":""}`}
    role="status" aria-live="polite" aria-busy="true"
    aria-label={ar?"جاري فتح الصفحة":"Opening your page"}
    lang={ar?"ar":"en"} dir={ar?"rtl":"ltr"}>
    <div className="opal-loader-content">
      <img className="opal-loader-brand-mark" src={HOTEL_MARK_SRC} alt="" width={64} height={64} aria-hidden="true"/>
      <div className="opal-loader-wordmark" aria-hidden="true" dir="ltr">OPAL POOLSIDE</div>
      <div className="opal-loader-place" aria-hidden="true" dir="ltr">LUXOR <span>·</span> EGYPT</div>
      <div className="opal-loader-progress" aria-hidden="true"><span/></div>
      <p className="opal-loader-message" aria-hidden="true">
        {ar?"جاري الانتقال…":"Just a moment…"}
      </p>
    </div>
  </div>;
}
