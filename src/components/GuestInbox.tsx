"use client";
import {useEffect,useState,useRef} from "react";
import type {InboxEntry,InboxKind,InboxStatus} from "@/lib/guest-inbox-schema";
const labels:Record<InboxStatus,string>={new:"جديدة",read:"تمت القراءة",resolved:"تمت المتابعة",archived:"مؤرشفة"};
const subjects:Record<string,string>={booking_question:"الأسعار والتوافر",change_booking:"تعديل حجز",cancel_booking:"إلغاء حجز",hotel_info:"معلومات عن الفندق",group_booking:"حجز مجموعة",other:"أخرى"};
type Result={entries:InboxEntry[];total:number;counts:{kind:InboxKind;status:InboxStatus;n:number}[]};
export function GuestInbox(){
 const [kind,setKind]=useState<InboxKind>("contact"),[status,setStatus]=useState<InboxStatus|"all">("all"),[search,setSearch]=useState(""),[offset,setOffset]=useState(0),[version,setVersion]=useState(0);
 const [result,setResult]=useState<Result|null>(null),[selected,setSelected]=useState<string|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const lock=useRef(false);
 const key=JSON.stringify([kind,status,search,offset,version]),[loadedKey,setLoadedKey]=useState("");
 const filterKey=JSON.stringify([kind,status,search,offset]);
 const current=loadedKey&&JSON.stringify(JSON.parse(loadedKey).slice(0,4))===filterKey?result:null;
 useEffect(()=>{
  const controller=new AbortController();
  const timer=setTimeout(async()=>{
   try{
    const response=await fetch("/api/admin/cms/inbox",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({kind,status,search,offset}),cache:"no-store",signal:controller.signal});
    if(!response.ok)throw Error(response.status===401?"انتهت جلسة الدخول. سجّل الدخول مجددًا.":"تعذّر تحميل الرسائل.");
    const data=await response.json() as Result;
    if(!controller.signal.aborted){setResult(data);setLoadedKey(key);setError("");}
   }catch(e){if(!controller.signal.aborted){setResult(null);setLoadedKey(key);setError(e instanceof Error?e.message:"تعذّر تحميل الرسائل.");}}
  },250);
  return()=>{clearTimeout(timer);controller.abort();};
 },[key,kind,status,search,offset]);
 async function update(id:string,next:InboxStatus){
  if(lock.current)return;lock.current=true;setBusy(true);setError("");
  try{
   const response=await fetch("/api/admin/cms/inbox",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({id,status:next}),cache:"no-store"});
   if(!response.ok)throw Error("تعذّر تحديث الحالة. أعد المحاولة.");
   setResult(old=>old?{...old,entries:old.entries.map(entry=>entry.id===id?{...entry,status:next}:entry)}:old);
   setVersion(v=>v+1);
  }catch(e){setError(e instanceof Error?e.message:"تعذّر تحديث الحالة.");}
  finally{lock.current=false;setBusy(false);}
 }
 const counts=(k:InboxKind)=>result?.counts.find(c=>c.kind===k&&c.status==="new")?.n??0;
 const active=current?.entries.find(e=>e.id===selected);
 const date=(s:string)=>new Intl.DateTimeFormat("ar-EG",{timeZone:"Africa/Cairo",dateStyle:"medium",timeStyle:"short"}).format(new Date(s));
 return <section className="opal-cms-stack opal-inbox">
  <div className="opal-cms-note">رسائل التواصل وتقييمات الضيوف محفوظة بشكل خاص. تغيير الحالة يتم مباشرةً ولا يتطلب نشر الموقع. التقييمات لا تُنشر تلقائيًا.</div>
  <div className="opal-inbox-tabs" role="group" aria-label="نوع الرسالة">
   <button type="button" aria-pressed={kind==="contact"} onClick={()=>{setKind("contact");setOffset(0);setSelected(null);}}>رسائل التواصل · {counts("contact")} جديدة</button>
   <button type="button" aria-pressed={kind==="review"} onClick={()=>{setKind("review");setOffset(0);setSelected(null);}}>تقييمات الضيوف · {counts("review")} جديدة</button>
  </div>
  <div className="opal-inbox-filters"><label>بحث<input type="search" maxLength={100} value={search} placeholder="الاسم أو البريد أو النص" onChange={e=>{setSearch(e.target.value);setOffset(0);setSelected(null);}}/></label><label>الحالة<select value={status} onChange={e=>{setStatus(e.target.value as InboxStatus|"all");setOffset(0);setSelected(null);}}><option value="all">الكل</option>{Object.entries(labels).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label><button type="button" className="opal-cms-outline" onClick={()=>setVersion(v=>v+1)}>تحديث</button></div>
  {error&&<p role="alert" className="opal-cms-alert">{error}</p>}
  {!current&&!error&&<p role="status">جارٍ تحميل الرسائل…</p>}
  {current&&<div className="opal-inbox-grid">
   <div className="opal-inbox-list"><p>{current.total} نتيجة</p>{current.entries.length===0&&<p>لا توجد رسائل مطابقة.</p>}
    {current.entries.map(e=><button type="button" key={e.id} aria-pressed={selected===e.id} onClick={()=>{setSelected(e.id);if(e.status==="new"&&status!=="new"&&!lock.current)void update(e.id,"read");}}><strong>{e.data.name}</strong><span>{e.data.kind==="contact"?subjects[e.data.subject]:e.data.rating+" / 10"}</span><small>{labels[e.status]} · {date(e.createdAt)}</small></button>)}
    <div className="opal-inbox-pagination"><button disabled={offset===0} onClick={()=>{setOffset(v=>Math.max(0,v-25));setSelected(null);}}>السابق</button><button disabled={offset+25>=current.total} onClick={()=>{setOffset(v=>v+25);setSelected(null);}}>التالي</button></div>
   </div>
   <article className="opal-cms-editor-card opal-inbox-detail">{active?<><h2>{active.data.name}</h2><p dir="auto">{active.data.email}</p><small>{date(active.createdAt)} · {active.data.locale.toUpperCase()}</small>
    {active.data.kind==="contact"?<><h3>{subjects[active.data.subject]}</h3><p dir="auto">{active.data.message}</p></>:<><h3>{active.data.rating} / 10</h3><p>موعد الزيارة: {active.data.visitMonth||"غير محدد"}</p><h3>التجربة</h3><p dir="auto">{active.data.story}</p><h3>الإيجابيات</h3><p dir="auto">{active.data.pros||"—"}</p><h3>السلبيات</h3><p dir="auto">{active.data.cons||"—"}</p></>}
    <div className="opal-inbox-state" role="group" aria-label="حالة الرسالة"><p>الحالة الحالية: <strong data-inbox-status={active.status}>{labels[active.status]}</strong></p><div className="opal-inbox-tabs">{Object.entries(labels).map(([id,name])=><button key={id} type="button" disabled={busy||id===active.status} aria-pressed={id===active.status} data-inbox-set-status={id} onClick={()=>void update(active.id,id as InboxStatus)}>{name}</button>)}</div></div>
    </>:<p>اختر رسالة لعرض التفاصيل.</p>}</article>
  </div>}
 </section>;
}
