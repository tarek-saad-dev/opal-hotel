"use client";
import {useState} from "react";
import {visualImagePath} from "@/lib/cms-media";

export function CatalogPhoto({src,alt,thumbnail=false,sizes="(max-width: 760px) 92vw, 33vw"}:{src:string;alt:string;thumbnail?:boolean;sizes?:string}){
 const [fallback,setFallback]=useState(false);
 const [failed,setFailed]=useState(false);
 const optimized=visualImagePath(src)&&!fallback&&!failed;
 const url=optimized?src+"?w=480":failed?"/media/brand-panel.svg":src;
 return <img src={url} srcSet={optimized&&!thumbnail?src+"?w=480 480w, "+src+"?w=960 960w":undefined}
  sizes={optimized&&!thumbnail?sizes:undefined}
  alt={failed?"":alt} width={640} height={400} loading="lazy" decoding="async"
  data-catalog-photo data-photo-fallback={failed?"true":undefined}
  onError={()=>{if(optimized)setFallback(true);else if(!failed)setFailed(true);}}/>;
}
