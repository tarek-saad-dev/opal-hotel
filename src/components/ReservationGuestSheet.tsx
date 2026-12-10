"use client";
import {createPortal} from "react-dom";
import {useId,useLayoutEffect,useRef,useState} from "react";

type GuestRow={key:number;label:string;detail?:string;guests:number;max?:number};
type Props={ar:boolean;rows:GuestRow[];disabled?:boolean;onApply:(values:Record<number,number>)=>void};

function valid(value:number,max?:number){
 return Number.isSafeInteger(value)&&value>=1&&value<=(max??Number.MAX_SAFE_INTEGER);
}
export function ReservationGuestSheet({ar,rows,disabled,onApply}:Props){
 const t=(en:string,a:string)=>ar?a:en;
 const [draft,setDraft]=useState<Record<number,number>|null>(null);
 const dialog=useRef<HTMLDialogElement>(null),trigger=useRef<HTMLButtonElement>(null),closeButton=useRef<HTMLButtonElement>(null);
 const titleId=useId(),dialogId=useId();
 const open=draft!==null;
 useLayoutEffect(()=>{
  if(!open)return;
  const el=dialog.current;if(!el)return;
  const previous=document.body.style.overflow;
  el.showModal();document.body.style.overflow="hidden";closeButton.current?.focus({preventScroll:true});
  return()=>{if(el.open)el.close();document.body.style.overflow=previous;trigger.current?.focus({preventScroll:true});};
 },[open]);
 const total=rows.reduce((sum,row)=>sum+(draft?.[row.key]??row.guests),0);
 const canApply=!!draft&&!disabled&&rows.length>0&&Number.isSafeInteger(total)&&rows.every(row=>valid(draft[row.key],row.max));
 function update(key:number,value:number){setDraft(old=>old?{...old,[key]:value}:old);}
 function close(){setDraft(null);}
 return <>
 <button ref={trigger} type="button" className="opal-book-back opal-res-guest-trigger" disabled={disabled||!rows.length} aria-haspopup="dialog" aria-expanded={open} aria-controls={open?dialogId:undefined} onClick={()=>setDraft(Object.fromEntries(rows.map(row=>[row.key,row.guests])))}>{t("Manage guests","تعديل الضيوف")}<span aria-hidden="true">↗</span></button>
 {open&&createPortal(<dialog ref={dialog} id={dialogId} className="opal-guest-sheet" aria-labelledby={titleId} dir={ar?"rtl":"ltr"} lang={ar?"ar":"en"} onCancel={event=>{event.preventDefault();close();}} onClick={event=>{
  if(event.target!==event.currentTarget)return;
  const rect=event.currentTarget.getBoundingClientRect();
  if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)close();
 }} onKeyDown={event=>{if(event.key==="Enter"&&(event.target as HTMLElement).tagName==="INPUT"){event.preventDefault();}}}>
 <div className="opal-guest-sheet-head"><div><span>OPAL POOLSIDE</span><h2 id={titleId}>{t("Make room for everyone.","مساحة لكل ضيوفك")}</h2><p>{t("Adjust your party before continuing.","عدّل عدد الضيوف قبل المتابعة.")}</p></div><button ref={closeButton} className="opal-guest-sheet-close" type="button" aria-label={t("Cancel guest changes","إلغاء تعديلات الضيوف")} onClick={close}>×</button></div>
 <div className="opal-guest-sheet-rows">{rows.map(row=>{
  const value=draft[row.key]??0,limit=row.max??Number.MAX_SAFE_INTEGER,id=dialogId+"-"+row.key;
  return <div className="opal-guest-sheet-row" key={row.key}><div><label htmlFor={id}>{row.label}</label>{row.detail&&<small>{row.detail}</small>}{row.max!==undefined&&<small>{t("Capacity","السعة")}: {row.max}</small>}</div><div className="opal-guest-sheet-counter">
   <button type="button" aria-label={t("Decrease","تقليل")+" "+row.label} disabled={!Number.isSafeInteger(value)||value<=1} onClick={()=>update(row.key,value-1)}>−</button>
   <input id={id} type="number" inputMode="numeric" min={1} max={row.max} step={1} value={value===0?"":value} onChange={event=>update(row.key,Number(event.target.value))} aria-invalid={!valid(value,row.max)}/>
   <button type="button" aria-label={t("Increase","زيادة")+" "+row.label} disabled={value>=limit} onClick={()=>update(row.key,valid(value,row.max)?Math.min(limit,value+1):1)}>+</button></div></div>;
 })}</div>
 <div className="opal-guest-sheet-foot"><div className="opal-guest-sheet-total"><span>{t("Total guests","إجمالي الضيوف")}</span><strong dir="ltr" aria-live="polite">{Number.isSafeInteger(total)&&total>=1?total:"—"}</strong></div>
 {!canApply&&<p role="status">{t("Enter a valid guest count for every room or experience.","أدخل عدد ضيوف صالحًا لكل غرفة أو تجربة.")}</p>}
 <button type="button" className="opal-guest-sheet-apply" disabled={!canApply} onClick={()=>{if(canApply){onApply(draft);close();}}}>{t("Apply guest selection","اعتماد عدد الضيوف")}<span aria-hidden="true">↗</span></button></div>
 </dialog>,document.body)}
 </>;
}
