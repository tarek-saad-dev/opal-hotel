/** Presentation only; event sales and payment remain controlled by the API. */
export function getEventCountdown(startsAt:string|null,now:number){
  if(!startsAt||!Number.isFinite(now))return null;
  const end=Date.parse(startsAt);
  if(!Number.isFinite(end)||end<=now)return null;
  const total=Math.ceil((end-now)/1000);
  return {days:Math.floor(total/86400),hours:Math.floor(total/3600)%24,minutes:Math.floor(total/60)%60,seconds:total%60};
}
