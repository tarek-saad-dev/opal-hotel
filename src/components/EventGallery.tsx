"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Images, Maximize2, X } from "./EventIcons";

export function EventGallery({images,ar,preview}:{images:string[];ar:boolean;preview:boolean}){
  const dialog=useRef<HTMLDialogElement>(null);
  const opener=useRef<HTMLButtonElement|null>(null);
  const closeButton=useRef<HTMLButtonElement>(null);
  const start=useRef<{x:number;y:number}|null>(null);
  const [index,setIndex]=useState(0);
  const [open,setOpen]=useState(false);
  const [failed,setFailed]=useState(false);
  const count=images.length;
  const label=(n:number)=>ar?`الصورة ${n+1} من ${count}`:`Photo ${n+1} of ${count}`;
  const select=(n:number)=>{setFailed(false);setIndex((n+count)%count);};
  const show=(n:number,button:HTMLButtonElement)=>{opener.current=button;select(n);if(dialog.current&&!dialog.current.open){dialog.current.showModal();setOpen(true);}};
  useEffect(()=>{if(open)closeButton.current?.focus();},[open]);
  const close=()=>{dialog.current?.close();};
  const closed=()=>{setOpen(false);opener.current?.focus({preventScroll:true});};
  useEffect(()=>{if(!open)return;const previous=document.body.style.overflow;document.body.style.overflow="hidden";return()=>{document.body.style.overflow=previous;};},[open]);
  const gridClass=`event-gallery-grid event-gallery-grid--${count===1?"single":count===2?"pair":"editorial"}`;
  return <>
    {!preview&&<p className="event-gallery-hint">{ar?"اضغط على أي صورة لعرضها بالحجم الكامل":"Select a photo to view it in full screen"}</p>}
    <div className={gridClass}>{images.map((src,n)=><figure data-event-reveal key={n} className="event-gallery-frame">
      {preview?<img src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer"/>:<button type="button" className="event-gallery-open" aria-label={ar?`عرض ${label(n)}`:`View ${label(n)}`} onClick={e=>show(n,e.currentTarget)}><img src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer"/><span className="event-gallery-expand" aria-hidden="true"><Maximize2 size={19}/></span></button>}
      <span aria-hidden="true" className="event-gallery-index"><Images size={13}/>{String(n+1).padStart(2,"0")}</span>
    </figure>)}</div>
    {!preview&&<dialog ref={dialog} className="event-gallery-dialog" aria-label={ar?"معرض صور الفعالية":"Event photo gallery"} onClose={closed} onKeyDown={e=>{if(count<2)return;if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();select(index+((e.key==="ArrowRight")!==ar?1:-1));}else if(e.key==="Home"||e.key==="End"){e.preventDefault();select(e.key==="Home"?0:count-1);}}}>
      {open&&<div className="event-gallery-viewer"><header className="event-gallery-toolbar"><span>OPAL POOLSIDE · {ar?"معرض الفعالية":"EVENT GALLERY"}</span><p role="status" aria-atomic="true">{label(index)}</p><button ref={closeButton} type="button" aria-label={ar?"إغلاق المعرض":"Close gallery"} onClick={close}><X size={23}/></button></header>
      <div className="event-gallery-stage" onTouchStart={e=>{start.current={x:e.touches[0].clientX,y:e.touches[0].clientY};}} onTouchCancel={()=>{start.current=null;}} onTouchEnd={e=>{const p=start.current;start.current=null;if(!p||count<2)return;const dx=e.changedTouches[0].clientX-p.x,dy=e.changedTouches[0].clientY-p.y;if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*1.4)select(index+((dx<0)!==ar?1:-1));}}>
        {count>1&&<button className="event-gallery-prev" type="button" aria-label={ar?"الصورة السابقة":"Previous photo"} onClick={()=>select(index-1)}><ArrowLeft size={24} className="event-icon-rtl"/></button>}
        {failed?<p role="status">{ar?"تعذر تحميل الصورة":"Photo could not be loaded"}</p>:<img key={index} src={images[index]} alt={label(index)} referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>}
        {count>1&&<button className="event-gallery-next" type="button" aria-label={ar?"الصورة التالية":"Next photo"} onClick={()=>select(index+1)}><ArrowRight size={24} className="event-icon-rtl"/></button>}
      </div>
      {count>1&&<div className="event-gallery-thumbnails">{images.map((src,n)=><button type="button" key={n} aria-label={label(n)} aria-current={n===index?"true":undefined} onClick={()=>select(n)}><img src={src} alt="" loading="lazy" referrerPolicy="no-referrer"/></button>)}</div>}</div>}
    </dialog>}
  </>;
}
