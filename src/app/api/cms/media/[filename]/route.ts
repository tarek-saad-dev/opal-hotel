import { NextResponse } from "next/server";
import { getUploadedImage,isPublishedCmsImage } from "@/lib/cms-store";
import { getCmsImageVariant,parseCmsVariantWidth } from "@/lib/cms-image-variant";
import { isCmsAuthenticated } from "@/lib/cms-auth";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(request:Request,{params}:{params:Promise<{filename:string}>}){
  const {filename}=await params;
  const published=await isPublishedCmsImage(filename);
  if(!published&&!await isCmsAuthenticated())return new NextResponse(null,{status:404,headers:{"Cache-Control":"no-store"}});
  const rawWidth=new URL(request.url).searchParams.get("w");
  const width=parseCmsVariantWidth(rawWidth);
  if(rawWidth!==null&&!width)return new NextResponse(null,{status:400,headers:{"Cache-Control":"no-store"}});
  // Never derive or cache a private/draft upload, even for an authenticated owner.
  if(width&&published){
    const variant=await getCmsImageVariant(filename,width);
    if(variant&&await isPublishedCmsImage(filename))return new NextResponse(new Uint8Array(variant),{headers:{
      "Content-Type":"image/webp","Cache-Control":"public, max-age=600","Vary":"Cookie",
      "X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; sandbox"
    }});
    // A bounded processing queue or malformed source may fail; the client can
    // retry the original URL. Do not cache a failed conversion or bypass approval.
    return new NextResponse(null,{status:503,headers:{"Cache-Control":"no-store"}});
  }
  const image=await getUploadedImage(filename);
  if(!image)return new NextResponse(null,{status:404,headers:{"Cache-Control":"no-store"}});
  return new NextResponse(new Uint8Array(image.data),{headers:{
    "Content-Type":image.type,
    "Cache-Control":published?"public, max-age=600":"private, no-store",
    "Vary":"Cookie",
    "X-Content-Type-Options":"nosniff",
    "Content-Security-Policy":"default-src 'none'; sandbox"
  }});
}
