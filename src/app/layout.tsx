import type { Metadata } from "next";
import "./globals.css";
import { Inter, Playfair_Display } from "next/font/google";
import SiteFrame from "@/components/SiteFrame";
import AuthHashHandler from "@/components/AuthHashHandler";
import { BRAND_ART } from "@/config/brand";
import { LanguageProvider } from "@/context/LanguageContext";
import { CurrencyProvider } from "@/components/CurrencyContext";
import { CartProvider } from "@/context/CartContext";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
  preload: false,
});

const playfair = Playfair_Display({
  subsets: ["latin"],
  variable: "--font-playfair",
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://arenguadepaper.com"),
  title: "Green Packaging Ethiopia — Custom Packaging & Craft Academy",
  description:
    "Addis Ababa's premier manufacturer of 100% biodegradable artisan kraft bags and vocational paper-making academy. Browse our portfolio and commission your own custom packaging.",
  keywords:
    "Ethiopian packaging, kraft bags, paper bags, Addis Ababa, sustainable packaging, custom printing, eco packaging, craft academy",
  icons: {
    icon: [
      { url: "/favicon.ico" },
      { url: "/icon.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
  openGraph: {
    title: "Green Packaging Ethiopia — Custom Packaging & Craft Academy",
    description:
      "100% biodegradable artisan kraft bags manufactured in Addis Ababa. Custom branding, wholesale orders.",
    type: "website",
    locale: "en_ET",
    images: [
      {
        url: BRAND_ART.share,
        width: 1200,
        height: 630,
        alt: BRAND_ART.bannerAlt,
      },
    ],
  },
  twitter: { card: "summary_large_image", images: [{ url: BRAND_ART.share, alt: BRAND_ART.bannerAlt }] },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`h-full antialiased overflow-x-hidden max-w-full ${inter.variable} ${playfair.variable}`}
    >
      <head>
        {/* Synchronous inline script — runs before React hydration.
            Intercepts Supabase implicit-flow recovery hash fragments
            (e.g. /#access_token=...&type=recovery) on any page and
            immediately hard-redirects to /reset-password so the user
            never sees a flash of the wrong page. */}
        <script dangerouslySetInnerHTML={{ __html: `
(function(){
  try {
    var h = window.location.hash;
    if (!h || h === '#') return;
    var p = new URLSearchParams(h.slice(1));
    var type = p.get('type');
    var token = p.get('access_token');
    var tokenType = p.get('token_type');
    var isRecovery = type === 'recovery' || (token && (tokenType === 'bearer' || p.has('refresh_token')));
    if (isRecovery && window.location.pathname !== '/reset-password') {
      var t = new URL('/reset-password', window.location.origin);
      p.forEach(function(v,k){ t.searchParams.set(k,v); });
      window.location.replace(t.toString());
    }
  } catch(e) {}
})();
        `.trim() }} />
      </head>
      <body className="min-h-full flex flex-col font-sans text-stone-900 bg-[#F9F6F0] overflow-x-hidden max-w-full w-full">
        <LanguageProvider>
          <CurrencyProvider>
            <CartProvider>
              <AuthHashHandler />
              <SiteFrame>{children}</SiteFrame>
            </CartProvider>
          </CurrencyProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
