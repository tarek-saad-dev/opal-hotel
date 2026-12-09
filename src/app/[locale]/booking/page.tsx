import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PoolsideBooking } from "@/components/PoolsideBooking";
import { parseExactRoom,parseExactRoomCart } from "@/lib/room-layout";
import { bookingControlConfig } from "@/lib/poolside-config";
import { BookingExperience } from "@/components/BookingExperience";
import { bookingCopy, parsePreviewParams } from "@/lib/booking-preview";
import { isLocale } from "@/lib/hotel-content";
import { readPublished } from "@/lib/cms-store";
import { CmsProvider } from "@/components/CmsProvider";
export const dynamic="force-dynamic";

type PageProps={
  params:Promise<{locale:string}>;
  searchParams:Promise<Record<string,string|string[]|undefined>>;
};

export function generateStaticParams(){return [{locale:"en"},{locale:"ar"}];}

export async function generateMetadata({params}:Pick<PageProps,"params">):Promise<Metadata>{
  const {locale}=await params;
  if(!isLocale(locale))return {};
  const t=bookingCopy(locale);
  return {
    title:locale==="ar"?"احجز إقامتك":"Book your stay",
    description:process.env.OPAL_BOOKING_ENABLED==="true"?(locale==="ar"?"احجز تجربتك في أوبال بولسايد":"Book your Opal Poolside experience"):t.intro,
    referrer:"no-referrer",
    alternates:{languages:{en:"/en/booking",ar:"/ar/booking"}},
    robots:{index:false,follow:false},
  };
}

export default async function BookingPage({params,searchParams}:PageProps){
  const {locale}=await params;
  if(!isLocale(locale))notFound();
  const query=await searchParams;
  const input=parsePreviewParams(query);
  const published=await readPublished();
  const {enabled,catalogEnabled,origin,gateway,channels,runtime,switching,provenance}=await bookingControlConfig();
  const requested=query.product==="day_use"?"day_use":query.product==="bubble_stay"?"bubble_stay":channels.bubble_stay?"bubble_stay":"day_use";
  const recovering=typeof query.reference==="string"&&Boolean(query.reference)&&(runtime.enabled||switching||provenance);
  const roomsVisible=published.sections.some(section=>section.id==="rooms"&&section.visible);
  // Production cutover must not fall through to the retired booking-request API.
  if(!recovering&&(process.env.OPAL_BOOKING_MAINTENANCE==="true"||(catalogEnabled&&(!enabled||!channels[requested]))))return <main className="opal-book-page"><div className="opal-book-summary"><span className="opal-book-eyebrow">OPAL POOLSIDE</span><h1>{locale==="ar"?"الحجز الإلكتروني غير متاح حاليًا":"Online booking is temporarily unavailable"}</h1><p>{locale==="ar"?"نعمل على تجهيز تجربة الحجز. يمكنك استكشاف الفندق في الوقت الحالي.":"We are preparing our online booking experience. Explore the hotel in the meantime."}</p><a className="opal-book-primary" href={`/${locale}${roomsVisible?"#rooms":""}`}>{roomsVisible?(locale==="ar"?"استكشف الغرف":"Explore rooms"):(locale==="ar"?"اكتشف الفندق":"Discover the hotel")}</a><a className="opal-book-back" href={`/${locale}`}>{locale==="ar"?"العودة للرئيسية":"Back to homepage"}</a></div></main>;
  if(enabled||recovering){
    if(!origin)return <main className="opal-book-page"><h1>{locale==="ar"?"الحجز غير متاح مؤقتًا":"Booking temporarily unavailable"}</h1><a href={`/${locale}`}>{locale==="ar"?"الرئيسية":"Home"}</a></main>;
    const reference=typeof query.reference==="string"?query.reference:"";
    const hasRoom=query.roomNumber!==undefined||query.unitId!==undefined;
    const exactRoom=parseExactRoom(query.roomNumber,query.unitId);
    const hasCart=query.rooms!==undefined;
    const exactRooms=parseExactRoomCart(query.rooms);
    if(!reference&&((hasCart&&(!exactRooms||hasRoom||query.product!=="bubble_stay"))||(hasRoom&&(!exactRoom||query.product!=="bubble_stay"||typeof query.slug!=="string"||!query.slug))))return <main className="opal-book-page"><h1>{locale==="ar"?"اختيار الغرفة غير صالح":"Invalid room selection"}</h1><a href={`/${locale}/rooms-map`}>{locale==="ar"?"العودة للمخطط":"Return to room layout"}</a></main>;
    return <CmsProvider value={published}><PoolsideBooking provenance={provenance} locale={locale} origin={origin} gateway={gateway} initial={input} reference={reference} exactRoom={exactRoom??undefined} exactRooms={exactRooms??undefined} product={requested} openTypes={{day_use:channels.day_use,bubble_stay:channels.bubble_stay}} slug={typeof query.slug==="string"?query.slug.slice(0,160):""}/></CmsProvider>;
  }
  return <CmsProvider value={published}><BookingExperience locale={locale} initial={input}/></CmsProvider>;
}
