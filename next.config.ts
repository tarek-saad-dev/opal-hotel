import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async headers(){
    const privateHeaders=[{key:"Cache-Control",value:"private, no-store"},{key:"X-Robots-Tag",value:"noindex, nofollow"},{key:"Referrer-Policy",value:"no-referrer"}];
    return ["/events/preview/:scope","/:locale(en|ar)/events/preview/:scope","/:locale(en|ar)/booking/status","/:locale(en|ar)/booking/return"].map(source=>({source,headers:privateHeaders}));
  },
  // Until hotel-owned image assets are supplied, reference photos are used
  // as remote image URLs for internal visual baselining only.
};

export default nextConfig;
