import type { Metadata } from "next";
import "./globals.css";
import { Inter, Playfair_Display } from "next/font/google";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { LanguageProvider } from "@/context/LanguageContext";
import { CurrencyProvider } from "@/components/CurrencyContext";
import { CartProvider } from "@/context/CartContext";
import CartDrawer from "@/components/CartDrawer";
import PublicMobileNav from "@/components/PublicMobileNav";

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
        url: "/images/arenguade-banner.jpg",
        width: 1024,
        height: 572,
        alt: "Arenguade Artisanal Kraft Packaging & Craft Academy",
      },
    ],
  },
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
      <body className="min-h-full flex flex-col font-sans text-stone-900 bg-[#F9F6F0] overflow-x-hidden max-w-full w-full">
        <LanguageProvider>
          <CurrencyProvider>
            <CartProvider>
              <Navbar />
              <CartDrawer />
              <PublicMobileNav />
              <main className="flex-1 w-full max-w-full min-w-0 overflow-x-hidden">{children}</main>
              <Footer />
            </CartProvider>
          </CurrencyProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
