"use client";
import {useEffect,useState} from "react";
import {cairoToday} from "./date-range";

/** Refresh the Cairo date on resume and across midnight without a per-second render. */
export function useBookingToday(){
 const [today,setToday]=useState("");
 useEffect(()=>{
  const refresh=()=>setToday(cairoToday());
  refresh();
  const timer=window.setInterval(refresh,60000);
  window.addEventListener("focus",refresh);
  document.addEventListener("visibilitychange",refresh);
  return()=>{window.clearInterval(timer);window.removeEventListener("focus",refresh);document.removeEventListener("visibilitychange",refresh);};
 },[]);
 return today;
}
