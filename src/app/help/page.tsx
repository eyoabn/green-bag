"use client";

import Link from "next/link";
import {
  BookOpen,
  Palette,
  Mail,
  ShieldCheck,
  Sparkles,
  ArrowRight,
  Lock,
  Eye,
} from "lucide-react";
import { useLanguage, type Language } from "@/context/LanguageContext";
import HelpAssistant from "@/components/HelpAssistant";

const STEPS: Record<Language, Array<{ title: string; desc: string; href: string; cta: string }>> = {
  en: [
    {
      title: "1. Browse the Showcase Catalog",
      desc: "Explore packaging we manufactured for partner brands. These are showcase examples—not sold off-the-shelf—so click 'Customize Similar' on any piece to start your own.",
      href: "/products",
      cta: "Explore Showcase",
    },
    {
      title: "2. Configure in Design Studio",
      desc: "Choose Paper Bag, Corrugated Box, or Safety Box; select dimensions, GSM thickness, paper color, handle style, and finishes, or upload your print-ready artwork.",
      href: "/design-submission",
      cta: "Open Design Studio",
    },
    {
      title: "3. Receive Quote & Email Tracking Links",
      desc: "Our factory engineers review your brief and send a quote. Every status change—submission, quote, acceptance, payment verification, and production—sends an email with a direct tracking link.",
      href: "/dashboard/orders",
      cta: "Track Orders",
    },
    {
      title: "4. Manage Profile & Password",
      desc: "Keep your phone number, delivery details, and password up to date in your Profile settings.",
      href: "/profile",
      cta: "Profile & Security",
    },
  ],
  am: [
    {
      title: "1. የማሸጊያ ሾውኬዝን ይመልከቱ",
      desc: "ለተለያዩ ድርጅቶች በስማቸው የተሰሩ የማሳያ ናሙናዎችን ይመልከቱ። በቀጥታ ስለማይሸጡ 'ተመሳሳይ ይዘዙ' የሚለውን በመጫን በራስዎ ብራንድ ይጀምሩ።",
      href: "/products",
      cta: "ሾውኬዝ ይመልከቱ",
    },
    {
      title: "2. ዲዛይን ስቱዲዮ ውስጥ ይቅረጹ",
      desc: "የወረቀት ቦርሳ፣ ካርቶን ወይም የደህንነት ሳጥን ይምረጡ፤ መጠን፣ GSM፣ ቀለም፣ የእጅ መያዣ እና ማተሚያ ይምረጡ ወይም አርትዎርክ ይጫኑ።",
      href: "/design-submission",
      cta: "ዲዛይን ስቱዲዮ",
    },
    {
      title: "3. ዋጋ እና የኢሜይል መከታተያ ያግኙ",
      desc: "መሃንዲሶቻችን ዲዛይንዎን ገምግመው ዋጋ ይልካሉ። ማንኛውም የትዕዛዝ ለውጥ ሲኖር ቀጥታ መከታተያ ሊንክ ያለው ኢሜይል ለእርስዎም ለአስተዳዳሪውም ይላካል።",
      href: "/dashboard/orders",
      cta: "ትዕዛዝ ተከታተል",
    },
    {
      title: "4. መገለጫ እና የይለፍ ቃል ያስተካክሉ",
      desc: "ስልክ ቁጥርዎን፣ መረጃዎን እና የይለፍ ቃልዎን በመገለጫ ገጽዎ ላይ በቀላሉ ይቀይሩ።",
      href: "/profile",
      cta: "መገለጫ እና ደህንነት",
    },
  ],
  om: [
    {
      title: "1. Agarsiisa Kaataaloogii Ilaali",
      desc: "Paakeejingii dhaabbilee biroof hojjetaman ilaalaa. Kallattiin waan hin gurguramneef 'Kan Fakkaatu Ajaji' tuquun kan keessan jalqabaa.",
      href: "/products",
      cta: "Agarsiisa Ilaali",
    },
    {
      title: "2. Istudiyoo Dizaayinii Fayyadami",
      desc: "Boorsaa waraqaa, saanduqa kaartoonii ykn saanduqa nageenyaa filadhaa; safartuu, GSM, halluu fi maxxansa qopheessaa.",
      href: "/design-submission",
      cta: "Istudiyoo Bani",
    },
    {
      title: "3. Gatii fi Hordoffii Imeeyilii Argadhu",
      desc: "Injiinaroonni keenya ergaa keessan ilaalanii gatii ergu. Jijjiirama ajajaa hunda irratti liinkii hordoffii waliin imeeyiliin isiniif ergama.",
      href: "/dashboard/orders",
      cta: "Ajaja Hordofi",
    },
    {
      title: "4. Piroofaayilii fi Jecha Darbii Bulchi",
      desc: "Lakkoofsa bilbilaa fi jecha darbii keessan fuula Piroofaayilii irratti yeroo barbaaddan jijjiiraa.",
      href: "/profile",
      cta: "Piroofaayilii Bani",
    },
  ],
};

export default function HelpPage() {
  const { t, lang } = useLanguage();
  const icons = [Eye, Palette, Mail, Lock];

  return (
    <div className="min-h-screen bg-[#FAF7F2] pt-28 pb-24 px-4 sm:px-8">
      <div className="max-w-6xl mx-auto space-y-12">
        {/* Header */}
        <div className="max-w-3xl">
          <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#1E3B2E]/10 text-[#1E3B2E] text-xs font-bold uppercase tracking-wider mb-3">
            <Sparkles size={14} className="text-[#8C4B31]" />
            <span>{t.nav_help}</span>
          </span>
          <h1 className="font-serif text-3xl sm:text-5xl font-bold text-stone-900 leading-tight">
            {t.help_title}
          </h1>
          <p className="mt-3 text-sm sm:text-base text-stone-600 leading-relaxed">
            {t.help_subtitle}
          </p>
        </div>

        {/* Two-column layout: Step-by-step Guide + Embedded AI Assistant */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {STEPS[lang].map((step, idx) => {
              const Icon = icons[idx] || BookOpen;
              return (
                <div
                  key={step.title}
                  className="bg-white rounded-3xl border border-stone-200 p-6 shadow-xs flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="w-10 h-10 rounded-2xl bg-[#1E3B2E]/10 text-[#1E3B2E] flex items-center justify-center mb-4">
                      <Icon size={20} />
                    </div>
                    <h2 className="font-serif text-lg font-bold text-stone-900 mb-2">
                      {step.title}
                    </h2>
                    <p className="text-xs text-stone-600 leading-relaxed">{step.desc}</p>
                  </div>
                  <Link
                    href={step.href}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-[#8C4B31] hover:text-[#1E3B2E] transition-colors"
                  >
                    <span>{step.cta}</span>
                    <ArrowRight size={13} />
                  </Link>
                </div>
              );
            })}

            <div className="sm:col-span-2 bg-[#1E3B2E] text-white rounded-3xl p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <ShieldCheck size={22} className="text-[#E0B382] shrink-0 mt-0.5" />
                <div>
                  <h3 className="font-serif text-base font-bold">
                    {t.academy_badge}
                  </h3>
                  <p className="text-xs text-emerald-100/80 mt-0.5">
                    {t.academy_subheading}
                  </p>
                </div>
              </div>
              <Link
                href="/learn/schedule"
                className="shrink-0 px-5 py-2.5 rounded-full bg-[#8C4B31] hover:bg-[#A3593B] text-white text-xs font-bold transition-colors"
              >
                {t.nav_workshops}
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5">
            <HelpAssistant embedded />
          </div>
        </div>
      </div>
    </div>
  );
}
