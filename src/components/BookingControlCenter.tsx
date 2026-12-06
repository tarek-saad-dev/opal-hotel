"use client";
import {useEffect,useState} from "react";
import {bookingChannels,type BookingChannel,type BookingControl} from "@/lib/booking-control";
import type {Gateway} from "@/lib/opal-api";
type Snapshot={configured:boolean;managed:boolean;control:BookingControl;effective:Record<BookingChannel,boolean>;gatewayReady:boolean;runtimeGateway:Gateway;publicRuntime:boolean;agencyRuntime:boolean;connected:boolean};
const labels:Record<BookingChannel,{title:string;description:string}>={day_use:{title:"Day Use · الاستخدام اليومي",description:"الحجز اليومي من الموقع"},bubble_stay:{title:"Rooms · الإقامة الليلية",description:"حجز الغرف ومخطط الغرف"},event:{title:"Events · الفعاليات",description:"الحجز العام للفعاليات؛ يظل خاضعًا لحالة البيع من نظام الفندق"},agency:{title:"Agencies · شركات السياحة",description:"إنشاء حجوزات جديدة من بوابة الشركات"}};
export function BookingControlCenter(){
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null),[draft,setDraft]=useState<BookingControl|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[error,setError]=useState("");
 async function load(){
  setBusy(true);setError("");
  try{const r=await fetch("/api/admin/cms/booking-control",{cache:"no-store"});if(!r.ok)throw Error();const value:Snapshot=await r.json();setSnapshot(value);setDraft(value.control);}
  catch{setError("تعذر تحميل إعدادات الحجز. حاول مرة أخرى.");}finally{setBusy(false);}
 }
 useEffect(()=>{void load();},[]);
 async function save(){
  if(!draft||!snapshot||busy)return;
  if(!window.confirm(draft.gateway!==snapshot.runtimeGateway?"الوضع المطلوب مختلف عن إعدادات السيرفر؛ سيتم إيقاف الحجوزات الجديدة حتى تجهيز الوضع الصحيح. هل تريد المتابعة؟":"تطبيق إعدادات الحجز على الموقع الآن؟ لا يتم إلغاء الحجوزات السابقة أو تغيير طريقة دفعها."))return;
  setBusy(true);setError("");setMessage("");
  try{
   const r=await fetch("/api/admin/cms/booking-control",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({control:draft,expectedRevision:snapshot.control.revision})});
   const v=await r.json();if(!r.ok)throw Error(v.error==="REVISION_CONFLICT"?"تم تعديل الإعدادات من جلسة أخرى. أعد التحميل.":"تعذر حفظ الإعدادات.");
   setSnapshot(v);setDraft(v.control);setMessage("تم حفظ إعدادات الحجز. راجع الحالة الفعلية لكل نوع أدناه.");
  }catch(e){setError(e instanceof Error?e.message:"تعذر الحفظ.");}finally{setBusy(false);}
 }
 if(!draft||!snapshot)return <section className="opal-cms-editor-card"><h2>التحكم في الحجز والدفع</h2>{error?<p role="alert">{error} <button onClick={()=>void load()} disabled={busy}>إعادة المحاولة</button></p>:<p role="status">جارٍ تحميل الإعدادات…</p>}</section>;
 const changed=!snapshot.configured||JSON.stringify(draft)!==JSON.stringify(snapshot.control);
 return <div className="opal-cms-stack">
  <section className="opal-cms-editor-card"><div className="opal-cms-editor-head"><span>BOOKING CONTROL</span><h3>فتح وإغلاق الحجز</h3></div>
  <p className="opal-cms-help">كل نوع مستقل. الإغلاق يمنع الحجوزات الجديدة من الموقع ولا يلغي الحجوزات السابقة. إعدادات الأمان على السيرفر ونظام الفندق لها الأولوية.</p>
  <p role="status" className="opal-cms-note">{snapshot.managed?"وضع التحكم من الإدارة مفعل؛ عدم وجود إعدادات محفوظة يعني أن الحجز مغلق.":"وضع التحكم من الإدارة يحتاج اعتمادًا أوليًا من السيرفر قبل التشغيل العام."}</p>
  {bookingChannels.map(key=><div className="opal-media-room-map" key={key}><h4>{labels[key].title}</h4><p className="opal-cms-help">{labels[key].description}</p>
    <label>الحالة المطلوبة <select value={draft.channels[key]?"open":"closed"} disabled={busy} onChange={e=>setDraft({...draft,channels:{...draft.channels,[key]:e.target.value==="open"}})}><option value="closed">Coming soon · قريبًا</option><option value="open">Open · فتح الحجز</option></select></label>
    <p role="status">الحالة الفعلية: {snapshot.effective[key]?"مفتوح على الموقع":"Coming soon · غير مفتوح"}{snapshot.control.channels[key]&&!snapshot.effective[key]?" — في انتظار جاهزية السيرفر / الدفع":""}</p>
  </div>)}
  </section>
  <section className="opal-cms-editor-card"><div className="opal-cms-editor-head"><span>PAYMENT MODE</span><h3>نظام الدفع</h3></div>
   <label>الوضع المطلوب <select value={draft.gateway} disabled={busy} onChange={e=>setDraft({...draft,gateway:e.target.value as Gateway})}><option value="paymob">Paymob · دفع حقيقي</option><option value="mock">Mock · اختبار فقط</option></select></label>
   <p role="status">الوضع المهيأ على السيرفر: {snapshot.runtimeGateway==="paymob"?"Paymob":"Mock"}</p>
   <p className="opal-cms-note">Mock يتطلب بيئة اختبار معزولة. الاختيار لا يغير مزود الدفع لحجز قائم ولا يفعّل Mock على Backend الإنتاج. عند اختلاف الوضع المطلوب عن المهيأ، تتوقف الحجوزات الجديدة حتى تجهيز البيئة الصحيحة.</p>
   {(!snapshot.gatewayReady||draft.gateway!==snapshot.runtimeGateway)&&<p role="alert">الوضع المختار غير مطابق لإعدادات السيرفر. يلزم تجهيز البيئة قبل فتح الحجز.</p>}
   {!snapshot.connected&&<p role="alert">اتصال Backend غير مهيأ.</p>}
   {!snapshot.publicRuntime&&<p className="opal-cms-help">مفتاح الحجز العام على السيرفر مغلق حاليًا.</p>}
   {!snapshot.agencyRuntime&&<p className="opal-cms-help">بوابة الشركات غير مفعلة على السيرفر حاليًا.</p>}
  </section>
  {error&&<p className="opal-cms-alert" role="alert">{error}</p>}{message&&<p className="opal-cms-message" role="status">{message}</p>}
  <div className="opal-cms-toolbar-actions"><button className="opal-cms-outline" disabled={busy} onClick={()=>void load()}>تحديث الحالة</button><button className="opal-cms-publish" disabled={busy||!changed} onClick={()=>void save()}>{busy?"جارٍ الحفظ…":"تطبيق إعدادات الحجز الآن"}</button></div>
 </div>;
}
