import type { EventAnnouncement,OpalLocale } from "./opal-api";
export function announcementView(value:EventAnnouncement|null,locale:OpalLocale,origin:string){
 if(!value||!["card","banner"].includes(value.type)||typeof value.edition_slug!=="string"||!value.edition_slug.trim())return null;
 const title=locale==="ar"?value.title_ar:value.title_en;
 if(typeof title!=="string"||!title.trim())return null;
 const path=value.landing_path;
 if(typeof path!=="string"||!/^\/(?:en\/|ar\/)?events\/[^/?#\\]+\/?$/.test(path))return null;
 let slug:string;
 try{slug=decodeURIComponent(path.replace(/^\/(?:en\/|ar\/)?events\//,"").replace(/\/$/,""));}catch{return null;}
 if(slug!==value.edition_slug||slug==="."||slug===".."||/[\/\\\u0000-\u001f]/.test(slug))return null;
 let image:string|null=null;
 try{if(value.image_url){const u=new URL(value.image_url);if(u.origin===new URL(origin).origin&&!u.username&&!u.password&&["https:","http:"].includes(u.protocol))image=u.href;}}catch{}
 const description=locale==="ar"?value.description_ar:value.description_en;
 return {type:value.type,title,description:typeof description==="string"?description:null,image,href:"/"+locale+"/events/"+encodeURIComponent(slug)};
}
