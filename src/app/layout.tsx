import type { Metadata } from "next";
import { HOTEL_MARK_SRC, HOTEL_FAVICON_PNG, HOTEL_APPLE_ICON } from "@/lib/brand-assets";
import "./official-brand.css";
import "./globals.css";
import "./premium.css";
import "./premium-sections.css";
import "./premium-closing.css";
import "./visual-polish.css";
import "./hero-video.css";
import "./mobile-navigation.css";
import "./route-polish.css";
import "./section-rhythm.css";
import "./overview-video.css";
import "./date-picker.css";
import "./route-loading-motion.css";
import "./event-invitation.css";
import "./homepage-motion.css";
import "./kinetic-typography.css";
import { RouteLoadingProvider } from "@/components/RouteLoadingProvider";

export const metadata: Metadata = {
  title: { default: "Opal Poolside", template: "%s | Opal Poolside" },
  description: "Explore Opal Poolside, its amenities, location, and photographs.",
  icons: {
    icon: [{ url: HOTEL_FAVICON_PNG, sizes: "32x32", type: "image/png" }, { url: HOTEL_MARK_SRC, sizes: "any", type: "image/svg+xml" }],
    apple: [{ url: HOTEL_APPLE_ICON, sizes: "180x180", type: "image/png" }],
  },
  robots: { index: false, follow: false }, // Turn on only after content, ownership and booking verification.
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" suppressHydrationWarning><head>
    <link rel="preconnect" href="https://fonts.googleapis.com"/>
    <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous"/>
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,500;0,600;1,400;1,500&family=DM+Sans:wght@400;450;500;550;600;700&family=Cairo:wght@400;500;600;700&display=swap"/>
  </head><body><RouteLoadingProvider>{children}</RouteLoadingProvider></body></html>;
}
