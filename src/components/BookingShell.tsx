import Link from "next/link";
import type { ReactNode } from "react";
import { hotelBrand } from "@/lib/gallery";

type Props={locale:"en"|"ar";langHref:string;children:ReactNode};

/** Shared header and page frame for booking messages (unavailable, invalid selection, payment return). */
export function BookingShell({locale,langHref,children}:Props){
  const ar=locale==="ar";
  return <div className="opal-book-shell">
    <header className="opal-book-header">
      <div className="opal-book-header-inner">
        <Link href={`/${locale}`} className="opal-book-brand" aria-label={ar?"العودة للرئيسية":"Back to homepage"}>
          {hotelBrand.officialLogoSrc
            ? <img src={hotelBrand.officialLogoSrc} alt="" width={43} height={43}/>
            : <span className="opal-book-mark" aria-hidden="true">O</span>}
          <strong>OPAL POOLSIDE</strong>
          <small>LUXOR · EGYPT</small>
        </Link>
        <nav className="opal-book-header-links">
          <Link href={`/${locale}`} className="opal-header-home">{ar?"الرئيسية":"Home"}</Link>
          <Link href={langHref} className="opal-book-lang" lang={ar?"en":"ar"} hrefLang={ar?"en":"ar"}>{ar?"English":"العربية"}</Link>
        </nav>
      </div>
    </header>
    <main className="opal-book-page">{children}</main>
  </div>;
}
