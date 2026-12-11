import Image from "next/image";
import { BRAND_ART, BRAND_CONFIG } from "@/config/brand";

export function BrandMark({ className = "h-10 w-10", label = "" }: { className?: string; label?: string }) {
  return <Image src={BRAND_ART.mark} width={116} height={153} alt={label} unoptimized className={`shrink-0 object-contain ${className}`} />;
}

export function BrandSignature() {
  return <span className="inline-flex items-center gap-3 text-left text-[#184737]">
    <BrandMark className="h-14 w-11" />
    <span><span className="block font-serif text-2xl font-semibold leading-tight tracking-tight">{BRAND_CONFIG.shortName}</span>
      <span className="mt-1 block text-[9px] font-bold uppercase tracking-[.23em] text-[#786034]">Addis Ababa · Ethiopia</span></span>
  </span>;
}
