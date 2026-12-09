"use client";
import {useEffect,useState} from "react";
import {bookingChannels,type BookingChannel,type BookingControl} from "@/lib/booking-control";
import styles from "./booking-control.module.css";
import type {Gateway} from "@/lib/opal-api";
type Snapshot={provenance?:boolean;modeCeiling?:Gateway|null;configured:boolean;managed:boolean;switching:boolean;activeGateway:Gateway;control:BookingControl;effective:Record<BookingChannel,boolean>;gatewayReady:boolean;runtimeGateway:Gateway;publicRuntime:boolean;agencyRuntime:boolean;connected:boolean};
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
  if(!window.confirm(!snapshot.switching&&draft.gateway!==snapshot.runtimeGateway?"الوضع المطلوب مختلف عن إعدادات السيرفر؛ سيتم إيقاف الحجوزات الجديدة حتى تجهيز الوضع الصحيح. هل تريد المتابعة؟":draft.gateway==="mock"?"تفعيل وضع الاختبار لجلسة الإدارة فقط؟ لا تتغير الحجوزات السابقة.":"تطبيق إعدادات الحجز والدفع الحقيقي على الموقع الآن؟ لا تتغير طريقة دفع الحجوزات السابقة."))return;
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
  <p role="status" className="opal-cms-note">{snapshot.switching?"التحكم في الحجز والدفع من الإدارة مفعل. وضع Mock متاح لجلسة الإدارة فقط.":"يلزم اعتماد التكامل من السيرفر مرة واحدة قبل تفعيل التبديل الفعلي."}</p>
  <div className={styles.channels}>{bookingChannels.map(key=><div className={styles.channel} key={key}><div><h4>{labels[key].title}</h4><p>{labels[key].description}</p><p role="status" className={styles.status}>الحالة الفعلية: {snapshot.effective[key]?(snapshot.activeGateway==="mock"&&snapshot.switching?"مفتوح للاختبار":"مفتوح على الموقع"):"Coming soon · غير مفتوح"}{snapshot.control.channels[key]&&!snapshot.effective[key]?" — في انتظار جاهزية السيرفر / الدفع":""}</p></div><button type="button" role="switch" aria-label={labels[key].title} aria-checked={draft.channels[key]} className={styles.switch} disabled={busy} onClick={()=>setDraft({...draft,channels:{...draft.channels,[key]:!draft.channels[key]}})}><span aria-hidden="true"/><small>{draft.channels[key]?"Open":"Coming soon"}</small></button></div>)}</div>
  </section>
  <section className="opal-cms-editor-card"><div className="opal-cms-editor-head"><span>PAYMENT MODE</span><h3>نظام الدفع</h3></div>
   <div className={styles.modes} role="group" aria-label="طريقة الدفع">{(["mock","paymob"] as const).map(gateway=><button type="button" key={gateway} className={styles.mode} aria-pressed={draft.gateway===gateway} disabled={busy} onClick={()=>setDraft({...draft,gateway})}><strong>{gateway==="mock"?"Mock":"Paymob"}</strong><span>{gateway==="mock"?"وضع اختبار — للإدارة فقط":"دفع حقيقي — للضيوف"}</span></button>)}</div>
   <p role="status">الوضع الفعلي: {snapshot.activeGateway==="paymob"?"Paymob":"Mock"}</p>
   <p className="opal-cms-note">الحجز التجريبي مخصص لجلسة الإدارة. لا يتم تغيير طريقة الدفع المثبتة للحجوزات السابقة.</p>
   {snapshot.provenance&&<p className="opal-cms-note">حد أمان السيرفر: {snapshot.modeCeiling??"مغلق"} — تغيير الحد يحتاج اعتماد المشغل. وضع الاختبار قد يؤثر على المخزون ما لم يعزله نظام الفندق.</p>}
   {((snapshot.provenance&&draft.gateway!==snapshot.modeCeiling)||(!snapshot.switching&&(!snapshot.gatewayReady||draft.gateway!==snapshot.runtimeGateway)))&&<p role="alert">الوضع المختار غير مطابق لإعدادات السيرفر. يلزم تجهيز البيئة قبل فتح الحجز.</p>}
   {!snapshot.connected&&<p role="alert">اتصال Backend غير مهيأ.</p>}
   {!snapshot.publicRuntime&&<p className="opal-cms-help">مفتاح الحجز العام على السيرفر مغلق حاليًا.</p>}
   {!snapshot.agencyRuntime&&<p className="opal-cms-help">بوابة الشركات غير مفعلة على السيرفر حاليًا.</p>}
  </section>
  {error&&<p className="opal-cms-alert" role="alert">{error}</p>}{message&&<p className="opal-cms-message" role="status">{message}</p>}
  <div className="opal-cms-toolbar-actions"><button className="opal-cms-outline" disabled={busy} onClick={()=>void load()}>تحديث الحالة</button><button className="opal-cms-publish" disabled={busy||!changed} onClick={()=>void save()}>{busy?"جارٍ الحفظ…":"تطبيق إعدادات الحجز الآن"}</button></div>
 </div>;
}
