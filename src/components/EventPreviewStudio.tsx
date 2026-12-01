import {makeOpalApi,OpalApiError,type OpalLocale,type EventPreviewScope} from "@/lib/opal-api";
import {poolsideConfig} from "@/lib/poolside-config";
import {announcementView} from "@/lib/event-announcement";
import {EventAnnouncementView} from "./EventAnnouncement";
import {EventLandingExperience} from "./EventLandingExperience";
import styles from "./event-landing.module.css";
export async function EventPreviewStudio({locale,scope,token}:{locale:OpalLocale;scope:EventPreviewScope;token:string}){
 const ar=locale==="ar",t=(en:string,a:string)=>ar?a:en;
 const origin=poolsideConfig().origin;
 const fail=(message:string)=><main className={styles.page}><section className={styles.panel}><h1>{t("Private event preview","معاينة فعالية خاصة")}</h1><p role="alert">{message}</p></section></main>;
 if(!token||token.length>4096||/[\x00-\x20\x7f]/.test(token))return fail(t("A valid preview link is required.","يلزم رابط معاينة صالح."));
 if(!origin)return fail(t("Preview is temporarily unavailable.","المعاينة غير متاحة مؤقتًا."));
 const api=makeOpalApi(origin,locale);
 try{
  let view;
  if(scope==="landing"){
   const data=await api.eventLandingPreview(token);
   if(!data||data.is_preview!==true||data.preview_scope!==scope||data.purchase_enabled!==false||data.public_sales_enabled!==false||!Array.isArray(data.packages)||data.packages.some(p=>p.is_purchasable!==false))return fail(t("Invalid preview response.","استجابة المعاينة غير صالحة."));
   view=<EventLandingExperience locale={locale} slug={data.slug} origin={origin} bookingEnabled={false} previewData={data}/>;
  }else{
   const data=await api.eventAnnouncementPreview(scope,token);
   if(!data||data.is_preview!==true||data.preview_scope!==scope||data.type!==scope)return fail(t("Invalid preview response.","استجابة المعاينة غير صالحة."));
   const result=announcementView({...data,title_en:data.title_en??"Untitled draft",title_ar:data.title_ar??"مسودة بدون عنوان"},locale,origin);
   if(!result)return fail(t("Announcement preview is unavailable.","معاينة الإعلان غير متاحة."));
   view=<EventAnnouncementView locale={locale} view={result} preview/>;
  }
  return <><aside className={styles.previewNotice} role="status"><strong>{t("PRIVATE PREVIEW","معاينة خاصة")}</strong><span>{t("Draft content · booking and payment disabled","محتوى غير منشور · الحجز والدفع معطلان")}</span></aside>{view}</>;
 }catch(e){
  const status=e instanceof OpalApiError?e.status:0;
  return fail(status===401||status===403?t("This preview link is invalid or expired. Request a new link from the event administrator.","رابط المعاينة غير صالح أو انتهت صلاحيته. اطلب رابطًا جديدًا من مسؤول الفعاليات."):status===422?t("This preview scope is not available for the current event configuration.","نوع المعاينة غير متاح لإعدادات الفعالية الحالية."):t("Preview could not be loaded.","تعذر تحميل المعاينة."));
 }
}
