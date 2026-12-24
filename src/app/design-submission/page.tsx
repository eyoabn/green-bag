"use client";

import { useState, useEffect, Suspense, useMemo } from "react";
import Link from "next/link";
import BoxPreview from "@/components/BoxPreview";
import PaperBagPreview from "@/components/PaperBagPreview";
import { useRouter, useSearchParams } from "next/navigation";
import { useLanguage } from "@/context/LanguageContext";
import {
  PRODUCT_TYPES,
  PRODUCT_TYPE_LABELS,
  CORRUGATED_FLUTE_GRADES,
  CORRUGATED_CLOSURE_TYPES,
  SAFETY_BOX_CAPACITIES,
  SAFETY_BOX_QUANTITIES,
  normalizeProductType,
  type ProductType,
} from "@/utils/productTypes";
import { 
  Upload, 
  CheckCircle2, 
  ArrowRight, 
  FileCheck, 
  Sparkles, 
  ArrowLeft,
  PenTool,
  Image as ImageIcon,
  Layers,
  Ruler,
  Scale,
  Palette,
  Clock,
  Check,
  ShieldCheck,
  Package,
  SlidersHorizontal,
  Info,
  RefreshCw,
  Sparkle,
  User,
  Phone,
  MapPin,
  Truck,
  Building2,
  QrCode,
  Weight,
  Copy
} from "lucide-react";
import { uploadFileSafely } from "@/utils/fileUpload";
import { getCurrentUser } from "@/utils/auth";
import StickyBottomBar from "@/components/StickyBottomBar";
import { 
  DEFAULT_DESIGN_PRICING, 
  DEFAULT_STUDIO_CONFIG, 
  DesignPricingConfig,
  StudioConfig,
  SizePresetConfig,
  GsmOptionConfig,
  HandleOptionConfig,
  PrintOptionConfig,
  PaperColorConfig,
  QuantityTierConfig,
  TurnaroundOptionConfig,
  mergeStudioConfig
} from "@/utils/designPricing";

// Type Aliases for Backward Compatibility
export type SizePreset = SizePresetConfig;
export type QuantityOption = QuantityTierConfig;
export type GsmOption = GsmOptionConfig;
export type HandleOption = HandleOptionConfig;
export type PrintOption = PrintOptionConfig;
export type PaperColor = PaperColorConfig;

// Defaults provided as fallbacks
export const SIZE_PRESETS = DEFAULT_STUDIO_CONFIG.presets;
export const QUANTITY_OPTIONS = DEFAULT_STUDIO_CONFIG.quantity_tiers;
export const GSM_OPTIONS = DEFAULT_STUDIO_CONFIG.gsm_options;
export const HANDLE_OPTIONS = DEFAULT_STUDIO_CONFIG.handle_options;
export const PRINT_OPTIONS = DEFAULT_STUDIO_CONFIG.print_options;
export const PAPER_COLORS = DEFAULT_STUDIO_CONFIG.paper_colors;

function GsmVisualCard({
  opt,
  isSelected,
  onSelect,
  pricingConfig,
}: {
  opt: GsmOption;
  isSelected: boolean;
  onSelect: () => void;
  pricingConfig: DesignPricingConfig;
}) {
  const gsmKey = String(opt.value);
  const cfg = pricingConfig.gsm_rates[gsmKey] || DEFAULT_DESIGN_PRICING.gsm_rates[gsmKey];
  const baseCost = cfg ? cfg.baseCost : opt.baseCost;
  const maxKg = cfg?.maxKg ?? 8.5;
  const feel = cfg?.feel ?? opt.description;
  const bestFor = cfg?.bestFor ?? opt.description;

  const layerCount = opt.value === 160 ? 2 : opt.value === 180 ? 3 : opt.value === 220 ? 4 : opt.value === 250 ? 5 : 6;
  const thicknessMm = opt.value === 160 ? "0.18 mm" : opt.value === 180 ? "0.22 mm" : opt.value === 220 ? "0.28 mm" : opt.value === 250 ? "0.35 mm" : "0.42 mm";

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`p-4 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between space-y-3 ${
        isSelected
          ? "border-[#1E3B2E] bg-gradient-to-br from-[#1E3B2E]/5 to-[#8C4B31]/5 ring-2 ring-[#1E3B2E]/30 shadow-sm"
          : "border-stone-200 hover:border-stone-300 bg-white shadow-2xs"
      }`}
    >
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <div className="flex items-center gap-1.5">
            <span className="font-bold text-xs text-stone-900">{opt.label}</span>
            {opt.value === 220 && (
              <span className="text-[9px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">
                Plant Standard
              </span>
            )}
          </div>
          <span className="text-xs font-mono font-bold text-[#8C4B31]">
            {baseCost.toFixed(2)} ETB
          </span>
        </div>

        {/* Visual Fiber Cross-Section Gauge */}
        <div className="p-2.5 bg-[#FAF7F2] rounded-xl border border-stone-200/80 my-2 space-y-1.5">
          <div className="flex items-center justify-between text-[10px]">
            <span className="text-stone-400 uppercase font-bold tracking-wider">Thickness Gauge</span>
            <span className="font-mono font-bold text-stone-700">{thicknessMm} ({layerCount}-Ply)</span>
          </div>
          <div className="space-y-1">
            {Array.from({ length: layerCount }).map((_, i) => (
              <div
                key={i}
                className="h-1 rounded-full transition-all"
                style={{
                  backgroundColor: opt.value >= 250 ? "#8C4B31" : opt.value >= 220 ? "#1E3B2E" : "#C4A57B",
                  opacity: 0.6 + i * 0.08,
                }}
              />
            ))}
          </div>
        </div>

        {/* Tactile & Load Capacity */}
        <div className="space-y-1 text-[11px]">
          <div className="flex items-center gap-1.5 text-stone-700 font-semibold">
            <Weight size={12} className="text-[#8C4B31] shrink-0" />
            <span>Load Rating: <strong>Max {maxKg} kg</strong></span>
          </div>
          <p className="text-stone-500 text-[11px] leading-snug">
            <strong>Feel:</strong> {feel}
          </p>
          <p className="text-stone-500 text-[10px] italic leading-tight pt-0.5">
            <strong>Best For:</strong> {bestFor}
          </p>
        </div>
      </div>

      <div className="pt-2 border-t border-stone-100 flex items-center justify-between text-[10px]">
        <span className="text-stone-400">Tensile Rigidity:</span>
        <div className="flex items-center gap-1">
          {Array.from({ length: 5 }).map((_, idx) => (
            <div
              key={idx}
              className={`w-2.5 h-1.5 rounded-xs ${
                idx < (opt.value === 160 ? 1 : opt.value === 180 ? 2 : opt.value === 220 ? 3 : opt.value === 250 ? 4 : 5)
                  ? "bg-[#1E3B2E]"
                  : "bg-stone-200"
              }`}
            />
          ))}
        </div>
      </div>
    </button>
  );
}

function HandleVisualCard({
  opt,
  isSelected,
  onSelect,
  pricingConfig,
}: {
  opt: HandleOption;
  isSelected: boolean;
  onSelect: () => void;
  pricingConfig: DesignPricingConfig;
}) {
  const cfg = pricingConfig.handle_rates[opt.id] || DEFAULT_DESIGN_PRICING.handle_rates[opt.id];
  const costDelta = cfg ? cfg.costDelta : opt.costDelta;
  const gripFeel = cfg?.gripFeel ?? "Standard grip";
  const maxKg = cfg?.maxKg ?? 8.0;
  const bestFor = cfg?.bestFor ?? opt.description;

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`p-4 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between space-y-3 ${
        isSelected
          ? "border-[#1E3B2E] bg-gradient-to-br from-[#1E3B2E]/5 to-[#8C4B31]/5 ring-2 ring-[#1E3B2E]/30 shadow-sm"
          : "border-stone-200 hover:border-stone-300 bg-white shadow-2xs"
      }`}
    >
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <span className="font-bold text-xs text-stone-900">{opt.name}</span>
          <span
            className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full ${
              costDelta > 0
                ? "bg-amber-100 text-[#8C4B31]"
                : costDelta < 0
                ? "bg-emerald-100 text-emerald-800"
                : "bg-stone-100 text-stone-600"
            }`}
          >
            {costDelta > 0 ? `+${costDelta.toFixed(2)} ETB` : costDelta < 0 ? `${costDelta.toFixed(2)} ETB` : "Included (0 ETB)"}
          </span>
        </div>

        {/* Architectural SVG Diagram */}
        <div className="h-16 w-full rounded-xl bg-[#FAF7F2] border border-stone-200/80 p-2 flex items-center justify-center my-2 overflow-hidden">
          {opt.id === "Twisted Kraft Cord" && (
            <svg viewBox="0 0 100 50" className="w-full h-full" fill="none">
              <rect x="15" y="32" width="70" height="16" rx="2" fill="#E7E5E4" stroke="#A8A29E" strokeWidth="1.2" />
              <rect x="28" y="26" width="10" height="14" rx="1.5" fill="#C4A57B" stroke="#8C4B31" strokeWidth="1" />
              <rect x="62" y="26" width="10" height="14" rx="1.5" fill="#C4A57B" stroke="#8C4B31" strokeWidth="1" />
              <path d="M 33 28 C 33 6, 67 6, 67 28" stroke="#8C4B31" strokeWidth="4" strokeLinecap="round" />
              <path d="M 36 18 L 40 21 M 44 11 L 49 14 M 53 10 L 58 13 M 61 17 L 65 20" stroke="#FFF" strokeWidth="1.2" strokeLinecap="round" />
            </svg>
          )}

          {opt.id === "Woven Cotton Rope" && (
            <svg viewBox="0 0 100 50" className="w-full h-full" fill="none">
              <rect x="15" y="30" width="70" height="18" rx="2" fill="#E7E5E4" stroke="#A8A29E" strokeWidth="1.2" />
              <circle cx="32" cy="38" r="4.5" fill="#FFE082" stroke="#B45309" strokeWidth="1.8" />
              <circle cx="32" cy="38" r="2" fill="#292524" />
              <circle cx="68" cy="38" r="4.5" fill="#FFE082" stroke="#B45309" strokeWidth="1.8" />
              <circle cx="68" cy="38" r="2" fill="#292524" />
              <path d="M 32 38 C 32 6, 68 6, 68 38" stroke="#F5F5F4" strokeWidth="5.5" strokeLinecap="round" />
              <path d="M 32 38 C 32 6, 68 6, 68 38" stroke="#A8A29E" strokeWidth="1.2" strokeDasharray="2 3" />
            </svg>
          )}

          {opt.id === "Flat-Fold Kraft" && (
            <svg viewBox="0 0 100 50" className="w-full h-full" fill="none">
              <rect x="15" y="30" width="70" height="18" rx="2" fill="#E7E5E4" stroke="#A8A29E" strokeWidth="1.2" />
              <path d="M 28 32 L 28 14 C 28 9, 72 9, 72 14 L 72 32" stroke="#C4A57B" strokeWidth="7" strokeLinecap="square" fill="none" />
              <path d="M 28 32 L 28 14 C 28 9, 72 9, 72 14 L 72 32" stroke="#8C4B31" strokeWidth="1" strokeLinecap="square" fill="none" />
              <line x1="22" y1="36" x2="78" y2="36" stroke="#78716C" strokeWidth="1.5" strokeDasharray="3 2" />
            </svg>
          )}

          {opt.id === "Die-Cut Oval Handle" && (
            <svg viewBox="0 0 100 50" className="w-full h-full" fill="none">
              <rect x="15" y="10" width="70" height="38" rx="2" fill="#E7E5E4" stroke="#A8A29E" strokeWidth="1.2" />
              <rect x="32" y="16" width="36" height="14" rx="7" fill="#C4A57B" fillOpacity="0.3" stroke="#8C4B31" strokeWidth="1" strokeDasharray="3 2" />
              <rect x="36" y="19" width="28" height="8" rx="4" fill="#292524" />
            </svg>
          )}

          {opt.id === "Luxury Satin Ribbon" && (
            <svg viewBox="0 0 100 50" className="w-full h-full" fill="none">
              <rect x="15" y="30" width="70" height="18" rx="2" fill="#E7E5E4" stroke="#A8A29E" strokeWidth="1.2" />
              <rect x="29" y="35" width="7" height="2.5" rx="1" fill="#292524" />
              <rect x="64" y="35" width="7" height="2.5" rx="1" fill="#292524" />
              <path d="M 32 35 C 32 8, 68 8, 68 35" stroke="#E0B382" strokeWidth="6.5" strokeLinecap="round" />
              <path d="M 32 35 C 32 8, 68 8, 68 35" stroke="#FFF" strokeWidth="2" strokeOpacity="0.7" strokeDasharray="15 30" strokeLinecap="round" />
            </svg>
          )}

          {opt.id === "No Handles (Fold-Over)" && (
            <svg viewBox="0 0 100 50" className="w-full h-full" fill="none">
              <path d="M 18 20 L 22 16 L 26 20 L 30 16 L 34 20 L 38 16 L 42 20 L 46 16 L 50 20 L 54 16 L 58 20 L 62 16 L 66 20 L 70 16 L 74 20 L 78 16 L 82 20 L 82 46 L 18 46 Z" fill="#E7E5E4" stroke="#A8A29E" strokeWidth="1.2" />
              <line x1="18" y1="26" x2="82" y2="26" stroke="#8C4B31" strokeWidth="1.2" strokeDasharray="4 2" />
              <text x="50" y="37" textAnchor="middle" fill="#8C4B31" fontSize="7" fontWeight="bold">FOLD & SEAL</text>
            </svg>
          )}
        </div>

        {/* Specs breakdown */}
        <div className="space-y-1 text-[11px]">
          <div className="flex items-center gap-1.5 text-stone-700 font-semibold">
            <ShieldCheck size={12} className="text-[#1E3B2E] shrink-0" />
            <span>Capacity: <strong>Up to {maxKg} kg</strong></span>
          </div>
          <p className="text-stone-500 text-[11px] leading-snug">
            <strong>Grip:</strong> {gripFeel}
          </p>
          <p className="text-stone-500 text-[10px] italic leading-tight pt-0.5">
            <strong>Best For:</strong> {bestFor}
          </p>
        </div>
      </div>
    </button>
  );
}

function PrintVisualCard({
  opt,
  isSelected,
  onSelect,
  pricingConfig,
}: {
  opt: PrintOption;
  isSelected: boolean;
  onSelect: () => void;
  pricingConfig: DesignPricingConfig;
}) {
  const cfg = pricingConfig.print_rates[opt.id] || DEFAULT_DESIGN_PRICING.print_rates[opt.id];
  const costDelta = cfg ? cfg.costDelta : opt.costDelta;
  const finishType = cfg?.finishType ?? "Surface application";
  const tactileBadge = cfg?.tactileBadge ?? "Tactile finish";
  const bestFor = cfg?.bestFor ?? opt.description;

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`p-4 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between space-y-3 ${
        isSelected
          ? "border-[#1E3B2E] bg-gradient-to-br from-[#1E3B2E]/5 to-[#8C4B31]/5 ring-2 ring-[#1E3B2E]/30 shadow-sm"
          : "border-stone-200 hover:border-stone-300 bg-white shadow-2xs"
      }`}
    >
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <span className="font-bold text-xs text-stone-900">{opt.name}</span>
          <span
            className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full ${
              costDelta > 0
                ? "bg-amber-100 text-[#8C4B31]"
                : "bg-stone-100 text-stone-600"
            }`}
          >
            {costDelta > 0 ? `+${costDelta.toFixed(2)} ETB` : "Included (0 ETB)"}
          </span>
        </div>

        {/* Realistic Finish Swatch Preview */}
        <div 
          className="h-16 w-full rounded-xl p-2.5 my-2 flex items-center justify-between overflow-hidden relative border border-stone-200/80 shadow-inner"
          style={{
            backgroundColor: opt.id === "Spot UV Gloss Coating" ? "#2B2927" : "#E8DFD1",
          }}
        >
          {opt.id === "1-Color Soy Screenprint" && (
            <div className="flex items-center gap-2.5 w-full">
              <div className="w-10 h-10 rounded-lg bg-stone-900 text-white flex items-center justify-center font-bold text-sm shrink-0 shadow-xs">
                አ
              </div>
              <div className="min-w-0">
                <span className="text-[11px] font-mono font-bold text-stone-900 block truncate">SOY INK CONTRAST</span>
                <span className="text-[9px] text-stone-600 block">Matte Natural Eco-Pigment</span>
              </div>
            </div>
          )}

          {opt.id === "2-Color Traditional Tibeb" && (
            <div className="flex items-center gap-2.5 w-full">
              <div className="w-10 h-10 rounded-lg flex flex-col justify-around p-1 border border-amber-600/40 bg-[#FAF7F2] shrink-0">
                <div className="h-1.5 w-full bg-gradient-to-r from-emerald-700 via-amber-500 to-emerald-700 rounded-xs" />
                <div className="h-1.5 w-full bg-gradient-to-r from-amber-500 via-red-600 to-amber-500 rounded-xs" />
                <div className="h-1.5 w-full bg-gradient-to-r from-emerald-700 via-amber-500 to-emerald-700 rounded-xs" />
              </div>
              <div className="min-w-0">
                <span className="text-[11px] font-bold text-stone-900 block truncate">ETHIOPIAN TIBEB BORDER</span>
                <span className="text-[9px] text-emerald-800 font-semibold block">Dual-Pigment Cultural Accent</span>
              </div>
            </div>
          )}

          {opt.id === "Full-Color Process (CMYK)" && (
            <div className="flex items-center gap-2.5 w-full">
              <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-cyan-400 via-fuchsia-500 to-yellow-400 p-0.5 flex items-center justify-center shrink-0 shadow-xs">
                <div className="w-full h-full bg-white/20 backdrop-blur-xs rounded-md flex items-center justify-center text-[10px] font-extrabold text-white">
                  CMYK
                </div>
              </div>
              <div className="min-w-0">
                <span className="text-[11px] font-bold text-stone-900 block truncate">FULL PROCESS CMYK</span>
                <span className="text-[9px] text-stone-600 block">Photographic Vivid Resolution</span>
              </div>
            </div>
          )}

          {opt.id === "Gold / Copper Foil Stamping" && (
            <div className="flex items-center gap-2.5 w-full">
              <div
                className="w-10 h-10 rounded-lg flex items-center justify-center text-amber-950 font-black text-sm shrink-0 shadow-md border border-amber-300"
                style={{
                  background: "linear-gradient(135deg, #FFE082 0%, #FFB300 50%, #FFF9C4 70%, #FF8F00 100%)",
                }}
              >
                ★
              </div>
              <div className="min-w-0">
                <span className="text-[11px] font-bold text-amber-950 block truncate">MIRROR GOLD FOIL</span>
                <span className="text-[9px] text-amber-800 font-semibold block">Heat-Stamped Reflective Metal</span>
              </div>
            </div>
          )}

          {opt.id === "Debossed / Embossed 3D Logo" && (
            <div className="flex items-center gap-2.5 w-full">
              <div className="w-10 h-10 rounded-lg bg-[#DCD2C2] border-t-2 border-l-2 border-stone-400/60 border-b-2 border-r-2 border-white/80 shadow-inner flex items-center justify-center font-bold text-stone-600 text-sm shrink-0">
                3D
              </div>
              <div className="min-w-0">
                <span className="text-[11px] font-bold text-stone-800 block truncate">HYDRAULIC RELIEF</span>
                <span className="text-[9px] text-stone-600 block">Blind Tactile Impression (Zero Ink)</span>
              </div>
            </div>
          )}

          {opt.id === "Spot UV Gloss Coating" && (
            <div className="flex items-center gap-2.5 w-full">
              <div className="w-10 h-10 rounded-lg bg-stone-900 border border-stone-700 flex items-center justify-center relative overflow-hidden shrink-0">
                <div 
                  className="w-6 h-6 rounded-md bg-stone-700 flex items-center justify-center text-[10px] font-bold text-white shadow-lg"
                  style={{
                    background: "linear-gradient(135deg, rgba(255,255,255,0.4) 0%, rgba(255,255,255,0.05) 100%)",
                  }}
                >
                  UV
                </div>
              </div>
              <div className="min-w-0">
                <span className="text-[11px] font-bold text-stone-100 block truncate">SPOT UV HIGH-GLOSS</span>
                <span className="text-[9px] text-stone-300 block">Clear Liquid Contrast Lacquer</span>
              </div>
            </div>
          )}
        </div>

        {/* Specs breakdown */}
        <div className="space-y-1 text-[11px]">
          <div className="flex items-center gap-1.5 text-stone-700 font-semibold">
            <Sparkles size={12} className="text-[#8C4B31] shrink-0" />
            <span>Finish: <strong>{finishType}</strong></span>
          </div>
          <p className="text-stone-500 text-[11px] leading-snug">
            <strong>Tactile:</strong> {tactileBadge}
          </p>
          <p className="text-stone-500 text-[10px] italic leading-tight pt-0.5">
            <strong>Best For:</strong> {bestFor}
          </p>
        </div>
      </div>
    </button>
  );
}

function DesignSubmissionForm() {
  const { lang, t } = useLanguage();
  const isAm = lang === "am";
  const router = useRouter();
  const searchParams = useSearchParams();

  // Search parameters for pre-filling
  const presetParam = searchParams.get("preset");
  const gsmParam = searchParams.get("gsm");
  const dimensionsParam = searchParams.get("dimensions");
  const handleParam = searchParams.get("handle");
  const resubmitId = searchParams.get("resubmit");
  const requestedType = searchParams.get("type");
  const requestedQty = Math.min(50000, Math.max(0, Math.floor(Number(searchParams.get("quantity")) || 0)));
  const draftKey = `greenwork:brief:${[requestedType,presetParam,requestedQty].join(":")}`;
  const [draftReady, setDraftReady] = useState(false);

  // Form State
  const [title, setTitle] = useState(presetParam ? `Custom Run — ${presetParam}` : "");
  const [selectedSizePreset, setSelectedSizePreset] = useState<string>("medium-retail");
  const [isCustomSize, setIsCustomSize] = useState(false);
  const [customWidth, setCustomWidth] = useState(26);
  const [customHeight, setCustomHeight] = useState(32);
  const [customGusset, setCustomGusset] = useState(10);

  const [quantity, setQuantity] = useState("1,000 pcs");
  const [isCustomQuantity, setIsCustomQuantity] = useState(Number.isInteger(requestedQty) && requestedQty > 0);
  const [customQuantityNum, setCustomQuantityNum] = useState(requestedQty > 0 ? requestedQty : 1000);

  const [gsm, setGsm] = useState<number>(gsmParam ? parseInt(gsmParam, 10) || 220 : 220);
  const [handleType, setHandleType] = useState<string>(handleParam || "Twisted Kraft Cord");
  const [printFinish, setPrintFinish] = useState<string>("1-Color Soy Screenprint");
  const [paperColor, setPaperColor] = useState<string>("Natural Brown Kraft");
  const [hasBottomCard, setHasBottomCard] = useState<boolean>(true);
  const [hasFoodLining, setHasFoodLining] = useState<boolean>(false);
  const [studioConfig, setStudioConfig] = useState<StudioConfig>(DEFAULT_STUDIO_CONFIG);
  const [productType, setProductType] = useState<ProductType>(normalizeProductType(requestedType));
  const [urgency, setUrgency] = useState<string>("Standard Production (7-10 Days)");
  const [pricingConfig, setPricingConfig] = useState<DesignPricingConfig>(DEFAULT_DESIGN_PRICING);

  // Active configurations derived from studioConfig
  const activePresets = useMemo(() => studioConfig.presets.filter((p) => p.enabled !== false), [studioConfig.presets]);
  const activeGsmOptions = useMemo(() => studioConfig.gsm_options.filter((g) => g.enabled !== false), [studioConfig.gsm_options]);
  const activeHandleOptions = useMemo(() => studioConfig.handle_options.filter((h) => h.enabled !== false), [studioConfig.handle_options]);
  const activePrintOptions = useMemo(() => studioConfig.print_options.filter((p) => p.enabled !== false), [studioConfig.print_options]);
  const activeColors = useMemo(() => studioConfig.paper_colors.filter((c) => c.enabled !== false), [studioConfig.paper_colors]);
  const activeQuantities = useMemo(() => studioConfig.quantity_tiers.filter((q) => q.enabled !== false), [studioConfig.quantity_tiers]);
  const activeTurnarounds = useMemo(() => {
    const enabled = studioConfig.turnaround_options.filter((t) => t.enabled !== false);
    if (studioConfig.ui_ux?.allowUrgentTurnaround === false) {
      return enabled.filter((t) => t.multiplier <= 1.0);
    }
    return enabled;
  }, [studioConfig.turnaround_options, studioConfig.ui_ux?.allowUrgentTurnaround]);
  const activeProductTypes = useMemo(() => studioConfig.product_types.filter((pt) => pt.enabled !== false), [studioConfig.product_types]);
  const activeFluteOptions = useMemo(() => studioConfig.corrugated_config.flute_options.filter((f) => f.enabled !== false), [studioConfig.corrugated_config.flute_options]);
  const activeClosureOptions = useMemo(() => studioConfig.corrugated_config.closure_options.filter((c) => c.enabled !== false), [studioConfig.corrugated_config.closure_options]);
  const activeSafetyCapacities = useMemo(() => studioConfig.safety_box_config.capacity_options.filter((c) => c.enabled !== false), [studioConfig.safety_box_config.capacity_options]);
  const activeSafetyQuantities = useMemo(() => studioConfig.safety_box_config.quantity_options.filter((q) => q.enabled !== false), [studioConfig.safety_box_config.quantity_options]);
  const size = isCustomSize ? {width:customWidth,height:customHeight,gusset:customGusset} : activePresets.find(p=>p.id===selectedSizePreset) || activePresets[0] || studioConfig.presets[0];

  // Fetch admin configured pricing matrix and studio options
  useEffect(() => {
    fetch("/api/settings")
      .then((res) => res.json())
      .then((data) => {
        const rawStudio = data?.settings?.studio_config || data?.studio_config;
        if (rawStudio) {
          const merged = mergeStudioConfig(rawStudio);
          setStudioConfig(merged);
          if (!searchParams.get("type")) {
            const enabledTypes = merged.product_types.filter((p) => p.enabled !== false);
            const preferred = enabledTypes.find((p) => p.id === merged.ui_ux.defaultProductType) || enabledTypes[0];
            if (preferred) setProductType(preferred.id);
          }
        }
        if (data?.settings?.design_pricing) {
          setPricingConfig(data.settings.design_pricing);
        } else if (data?.design_pricing) {
          setPricingConfig(data.design_pricing);
        }
      })
      .catch(() => {});
  }, [searchParams]);

  // Submission Mode: Visual Builder vs Ready Artwork Upload
  const [studioMode, setStudioMode] = useState<"visual_builder" | "ready_upload">("visual_builder");

  // Detailed Bag Visual Parts & Assets
  const [artworkMode, setArtworkMode] = useState<"upload" | "need-draft">("need-draft");
  const [file, setFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState<string | null>(null);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [refFile, setRefFile] = useState<File | null>(null);
  const [refPreview, setRefPreview] = useState<string | null>(null);
  const [frontSubtext, setFrontSubtext] = useState("");
  const [sideText, setSideText] = useState("");
  const [inkColor, setInkColor] = useState("Default Contrast");
  const [logoPlacement, setLogoPlacement] = useState<"center" | "upper" | "lower">("center");

  // Product Type & Type-Specific State (Phase 6)
  const isBag = productType === "paper_bag";
  const isSafety = productType === "safety_box";
  const dimension = (key:string, fallback:number) => Math.min(3000,Math.max(30,Math.round(Number(searchParams.get(key)) || fallback)));
  const [boxLengthMm, setBoxLengthMm] = useState(()=>dimension("length_mm",320));
  const [boxWidthMm, setBoxWidthMm] = useState(()=>dimension("width_mm",240));
  const [boxHeightMm, setBoxHeightMm] = useState(()=>dimension("height_mm",120));
  const [fluteGrade, setFluteGrade] = useState<string>(CORRUGATED_FLUTE_GRADES.find(v=>v===searchParams.get("flute_grade")) || "B");
  const [closureType, setClosureType] = useState<string>(CORRUGATED_CLOSURE_TYPES.find(v=>v===searchParams.get("closure_type")) || "Self-locking");
  const [safetyCapacity, setSafetyCapacity] = useState<string>(SAFETY_BOX_CAPACITIES.find(v=>v===searchParams.get("capacity")) || "5L");
  const [safetyQuantity, setSafetyQuantity] = useState<number>(SAFETY_BOX_QUANTITIES.find(q => q === requestedQty) ?? 500);

  // Existing paths & denial reason when editing/resubmitting a declined design
  const [existingDielinePath, setExistingDielinePath] = useState<string | null>(null);
  const [existingLogoPath, setExistingLogoPath] = useState<string | null>(null);
  const [existingRefPath, setExistingRefPath] = useState<string | null>(null);
  const [resubmitDeclineReason, setResubmitDeclineReason] = useState<string | null>(null);
  const [resubmitLoading, setResubmitLoading] = useState(false);
  const [notes, setNotes] = useState("");

  // Customer Contact & Delivery Address Details
  const [customerName, setCustomerName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [companyBrand, setCompanyBrand] = useState("");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedId, setSubmittedId] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<any>(null);

  // Check auth and restore local draft if available
  useEffect(() => {
    getCurrentUser().then((u) => {
      setCurrentUser(u);
      if (u) {
        if (u.full_name) setCustomerName(u.full_name);
        if (u.phone) setContactPhone(u.phone);
      }
    }).catch(() => {});

    // Restore draft from localStorage
    try {
      localStorage.removeItem("greenwork_design_draft");
      const savedDraft = sessionStorage.getItem(draftKey);
      if (savedDraft && !resubmitId) {
        const draft = JSON.parse(savedDraft);
        setProductType(normalizeProductType(draft.productType || requestedType));
        if (draft.boxLengthMm) setBoxLengthMm(draft.boxLengthMm);
        if (draft.boxWidthMm) setBoxWidthMm(draft.boxWidthMm);
        if (draft.boxHeightMm) setBoxHeightMm(draft.boxHeightMm);
        if (draft.fluteGrade) setFluteGrade(draft.fluteGrade);
        if (draft.closureType) setClosureType(draft.closureType);
        if (draft.safetyCapacity) setSafetyCapacity(draft.safetyCapacity);
        if (draft.safetyQuantity) setSafetyQuantity(draft.safetyQuantity);
        if (draft.paperColor) setPaperColor(draft.paperColor);
        if (draft.selectedSizePreset) setSelectedSizePreset(draft.selectedSizePreset);
        if (draft.customWidth) setCustomWidth(draft.customWidth);
        if (draft.customHeight) setCustomHeight(draft.customHeight);
        if (draft.customGusset) setCustomGusset(draft.customGusset);
        setIsCustomSize(Boolean(draft.isCustomSize));
        if (draft.customQuantityNum) setCustomQuantityNum(draft.customQuantityNum);
        setIsCustomQuantity(Boolean(draft.isCustomQuantity));
        if (draft.urgency) setUrgency(draft.urgency);
        if (draft.studioMode) setStudioMode(draft.studioMode);
        if (draft.frontSubtext) setFrontSubtext(draft.frontSubtext);
        if (draft.sideText) setSideText(draft.sideText);
        if (draft.inkColor) setInkColor(draft.inkColor);
        if (draft.logoPlacement) setLogoPlacement(draft.logoPlacement);
        if (typeof draft.hasBottomCard === "boolean") setHasBottomCard(draft.hasBottomCard);
        if (typeof draft.hasFoodLining === "boolean") setHasFoodLining(draft.hasFoodLining);
        if (draft.title) setTitle(draft.title);
        if (draft.customerName) setCustomerName(draft.customerName);
        if (draft.contactPhone) setContactPhone(draft.contactPhone);
        if (draft.deliveryAddress) setDeliveryAddress(draft.deliveryAddress);
        if (draft.companyBrand) setCompanyBrand(draft.companyBrand);
        if (draft.quantity) setQuantity(draft.quantity);
        if (draft.gsm) setGsm(draft.gsm);
        if (draft.handleType) setHandleType(draft.handleType);
        if (draft.printFinish) setPrintFinish(draft.printFinish);
        if (draft.notes) setNotes(draft.notes);
      }
    } catch {}
    setDraftReady(true);
  }, [draftKey, requestedType, resubmitId]);

  // If URL dimensions provided, match or set custom
  useEffect(() => {
    if (dimensionsParam) {
      const matched = activePresets.find(
        (p) => `${p.width}cm × ${p.height}cm + ${p.gusset}cm`.toLowerCase() === dimensionsParam.toLowerCase() ||
               dimensionsParam.toLowerCase().includes(p.name.toLowerCase())
      );
      if (matched) {
        setSelectedSizePreset(matched.id);
        setIsCustomSize(false);
      } else {
        setIsCustomSize(true);
      }
    }
  }, [dimensionsParam, activePresets]);

  // Pre-fill existing design when ?resubmit=<id> is provided
  useEffect(() => {
    if (!resubmitId) return;
    let active = true;
    setResubmitLoading(true);
    fetch(`/api/designs/${resubmitId}`, { cache: "no-store" })
      .then((res) => res.json().then((d) => ({ ok: res.ok, d })))
      .then(({ ok, d }) => {
        if (!active || !ok || !d?.design) return;
        const des = d.design;
        const sp =
          des.specs_json && typeof des.specs_json === "string"
            ? JSON.parse(des.specs_json)
            : des.specs_json || {};

        if (des.title) setTitle(des.title);
        if (des.product_type && PRODUCT_TYPES.includes(des.product_type)) {
          setProductType(des.product_type);
        } else if (sp.product_type && PRODUCT_TYPES.includes(sp.product_type)) {
          setProductType(sp.product_type);
        }
        if (sp.flute_grade) setFluteGrade(sp.flute_grade);
        if (sp.closure_type) setClosureType(sp.closure_type);
        if (sp.length_mm) setBoxLengthMm(Number(sp.length_mm) || 320);
        if (sp.width_mm) setBoxWidthMm(Number(sp.width_mm) || 240);
        if (sp.height_mm) setBoxHeightMm(Number(sp.height_mm) || 120);
        if (sp.capacity) setSafetyCapacity(sp.capacity);
        if (sp.fixed_quantity) setSafetyQuantity(Number(sp.fixed_quantity) || 500);
        if (sp.size_config) {
          setIsCustomSize(true);setCustomWidth(sp.size_config.width);setCustomHeight(sp.size_config.height);setCustomGusset(sp.size_config.gusset);
        }
        if (des.description) setNotes(des.description);
        if (des.gsm) setGsm(Number(des.gsm) || 220);
        if (des.handle_type) setHandleType(des.handle_type);
        if (des.print_finish) setPrintFinish(des.print_finish);
        if (des.urgency) setUrgency(des.urgency);
        if (des.quantity) {
          const matchedTier = activeQuantities.find((q) => q.value === des.quantity);
          if (matchedTier) {
            setQuantity(des.quantity);
            setIsCustomQuantity(false);
          } else {
            const num = parseInt(String(des.quantity).replace(/[^\d]/g, ""), 10);
            if (num >= 1) {
              setIsCustomQuantity(true);
              setCustomQuantityNum(num);
            }
          }
        }
        if (sp.customerName) setCustomerName(sp.customerName);
        if (sp.contactPhone) setContactPhone(sp.contactPhone);
        if (sp.deliveryAddress) setDeliveryAddress(sp.deliveryAddress);
        if (sp.companyBrand) setCompanyBrand(sp.companyBrand);
        if (sp.paperColor) setPaperColor(sp.paperColor);
        if (typeof sp.hasBottomCard === "boolean") setHasBottomCard(sp.hasBottomCard);
        if (typeof sp.hasFoodLining === "boolean") setHasFoodLining(sp.hasFoodLining);
        if (sp.studioMode === "ready_upload" || sp.studioMode === "visual_builder") {
          setStudioMode(sp.studioMode);
        }
        if (sp.design_parts) {
          if (sp.design_parts.frontSubtext) setFrontSubtext(sp.design_parts.frontSubtext);
          if (sp.design_parts.sideText) setSideText(sp.design_parts.sideText);
          if (sp.design_parts.inkColor) setInkColor(sp.design_parts.inkColor);
          if (sp.design_parts.logoPlacement) setLogoPlacement(sp.design_parts.logoPlacement);
        }
        if (sp.dieline_file_path) setExistingDielinePath(sp.dieline_file_path);
        else if (des.file_path && des.file_path !== "spec-draft-pending-artwork") {
          setExistingDielinePath(des.file_path);
        }
        if (sp.logo_file_path) setExistingLogoPath(sp.logo_file_path);
        if (sp.reference_image_path) setExistingRefPath(sp.reference_image_path);
        if (des.admin_reply) setResubmitDeclineReason(des.admin_reply);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setResubmitLoading(false);
      });
    return () => {
      active = false;
    };
  }, [resubmitId, activeQuantities]);

  // Save draft whenever key fields change (skip overwriting draft during resubmit load)
  useEffect(() => {
    if (resubmitId || !draftReady || submittedId) return;
    try {
      sessionStorage.setItem(draftKey, JSON.stringify({
        productType, boxLengthMm, boxWidthMm, boxHeightMm, fluteGrade, closureType, safetyCapacity, safetyQuantity,
        isCustomQuantity, customQuantityNum, selectedSizePreset, isCustomSize, customWidth, customHeight, customGusset,
        studioMode, urgency, frontSubtext, sideText, inkColor, logoPlacement, hasBottomCard, hasFoodLining,
        title,
        customerName,
        contactPhone,
        deliveryAddress,
        companyBrand,
        quantity,
        gsm,
        handleType,
        printFinish,
        notes,
        paperColor,
      }));
    } catch {}
  }, [resubmitId, draftReady, submittedId, draftKey, productType, boxLengthMm, boxWidthMm, boxHeightMm, fluteGrade, closureType, safetyCapacity, safetyQuantity, isCustomQuantity, customQuantityNum, selectedSizePreset, isCustomSize, customWidth, customHeight, customGusset, studioMode, urgency, frontSubtext, sideText, inkColor, logoPlacement, hasBottomCard, hasFoodLining, title, customerName, contactPhone, deliveryAddress, companyBrand, quantity, gsm, handleType, printFinish, notes, paperColor]);

  // Dimensions formatted
  const activeDimensions = useMemo(() => {
    if (productType === "safety_box") return `${safetyCapacity} sharps safety box`;
    if (productType === "corrugated_box") return `${boxLengthMm} × ${boxWidthMm} × ${boxHeightMm} mm · ${fluteGrade} flute`;
    if (isCustomSize) {
      return `Custom: ${customWidth}cm W × ${customHeight}cm H + ${customGusset}cm Gusset`;
    }
    const preset = activePresets.find((p) => p.id === selectedSizePreset) || activePresets[0] || studioConfig.presets[0];
    return `${preset.name} (${preset.width}cm × ${preset.height}cm + ${preset.gusset}cm)`;
  }, [productType, safetyCapacity, boxLengthMm, boxWidthMm, boxHeightMm, fluteGrade, isCustomSize, selectedSizePreset, customWidth, customHeight, customGusset, activePresets, studioConfig.presets]);

  // Effective count for calculation
  const effectiveCount = useMemo(() => {
    if (isSafety) return safetyQuantity;
    if (isCustomQuantity) return Math.max(1, customQuantityNum || 1);
    const q = activeQuantities.find((opt) => opt.value === quantity);
    return q ? q.count : 1000;
  }, [isSafety, safetyQuantity, isCustomQuantity, customQuantityNum, quantity, activeQuantities]);

  // Dynamic price calculation (supports paper_bag, corrugated_box, and safety_box)
  const { unitPriceEstimate, totalPriceEstimate } = useMemo(() => {
    // Turnaround multiplier
    let turnaroundMult = 1.0;
    const matchedTurnaround = activeTurnarounds.find((t) => urgency.includes(t.label) || urgency.includes(t.days) || urgency === t.id);
    if (matchedTurnaround) {
      turnaroundMult = matchedTurnaround.multiplier;
    } else if (urgency.includes("Express") || urgency.includes("Rush")) {
      turnaroundMult = 1.15;
    }

    if (productType === "safety_box") {
      const capCfg = activeSafetyCapacities.find((c) => c.id === safetyCapacity) || activeSafetyCapacities[0];
      const qtyCfg = activeSafetyQuantities.find((q) => q.count === safetyQuantity);
      const baseUnit = capCfg ? capCfg.unitPrice : 54;
      const qtyMult = qtyCfg ? qtyCfg.discountMultiplier : 1.0;
      const unit = Math.round(baseUnit * qtyMult * turnaroundMult * 10) / 10;
      return { unitPriceEstimate: unit, totalPriceEstimate: Math.round(unit * safetyQuantity) };
    }

    if (productType === "corrugated_box") {
      const fluteCfg = activeFluteOptions.find((f) => f.id === fluteGrade);
      const closureCfg = activeClosureOptions.find((c) => c.id === closureType);
      const base = studioConfig.corrugated_config.baseUnitPrice + (fluteCfg?.costDelta ?? 0) + (closureCfg?.costDelta ?? 0);
      const matchedTier = activeQuantities.find((opt) => opt.count === effectiveCount);
      const mult = matchedTier ? matchedTier.unitMultiplier : effectiveCount >= 5000 ? 0.85 : effectiveCount >= 2500 ? 0.92 : effectiveCount < 1000 ? 1.15 : 1.0;
      const unit = Math.round(base * mult * turnaroundMult * 10) / 10;
      return { unitPriceEstimate: unit, totalPriceEstimate: Math.round(unit * effectiveCount) };
    }

    const gsmKey = String(gsm);
    const gsmCfg = pricingConfig.gsm_rates[gsmKey];
    const gsmCost = gsmCfg ? gsmCfg.baseCost : (activeGsmOptions.find((g) => g.value === gsm)?.baseCost ?? 18.5);

    const handleCfg = pricingConfig.handle_rates[handleType];
    const handleCost = handleCfg ? handleCfg.costDelta : (activeHandleOptions.find((h) => h.id === handleType)?.costDelta ?? 0);

    const printCfg = pricingConfig.print_rates[printFinish];
    const printCost = printCfg ? printCfg.costDelta : (activePrintOptions.find((p) => p.id === printFinish)?.costDelta ?? 0);

    const colorCfg = activeColors.find((c) => c.id === paperColor);
    const colorCost = colorCfg ? colorCfg.surcharge : 0;

    let base = gsmCost + handleCost + printCost + colorCost;
    if (hasBottomCard) base += 0.8;
    if (hasFoodLining) base += 1.2;

    // Quantity multiplier from active tiers or fallback scale
    let multiplier = 1.0;
    const matchedTier = activeQuantities.find((opt) => opt.count === effectiveCount);
    if (matchedTier) {
      multiplier = matchedTier.unitMultiplier;
    } else if (effectiveCount < 1000) {
      multiplier = 1.18;
    } else if (effectiveCount >= 10000) {
      multiplier = 0.78;
    } else if (effectiveCount >= 5000) {
      multiplier = 0.85;
    } else if (effectiveCount >= 2500) {
      multiplier = 0.92;
    }

    const unit = Math.round(base * turnaroundMult * multiplier * 10) / 10;
    const total = Math.round(unit * effectiveCount);
    return { unitPriceEstimate: unit, totalPriceEstimate: total };
  }, [productType, safetyCapacity, safetyQuantity, activeSafetyCapacities, activeSafetyQuantities, fluteGrade, closureType, activeFluteOptions, activeClosureOptions, studioConfig.corrugated_config.baseUnitPrice, gsm, handleType, printFinish, paperColor, hasBottomCard, hasFoodLining, effectiveCount, urgency, pricingConfig, activeGsmOptions, activeHandleOptions, activePrintOptions, activeColors, activeQuantities, activeTurnarounds]);

  const [copiedSpec, setCopiedSpec] = useState(false);

  const handleCopySpec = () => {
    const specText = !isBag ? `Green Packaging Ethiopia — ${PRODUCT_TYPE_LABELS[productType].en}\n${title}\n${activeDimensions}\n${isSafety ? "Standard warning print" : closureType}\n${effectiveCount} units · ${urgency}\nPrice: factory review required` : `Green Packaging Ethiopia — Packaging Specification
===================================================
Project / Brand: ${title.trim() || "Custom Paper Packaging"}
Dimensions: ${activeDimensions}
Paper Grammage: ${gsm} GSM (${paperColor})
Handle Construction: ${handleType}
Surface & Print Finish: ${printFinish}
Reinforcements: ${hasBottomCard ? "Reinforced Heavy Bottom Card" : "Standard Fold"} ${hasFoodLining ? "+ Food-Grade Barrier" : ""}
Turnaround: ${urgency}
Batch Quantity: ${effectiveCount.toLocaleString()} units
Unit Price (Est.): ~${unitPriceEstimate.toFixed(2)} ETB / bag
Total Batch Investment (Est.): ${totalPriceEstimate.toLocaleString()} ETB
Manufactured by: Green Packaging Ethiopia`;

    navigator.clipboard.writeText(specText);
    setCopiedSpec(true);
    setTimeout(() => setCopiedSpec(false), 2500);
  };

  const validateDesignAsset = (selected: File): boolean => {
    const allowed = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
    if (!allowed.includes(selected.type) && !selected.name.match(/\.(pdf|png|jpg|jpeg|webp)$/i)) {
      setErrorMsg("Please upload a PNG, JPG, WEBP, or PDF file (max 4.5 MB).");
      return false;
    }
    if (selected.size > 15 * 1024 * 1024) {
      setErrorMsg("File exceeds the 15 MB client selection limit.");
      return false;
    }
    setErrorMsg(null);
    return true;
  };

  const readPreview = (selected: File, setter: (v: string | null) => void) => {
    if (selected.type.startsWith("image/")) {
      const reader = new FileReader();
      reader.onload = () => setter(reader.result as string);
      reader.readAsDataURL(selected);
    } else {
      setter(null);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (!selected || !validateDesignAsset(selected)) return;
    setFile(selected);
    readPreview(selected, setFilePreview);
  };

  const handleLogoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (!selected || !validateDesignAsset(selected)) return;
    setLogoFile(selected);
    readPreview(selected, setLogoPreview);
  };

  const handleRefFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (!selected || !validateDesignAsset(selected)) return;
    setRefFile(selected);
    readPreview(selected, setRefPreview);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!currentUser) {
      router.push(`/login?returnTo=${encodeURIComponent(window.location.pathname + window.location.search)}`);
      return;
    }

    if (!title.trim()) {
      setErrorMsg("Please enter a Brand or Project Title for your custom packaging.");
      return;
    }

    if (!customerName.trim()) {
      setErrorMsg("Please enter your Contact Person / Full Name in Section 10.");
      return;
    }

    if (!contactPhone.trim()) {
      setErrorMsg("Please enter your Contact Phone Number (e.g. 0911... or +251...) in Section 10.");
      return;
    }

    if (!deliveryAddress.trim()) {
      setErrorMsg("Please enter your Delivery Destination / Address in Section 10.");
      return;
    }

    if (
      productType !== "safety_box" &&
      studioMode === "ready_upload" &&
      !file &&
      !logoFile &&
      !refFile &&
      !existingDielinePath &&
      !existingLogoPath &&
      !existingRefPath
    ) {
      setErrorMsg(
        isAm
          ? "እባክዎ የዲዛይን ፋይልዎን ይጫኑ ወይም ከላይ ወደ 'በመስመር ላይ ዲዛይን ያድርጉ' ይቀይሩ።"
          : "Please upload your artwork / picture file or switch to 'Design Bag Online' above."
      );
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      const isSafety = productType === "safety_box";
      const [dielineUpload, logoUpload, refUpload] = isSafety
        ? [null, null, null]
        : await Promise.all([
            file ? uploadFileSafely(file, "designs") : Promise.resolve(null),
            logoFile ? uploadFileSafely(logoFile, "designs") : Promise.resolve(null),
            refFile ? uploadFileSafely(refFile, "designs") : Promise.resolve(null),
          ]);

      const uploadedDielinePath = isSafety ? null : dielineUpload?.filePath || existingDielinePath || null;
      const uploadedLogoPath = isSafety ? null : logoUpload?.filePath || existingLogoPath || null;
      const uploadedRefPath = isSafety ? null : refUpload?.filePath || existingRefPath || null;

      const uploadedFilePath = isSafety
        ? "spec-draft-pending-artwork"
        : uploadedDielinePath || uploadedRefPath || uploadedLogoPath || "spec-draft-pending-artwork";

      const selectedPaperMeta =
        activeColors.find((c) => c.id === paperColor) || activeColors[0] || studioConfig.paper_colors[0];

      const effectiveQuantityStr =
        productType === "safety_box"
          ? `${safetyQuantity} pcs`
          : isCustomQuantity
          ? `${effectiveCount.toLocaleString()} pcs (Custom)`
          : quantity;

      const effectiveDimensionsStr =
        productType === "safety_box"
          ? `${safetyCapacity} Sharps Safety Box`
          : productType === "corrugated_box"
          ? `${boxLengthMm}mm × ${boxWidthMm}mm × ${boxHeightMm}mm (${fluteGrade} Flute)`
          : activeDimensions;

      // Complete structured design specification payload including every visual part
      const payload = {
        product_type: productType,
        title: title.trim(),
        filePath: uploadedFilePath,
        quantity: effectiveQuantityStr,
        dimensions: effectiveDimensionsStr,
        gsm: isBag ? gsm : undefined,
        handleType: isBag ? handleType : "Not applicable",
        printFinish: isBag ? printFinish : isSafety ? "Standard warning print" : "Carton print subject to review",
        urgency,
        description: notes.trim() || `Custom manufacturing configuration for ${title}.`,
        specsJson: {
          product_type: productType,
          customerName: customerName.trim(),
          contactPhone: contactPhone.trim(),
          deliveryAddress: deliveryAddress.trim(),
          companyBrand: companyBrand.trim() || title.trim(),
          ...(productType === "corrugated_box"
            ? {
                flute_grade: fluteGrade,
                closure_type: closureType,
                length_mm: boxLengthMm,
                width_mm: boxWidthMm,
                height_mm: boxHeightMm,
              }
            : {}),
          ...(productType === "safety_box"
            ? {
                capacity: safetyCapacity,
                fixed_quantity: safetyQuantity,
              }
            : {}),
          ...(isBag ? { paperColor, size_config:{width:size.width,height:size.height,gusset:size.gusset},
          paperColorHex: selectedPaperMeta?.bgHex,
          paperBorderHex: selectedPaperMeta?.borderHex,
          hasBottomCard,
          hasFoodLining } : {}),
          artworkMode: isSafety
            ? "need-draft"
            : studioMode === "ready_upload" || Boolean(uploadedDielinePath || uploadedRefPath || uploadedLogoPath)
            ? "upload"
            : "need-draft",
          studioMode,
          logo_file_path: uploadedLogoPath,
          reference_image_path: uploadedRefPath,
          dieline_file_path: uploadedDielinePath,
          ...(isBag ? { design_parts: {
            paperColor,
            paperColorHex: selectedPaperMeta?.bgHex,
            paperBorderHex: selectedPaperMeta?.borderHex,
            handleType,
            printFinish,
            inkColor,
            frontHeadline: (companyBrand.trim() || title.trim()).slice(0, 120),
            frontSubtext: frontSubtext.trim().slice(0, 120),
            sideText: sideText.trim().slice(0, 80),
            logoPlacement,
            hasBottomCard,
            hasFoodLining,
          },
          unitPriceEstimate,
          totalPriceEstimate,
          estimatedCurrency: "ETB" } : { pricing_mode: "factory_quote" }),
          submittedAt: new Date().toISOString(),
        },
      };

      const res = await fetch(resubmitId ? `/api/designs/${resubmitId}` : "/api/designs", {
        method: resubmitId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(resubmitId ? { action: "resubmit", ...payload } : payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to record design submission.");
      }

      // Clear draft on successful submission
      try {
        sessionStorage.removeItem(draftKey);
      } catch {}

      setSubmittedId(data.design?.id || "submitted");
    } catch (err: any) {
      setErrorMsg(err.message || "An error occurred during submission.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Confirmation Screen
  if (submittedId) {
    return (
      <div className="min-h-screen pt-24 pb-20 bg-[#F9F6F0] flex items-center justify-center px-4">
        <div className="max-w-lg w-full bg-white rounded-3xl p-8 sm:p-10 border border-stone-200 shadow-xl text-center animate-in zoom-in-95">
          <div className="w-20 h-20 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto mb-5 shadow-inner">
            <CheckCircle2 size={40} />
          </div>
          <span className="text-xs font-bold uppercase tracking-wider text-amber-900 bg-amber-100 border border-amber-200 px-3 py-1 rounded-full">
            {isAm ? "በግምገማ ላይ" : "Under review"}
          </span>
          <h1 className="font-serif text-3xl font-bold text-stone-900 mt-3 mb-2">
            {isAm ? "ዝርዝሮችዎ ደርሰዋል" : "Specifications Received"}
          </h1>
          <p className="text-sm text-stone-600 mb-6 leading-relaxed">
            {isAm ? (
              <>
                የማሸጊያ መሐንዲሶቻችን ለ<strong className="text-stone-900">{title}</strong> ያቀረቡትን ዲዛይን ተቀብለዋል። አሁን <strong>በግምገማ ላይ</strong> ነው።
              </>
            ) : (
              <>
                Our master packaging engineers have received your custom configuration for{" "}
                <strong className="text-stone-900">{title}</strong>. Your request is now{" "}
                <strong>Under review</strong> while we prepare your formal quotation.
              </>
            )}
          </p>

          <div className="p-4 bg-[#FAF7F2] rounded-2xl border border-stone-200 text-left mb-6 text-xs space-y-2">
            <div className="flex justify-between">
              <span className="text-stone-500">Order Quantity:</span>
               <span className="font-bold text-stone-900">{effectiveCount.toLocaleString()} pcs</span>
            </div>
            <div className="flex justify-between">
               <span className="text-stone-500">{PRODUCT_TYPE_LABELS[productType].en}:</span>
              <span className="font-semibold text-stone-900 truncate max-w-[220px]">{activeDimensions}</span>
            </div>
            <div className="flex justify-between">
               <span className="text-stone-500">Specification:</span>
               <span className="font-semibold text-stone-900">{isBag ? `${gsm} GSM • ${paperColor}` : isSafety ? "Standard warning print" : closureType}</span>
            </div>
             {isBag && <><div className="flex justify-between">
               <span className="text-stone-500">Handle Construction:</span>
              <span className="font-semibold text-stone-900">{handleType}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-stone-500">Print Technique:</span>
               <span className="font-semibold text-stone-900">{printFinish}</span>
             </div></>}
            <div className="flex justify-between pt-2 border-t border-stone-200">
              <span className="text-stone-500 font-bold">Estimated Total:</span>
               <span className="font-bold text-[#8C4B31] text-sm font-mono">{isBag ? `${totalPriceEstimate.toLocaleString()} ETB` : "Awaiting factory quote"}</span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-3">
            <Link
              href={submittedId && submittedId !== "submitted" ? `/dashboard/designs?id=${submittedId}` : "/dashboard/designs"}
              className="btn-primary w-full py-3.5 text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2"
            >
              <span>Track &amp; Pay in Designs Portal</span>
              <ArrowRight size={15} />
            </Link>
            <Link
              href="/products"
              className="w-full sm:w-auto px-6 py-3.5 rounded-full border border-stone-300 text-xs font-bold text-stone-700 hover:bg-stone-50 text-center"
            >
              Explore Catalog
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const selectedColorMeta = activeColors.find((c) => c.id === paperColor) || activeColors[0] || studioConfig.paper_colors[0];
  const boxPreview = !isBag && <BoxPreview type={productType} length={boxLengthMm} width={boxWidthMm} height={boxHeightMm} flute={fluteGrade} closure={closureType} capacity={safetyCapacity} quantity={`${effectiveCount.toLocaleString()} units`} brand={companyBrand || title}/>;
  const bagPreview = isBag && <PaperBagPreview {...size} gsm={gsm} color={selectedColorMeta.bgHex} handle={handleType} brand={companyBrand || title} logo={logoPreview || filePreview} subtitle={frontSubtext} placement={logoPlacement} ink={selectedColorMeta.textClass?.includes("white") ? "#fff" : "#382d21"}/>;

  return (
    <div className="min-h-screen pt-24 pb-32 md:pb-24 bg-[#F9F6F0]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 w-full">
        
        {/* Navigation Breadcrumb */}
        <div className="flex items-center justify-between mb-6">
          <Link
            href="/products"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-stone-600 hover:text-[#8C4B31] transition-colors group"
          >
            <ArrowLeft size={14} className="group-hover:-translate-x-1 transition-transform" />
            <span>Back to Products</span>
          </Link>

          {presetParam && (
            <span className="text-[11px] font-bold text-[#8C4B31] bg-amber-50 px-3 py-1 rounded-full border border-amber-200">
              Configuring from showcase: {presetParam}
            </span>
          )}
        </div>

        {/* Page Header (Editorial UI/UX Direction) */}
        <div className="mb-8 border-b border-[#d9d2c7] pb-6 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2.5 text-[#8C4B31] text-[11px] font-bold uppercase tracking-[0.18em] mb-2">
              <span className="w-6 h-px bg-[#8C4B31] inline-block" />
              <span>{lang === "en" ? (studioConfig.headings?.badge || t.studio_badge) : t.studio_badge}</span>
            </div>
            <h1 className="font-serif text-3xl sm:text-5xl font-bold text-[#1E3B2E] tracking-tight leading-[1.02]">
              {lang === "en" ? (
                <>
                  Build packaging <em className="italic font-semibold text-[#8C4B31]">around your product.</em>
                </>
              ) : (
                t.studio_heading
              )}
            </h1>
          </div>
          <p className="text-[#746f67] text-xs sm:text-sm max-w-md leading-relaxed lg:border-l lg:border-[#d9d2c7] lg:pl-6">
            {lang === "en" ? (studioConfig.headings?.subtitle || t.studio_subheading) : t.studio_subheading}
          </p>
        </div>

        {studioConfig.ui_ux?.customHelpTip && (
          <div className="mb-6 p-4 rounded-2xl bg-[#1E3B2E]/5 border border-[#1E3B2E]/20 text-xs text-[#1E3B2E] flex items-center gap-2.5 font-medium">
            <Sparkles size={16} className="text-[#8C4B31] shrink-0" />
            <span>{studioConfig.ui_ux.customHelpTip}</span>
          </div>
        )}

        {resubmitId && (
          <div className="mb-6 p-4 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 text-xs space-y-1">
            <p className="font-bold">
              {resubmitLoading
                ? isAm
                  ? "የቀድሞ ዲዛይንዎን በመጫን ላይ..."
                  : "Loading your previous design specifications..."
                : isAm
                ? "የተመለሰውን ዲዛይን ያስተካክሉ እና እንደገና ይላኩ (ያለ ድጋሚ መጻፍ)"
                : "Editing & Resubmitting Declined Design (previous specs & artwork preserved)"}
            </p>
            {resubmitDeclineReason && (
              <p className="text-amber-900">
                <strong>{isAm ? "የውድቅ ምክንያት:" : "Denial Reason:"}</strong> {resubmitDeclineReason}
              </p>
            )}
          </div>
        )}

        {errorMsg && (
          <div className="mb-6 p-4 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-center gap-2">
            <Info size={16} className="shrink-0 text-red-600" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* B2B Manufacturing Journey Stepper Guide */}
        <fieldset className="mb-5">
          <legend className="mb-2 text-xs font-bold uppercase tracking-wider text-[#1E3B2E]">
            {t.studio_choose_type}
          </legend>
          <div className={`grid gap-2 ${activeProductTypes.length === 1 ? "grid-cols-1" : activeProductTypes.length === 2 ? "sm:grid-cols-2" : "sm:grid-cols-3"}`}>
            {activeProductTypes.map((pt, i) => {
              const label =
                lang === "am"
                  ? pt.name_am || PRODUCT_TYPE_LABELS[pt.id].am
                  : lang === "om"
                  ? pt.name_om || PRODUCT_TYPE_LABELS[pt.id].om
                  : pt.name || PRODUCT_TYPE_LABELS[pt.id].en;
              return (
                <button
                  key={pt.id}
                  type="button"
                  aria-label={label}
                  aria-pressed={productType === pt.id}
                  onClick={() => setProductType(pt.id)}
                  style={productType === pt.id && studioConfig.ui_ux?.accentColor ? { backgroundColor: studioConfig.ui_ux.accentColor, borderColor: studioConfig.ui_ux.accentColor } : undefined}
                  className={`flex items-center gap-3 rounded-2xl border px-4 py-3 text-left transition-all cursor-pointer ${
                    productType === pt.id
                      ? "border-[#1E3B2E] bg-[#1E3B2E] text-white"
                      : "border-[#d9d2c7] bg-white text-stone-800 hover:border-stone-400"
                  }`}
                >
                  <span aria-hidden className="font-mono text-xs opacity-70">0{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <strong className="block text-sm leading-tight">{label}</strong>
                    {pt.description && (
                      <span className={`block text-[10px] truncate mt-0.5 ${productType === pt.id ? "text-white/75" : "text-stone-500"}`}>
                        {pt.description}
                      </span>
                    )}
                  </div>
                  {productType === pt.id && <Check size={16} className="ml-auto shrink-0" />}
                </button>
              );
            })}
          </div>
        </fieldset>
        <details className="bg-white rounded-2xl p-4 border border-stone-200 mb-5 space-y-4"><summary className="cursor-pointer font-bold text-sm text-[#1E3B2E]">From design review to delivery · How your order works</summary>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-stone-100 pb-3">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#8C4B31] block">
                How It Works • Transparent B2B Factory Process
              </span>
              <h3 className="font-serif text-lg font-bold text-stone-900 mt-0.5">
                From Custom Design to Factory Delivery
              </h3>
            </div>
            <span className="text-[11px] font-semibold text-[#1E3B2E] bg-[#1E3B2E]/10 px-3 py-1 rounded-full self-start sm:self-auto">
              5 Transparent Steps
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 text-xs">
            {/* Step 1 */}
            <div className="p-3.5 bg-[#FAF7F2] rounded-2xl border border-stone-200/80">
              <span className="text-[10px] font-bold text-[#1E3B2E] uppercase block mb-1">Step 01</span>
              <h4 className="font-bold text-stone-900">Submit Every Part</h4>
              <p className="text-[11px] text-stone-600 mt-1 leading-tight">
                Pick size, color, handle, print style, upload your logo/photo, and add contact details.
              </p>
            </div>

            {/* Step 2 */}
            <div className="p-3.5 bg-[#FAF7F2] rounded-2xl border border-stone-200/80">
              <span className="text-[10px] font-bold text-[#8C4B31] uppercase block mb-1">Step 02</span>
              <h4 className="font-bold text-stone-900">&ldquo;We Can Do It!&rdquo;</h4>
              <p className="text-[11px] text-stone-600 mt-1 leading-tight">
                Admin inspects all parts &amp; sends notification with formal ETB quote + company payment accounts.
              </p>
            </div>

            {/* Step 3 */}
            <div className="p-3.5 bg-[#FAF7F2] rounded-2xl border border-stone-200/80">
              <span className="text-[10px] font-bold text-[#1E3B2E] uppercase block mb-1">Step 03</span>
              <h4 className="font-bold text-stone-900">Pay &amp; Screenshot</h4>
              <p className="text-[11px] text-stone-600 mt-1 leading-tight">
                Send money to the listed bank/Telebirr account and upload your transfer screenshot.
              </p>
            </div>

            {/* Step 4 */}
            <div className="p-3.5 bg-[#FAF7F2] rounded-2xl border border-stone-200/80">
              <span className="text-[10px] font-bold text-[#8C4B31] uppercase block mb-1">Step 04</span>
              <h4 className="font-bold text-stone-900">Approve &amp; Produce</h4>
              <p className="text-[11px] text-stone-600 mt-1 leading-tight">
                Admin approves your screenshot and starts factory production right away.
              </p>
            </div>

            {/* Step 5 */}
            <div className="p-3.5 bg-[#FAF7F2] rounded-2xl border border-stone-200/80">
              <span className="text-[10px] font-bold text-[#1E3B2E] uppercase block mb-1">Step 05</span>
              <h4 className="font-bold text-stone-900">Finish &amp; Delivery</h4>
              <p className="text-[11px] text-stone-600 mt-1 leading-tight">
                When production finishes, choose factory pickup or direct delivery to your address.
              </p>
            </div>
          </div>
        </details>

        {/* Two Design Submission Options */}
        {!isSafety && <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-8">
          <button
            type="button"
            onClick={() => {
              setStudioMode("visual_builder");
              setArtworkMode("need-draft");
            }}
            className={`p-6 rounded-3xl border-2 text-left transition-all cursor-pointer flex items-start gap-4 ${
              studioMode === "visual_builder"
                ? "border-[#1E3B2E] bg-white ring-4 ring-[#1E3B2E]/10 shadow-md"
                : "border-stone-200 bg-white/70 hover:bg-white hover:border-stone-300 opacity-80"
            }`}
          >
            <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
              studioMode === "visual_builder" ? "bg-[#1E3B2E] text-[#E0B382]" : "bg-stone-100 text-stone-600"
            }`}>
              <Palette size={24} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-serif text-lg font-bold text-stone-900">
                  {isBag ? "Design a paper bag" : "Configure a corrugated carton"}
                </span>
                {studioMode === "visual_builder" && (
                  <span className="bg-[#1E3B2E] text-white text-[10px] font-bold px-2 py-0.5 rounded-full">
                    Selected
                  </span>
                )}
              </div>
              <p className="text-xs text-stone-500 mt-1 leading-relaxed">
                Choose the structure and review your packaging proof before sending it to the factory.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setStudioMode("ready_upload");
              setArtworkMode("upload");
            }}
            className={`p-6 rounded-3xl border-2 text-left transition-all cursor-pointer flex items-start gap-4 ${
              studioMode === "ready_upload"
                ? "border-[#8C4B31] bg-white ring-4 ring-[#8C4B31]/10 shadow-md"
                : "border-stone-200 bg-white/70 hover:bg-white hover:border-stone-300 opacity-80"
            }`}
          >
            <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
              studioMode === "ready_upload" ? "bg-[#8C4B31] text-white" : "bg-stone-100 text-stone-600"
            }`}>
              <Upload size={24} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-serif text-lg font-bold text-stone-900">
                  Option 2: Upload Ready Artwork & CAD Dieline
                </span>
                {studioMode === "ready_upload" && (
                  <span className="bg-[#8C4B31] text-white text-[10px] font-bold px-2 py-0.5 rounded-full">
                    Selected
                  </span>
                )}
              </div>
              <p className="text-xs text-stone-500 mt-1 leading-relaxed">
                Already have finished artwork or vector export? Upload your PDF or high-res PNG/JPG/WEBP artwork file directly for factory verification and quote.
              </p>
            </div>
          </button>
        </div>}

        {!currentUser && <p className="mb-4 rounded-xl bg-white p-3 text-xs text-stone-700"><Link className="font-bold text-[#1E3B2E] underline" href={`/login?returnTo=${encodeURIComponent(`/design-submission?${searchParams}`)}`}>Sign in before attaching artwork.</Link> Your specifications are saved in this tab; files must be selected after sign-in.</p>}
        <form id="factory-design-brief" onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          
          {/* Left Column: Interactive Options Picker (7 Cols) */}
          <div className="lg:col-span-7 space-y-8">
            {/* 0. Product Type Selector (Paper Bags, Corrugated Boxes, Safety Boxes) */}
            {!isBag && <div className="bg-white rounded-3xl p-4 border border-[#d9d2c7] shadow-sm space-y-4">

              {productType === "corrugated_box" && (
                <div className="p-4 rounded-2xl bg-[#FAF7F2] border border-[#d9d2c7] space-y-3 text-xs">
                  <div className="font-bold text-[#1E3B2E]">
                    {isAm ? "የካርቶን ሳጥን ዝርዝሮች" : "Corrugated Box Specifications"}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <label className="block">
                      <span className="text-[10px] font-bold uppercase text-stone-600">Length (mm)</span>
                      <input
                        type="number"
                        min={studioConfig.corrugated_config.dimension_limits.minLength}
                        max={studioConfig.corrugated_config.dimension_limits.maxLength}
                        value={boxLengthMm}
                        onChange={(e) => setBoxLengthMm(Number(e.target.value) || 320)}
                        className="mt-1 w-full p-2.5 rounded-xl border border-stone-300 bg-white"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[10px] font-bold uppercase text-stone-600">Width (mm)</span>
                      <input
                        type="number"
                        min={studioConfig.corrugated_config.dimension_limits.minWidth}
                        max={studioConfig.corrugated_config.dimension_limits.maxWidth}
                        value={boxWidthMm}
                        onChange={(e) => setBoxWidthMm(Number(e.target.value) || 240)}
                        className="mt-1 w-full p-2.5 rounded-xl border border-stone-300 bg-white"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[10px] font-bold uppercase text-stone-600">Height (mm)</span>
                      <input
                        type="number"
                        min={studioConfig.corrugated_config.dimension_limits.minHeight}
                        max={studioConfig.corrugated_config.dimension_limits.maxHeight}
                        value={boxHeightMm}
                        onChange={(e) => setBoxHeightMm(Number(e.target.value) || 120)}
                        className="mt-1 w-full p-2.5 rounded-xl border border-stone-300 bg-white"
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="block">
                      <span className="text-[10px] font-bold uppercase text-stone-600">Flute Grade</span>
                      <select
                        value={fluteGrade}
                        onChange={(e) => setFluteGrade(e.target.value)}
                        className="mt-1 w-full p-2.5 rounded-xl border border-stone-300 bg-white font-semibold"
                      >
                        {activeFluteOptions.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.label} {g.costDelta > 0 ? `(+${g.costDelta} ETB)` : ""}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block">
                      <span className="text-[10px] font-bold uppercase text-stone-600">Closure Type</span>
                      <select
                        value={closureType}
                        onChange={(e) => setClosureType(e.target.value)}
                        className="mt-1 w-full p-2.5 rounded-xl border border-stone-300 bg-white font-semibold"
                      >
                        {activeClosureOptions.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.label} {c.costDelta > 0 ? `(+${c.costDelta} ETB)` : ""}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>
              )}

              {productType === "safety_box" && (
                <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-300 space-y-3 text-xs">
                  <div className="font-bold text-amber-950">
                    {isAm
                      ? "የደህንነት ሳጥን መስፈርቶች (የተወሰነ መጠን እና ብዛት)"
                      : "Safety Box Specifications (Fixed Capacities & Quantities Only)"}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="block">
                      <span className="text-[10px] font-bold uppercase text-stone-700">
                        {isAm ? "መጠን (Capacity) *" : "Fixed Capacity *"}
                      </span>
                      <select
                        value={safetyCapacity}
                        onChange={(e) => setSafetyCapacity(e.target.value)}
                        className="mt-1 w-full p-2.5 rounded-xl border border-amber-300 bg-white font-semibold"
                      >
                        {activeSafetyCapacities.map((cap) => (
                          <option key={cap.id} value={cap.id}>
                            {cap.label} ({cap.unitPrice} ETB/unit)
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block">
                      <span className="text-[10px] font-bold uppercase text-stone-700">
                        {isAm ? "ብዛት (Fixed Quantity) *" : "Fixed Quantity *"}
                      </span>
                      <select
                        value={safetyQuantity}
                        onChange={(e) => setSafetyQuantity(Number(e.target.value))}
                        className="mt-1 w-full p-2.5 rounded-xl border border-amber-300 bg-white font-semibold"
                      >
                        {activeSafetyQuantities.map((q) => (
                          <option key={q.count} value={q.count}>{q.label}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <p className="text-[11px] text-amber-900 leading-relaxed">
                    {isAm
                      ? "ማሳሰቢያ፡ ለደህንነት ሳጥኖች ነፃ የዲዛይን/አርትወርክ ጭነት የለም፤ መደበኛ የማስጠንቀቂያ ህትመት ብቻ ይደረጋል።"
                      : "Note: Safety boxes use standard regulatory warning print only (no free artwork upload or unverified certification claims)."}
                  </p>
                </div>
              )}
            </div>}
            
            {/* 1. Project Title */}
            <div className="lg:hidden">{isBag ? bagPreview : boxPreview}</div>
            <div className="bg-white rounded-3xl p-6 sm:p-7 border border-stone-200/90 shadow-sm space-y-3">
              <label className="block text-xs font-bold uppercase tracking-wider text-stone-900">
                1. Project / Brand Title *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Rare Specialty Coffee 500g Roaster Bag"
                className="form-input text-sm font-medium"
              />
              <p className="text-[11px] text-stone-500">
                Enter your company or campaign name to identify your production batch.
              </p>
            </div>

            {/* If in Ready Upload Mode, showcase file uploader right up front */}
            {!isSafety && studioMode === "ready_upload" && (
              <div className="bg-white rounded-3xl p-6 sm:p-7 border-2 border-[#8C4B31]/30 shadow-sm space-y-4 animate-in fade-in">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#8C4B31] flex items-center gap-1.5">
                    <Upload size={14} />
                    <span>Upload Ready Artwork / CAD Dieline File *</span>
                  </h3>
                  <p className="text-[11px] text-stone-500 mt-0.5">
                    Upload your completed artwork or technical dieline file (.PDF, .PNG, .JPG, .WEBP — max 4.5 MB).
                  </p>
                </div>

                <label className="border-2 border-dashed border-[#8C4B31]/40 hover:border-[#8C4B31] bg-amber-50/20 hover:bg-white rounded-2xl p-8 flex flex-col items-center justify-center cursor-pointer transition-colors text-center">
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,application/pdf"
                    className="hidden"
                    onChange={handleFileChange}
                  />
                  <div className="w-14 h-14 rounded-2xl bg-[#8C4B31]/10 text-[#8C4B31] flex items-center justify-center mb-3">
                    <Upload size={28} />
                  </div>
                  {file ? (
                    <div>
                      <p className="text-sm font-bold text-emerald-800 flex items-center justify-center gap-1.5">
                        <FileCheck size={18} />
                        <span>{file.name}</span>
                      </p>
                      <p className="text-xs text-stone-500 mt-1">
                        {(file.size / 1024).toFixed(1)} KB • File loaded for technical verification
                      </p>
                    </div>
                  ) : (
                    <div>
                      <p className="text-sm font-bold text-stone-800">
                        Drag and drop your ready artwork or click to browse
                      </p>
                      <p className="text-xs text-stone-500 mt-1">
                        Supported: Print-Ready PDF, High-Res PNG, JPG, WEBP (up to 4.5 MB)
                      </p>
                    </div>
                  )}
                </label>
              </div>
            )}

            {/* 2. Order Quantity ("How much they want") */}
            {!isSafety && <>
            <div className="bg-white rounded-3xl p-6 sm:p-7 border border-stone-200/90 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-stone-900">
                    2. Order Quantity (Production Batch) *
                  </h3>
                  <p className="text-[11px] text-stone-500 mt-0.5">
                    Select how many units you want manufactured. Higher volume unlocks direct factory discounts.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsCustomQuantity(!isCustomQuantity)}
                  className="text-xs font-bold text-[#8C4B31] hover:underline"
                >
                  {isCustomQuantity ? "Use Standard Tiers" : "Enter Custom Qty"}
                </button>
              </div>

              {!isCustomQuantity ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {activeQuantities.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setQuantity(opt.value)}
                      className={`p-4 rounded-2xl border text-left transition-all flex flex-col justify-between cursor-pointer ${
                        quantity === opt.value
                          ? "border-[#1E3B2E] bg-[#1E3B2E]/5 ring-2 ring-[#1E3B2E]/20"
                          : "border-stone-200 hover:border-stone-300 bg-white"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-sm text-stone-900">{opt.value}</span>
                        {opt.discountBadge && (
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            opt.discountBadge.includes("Popular")
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-amber-100 text-amber-800"
                          }`}>
                            {opt.discountBadge}
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-stone-500 mt-1">{opt.label}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="p-4 bg-[#FAF7F2] rounded-2xl border border-stone-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-stone-800">Custom Unit Count</span>
                    <span className="font-mono font-bold text-sm text-[#8C4B31]">
                      {customQuantityNum.toLocaleString()} pcs
                    </span>
                  </div>
                  <input
                    type="range"
                     min={1}
                    max={50000}
                     step={1}
                    value={customQuantityNum}
                    onChange={(e) => setCustomQuantityNum(parseInt(e.target.value, 10))}
                    className="w-full accent-[#1E3B2E] cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] text-stone-500">
                     <span>Min: 1 unit requested</span>
                    <span>10,000 pcs</span>
                    <span>Max: 50,000 pcs</span>
                  </div>
                </div>
              )}
            </div>

            {/* 3. Size & Dimensions ("The size they want") */}
            </>}
            {isBag && <>
            <div className="bg-white rounded-3xl p-6 sm:p-7 border border-stone-200/90 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-stone-900">
                    3. Bag Dimensions & Packaging Style *
                  </h3>
                  <p className="text-[11px] text-stone-500 mt-0.5">
                    Choose standard industry dimensions or configure your bespoke Width × Height × Gusset in cm.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsCustomSize(!isCustomSize)}
                  className="text-xs font-bold text-[#8C4B31] hover:underline"
                >
                  {isCustomSize ? "Use Preset Sizes" : "Enter Custom Size"}
                </button>
              </div>

              {!isCustomSize ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {activePresets.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setSelectedSizePreset(preset.id)}
                      className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                        selectedSizePreset === preset.id
                          ? "border-[#1E3B2E] bg-[#1E3B2E]/5 ring-2 ring-[#1E3B2E]/20"
                          : "border-stone-200 hover:border-stone-300 bg-white"
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-bold text-xs text-stone-900">{preset.name}</span>
                        <span className="text-[10px] font-mono font-bold text-[#8C4B31] bg-amber-50 px-2 py-0.5 rounded">
                          {preset.width}×{preset.height}+{preset.gusset} cm
                        </span>
                      </div>
                      <p className="text-[11px] text-stone-500 leading-snug">{preset.description}</p>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="p-5 bg-[#FAF7F2] rounded-2xl border border-stone-200 space-y-4">
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="text-[11px] font-bold text-stone-700 block mb-1">Width (cm)</label>
                      <input
                        type="number"
                        min={studioConfig.dimension_limits.minWidth}
                        max={studioConfig.dimension_limits.maxWidth}
                        value={customWidth}
                        onChange={(e) => setCustomWidth(parseInt(e.target.value, 10) || studioConfig.dimension_limits.minWidth)}
                        className="form-input text-xs font-mono font-bold"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-stone-700 block mb-1">Height (cm)</label>
                      <input
                        type="number"
                        min={studioConfig.dimension_limits.minHeight}
                        max={studioConfig.dimension_limits.maxHeight}
                        value={customHeight}
                        onChange={(e) => setCustomHeight(parseInt(e.target.value, 10) || studioConfig.dimension_limits.minHeight)}
                        className="form-input text-xs font-mono font-bold"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-stone-700 block mb-1">Gusset Depth (cm)</label>
                      <input
                        type="number"
                        min={studioConfig.dimension_limits.minGusset}
                        max={studioConfig.dimension_limits.maxGusset}
                        value={customGusset}
                        onChange={(e) => setCustomGusset(parseInt(e.target.value, 10) || studioConfig.dimension_limits.minGusset)}
                        className="form-input text-xs font-mono font-bold"
                      />
                    </div>
                  </div>
                  <p className="text-[11px] text-stone-500">
                    Bespoke dimensions: {customWidth} cm Width × {customHeight} cm Height + {customGusset} cm Bottom Gusset. Custom range permitted by plant: {studioConfig.dimension_limits.minWidth}–{studioConfig.dimension_limits.maxWidth}cm W × {studioConfig.dimension_limits.minHeight}–{studioConfig.dimension_limits.maxHeight}cm H.
                  </p>
                </div>
              )}
            </div>

            {/* 4. Paper Material & Grammage (GSM) */}
            <div className="bg-white rounded-3xl p-6 sm:p-7 border border-stone-200/90 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-stone-900">
                    4. Paper Weight & Grammage (GSM) *
                  </h3>
                  <p className="text-[11px] text-stone-500 mt-0.5">
                    Visual thickness gauge, ply layers, tensile strength, and max load capacities.
                  </p>
                </div>
                <span className="self-start sm:self-auto text-[10px] bg-stone-100 text-stone-600 px-2.5 py-1 rounded-full font-mono font-semibold">
                  Admin Calibrated Rates
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {activeGsmOptions.map((opt) => (
                  <GsmVisualCard
                    key={opt.value}
                    opt={opt}
                    isSelected={gsm === opt.value}
                    onSelect={() => setGsm(opt.value)}
                    pricingConfig={pricingConfig}
                  />
                ))}
              </div>
            </div>

            {/* 5. Handle Construction & Style */}
            <div className="bg-white rounded-3xl p-6 sm:p-7 border border-stone-200/90 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-stone-900">
                    5. Handle Construction & Grip *
                  </h3>
                  <p className="text-[11px] text-stone-500 mt-0.5">
                    Architectural structure diagram, tensile anchor reinforcement, and ergonomic carrying grip.
                  </p>
                </div>
                <span className="self-start sm:self-auto text-[10px] bg-stone-100 text-stone-600 px-2.5 py-1 rounded-full font-mono font-semibold">
                  Admin Calibrated Rates
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {activeHandleOptions.map((opt) => (
                  <HandleVisualCard
                    key={opt.id}
                    opt={opt}
                    isSelected={handleType === opt.id}
                    onSelect={() => setHandleType(opt.id)}
                    pricingConfig={pricingConfig}
                  />
                ))}
              </div>
            </div>

            {/* 6. Print Technique & Finishes */}
            <div className="bg-white rounded-3xl p-6 sm:p-7 border border-stone-200/90 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-stone-900">
                    6. Print Finishing & Technique *
                  </h3>
                  <p className="text-[11px] text-stone-500 mt-0.5">
                    Realistic surface tactile finish swatches, ink contrasts, metallic foils, and relief deboss.
                  </p>
                </div>
                <span className="self-start sm:self-auto text-[10px] bg-stone-100 text-stone-600 px-2.5 py-1 rounded-full font-mono font-semibold">
                  Admin Calibrated Rates
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {activePrintOptions.map((opt) => (
                  <PrintVisualCard
                    key={opt.id}
                    opt={opt}
                    isSelected={printFinish === opt.id}
                    onSelect={() => setPrintFinish(opt.id)}
                    pricingConfig={pricingConfig}
                  />
                ))}
              </div>
            </div>

            {/* 7. Base Paper Color & Functional Extras */}
            <div className="bg-white rounded-3xl p-6 sm:p-7 border border-stone-200/90 shadow-sm space-y-5">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-stone-900">
                  7. Paper Base Color & Reinforcements
                </h3>
                <p className="text-[11px] text-stone-500 mt-0.5">
                  Select base paper shade and optional interior barriers.
                </p>
              </div>

              {/* Color Swatches */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {activeColors.map((col) => (
                  <button
                    key={col.id}
                    type="button"
                    onClick={() => setPaperColor(col.id)}
                    className={`p-3 rounded-2xl border text-center transition-all cursor-pointer ${
                      paperColor === col.id
                        ? "border-[#1E3B2E] ring-2 ring-[#1E3B2E]/20 bg-white shadow-2xs"
                        : "border-stone-200 hover:border-stone-300 bg-white"
                    }`}
                  >
                    <div
                      className="w-8 h-8 rounded-full mx-auto mb-2 shadow-xs border"
                      style={{ backgroundColor: col.bgHex, borderColor: col.borderHex }}
                    />
                    <span className="text-[11px] font-bold text-stone-800 block leading-tight">
                      {col.name}
                    </span>
                    <span className="text-[10px] font-mono text-stone-500 mt-0.5 block">
                      {col.surcharge > 0 ? `+${col.surcharge.toFixed(2)} ETB` : "Included"}
                    </span>
                  </button>
                ))}
              </div>

              {/* Reinforcement checkboxes */}
              <div className="pt-3 border-t border-stone-100 space-y-3">
                <label className="flex items-start gap-3 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={hasBottomCard}
                    onChange={(e) => setHasBottomCard(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded text-[#1E3B2E] focus:ring-[#1E3B2E] accent-[#1E3B2E]"
                  />
                  <div>
                    <span className="text-xs font-bold text-stone-900 block">Heavy Base Cardboard Insert</span>
                    <span className="text-[11px] text-stone-500 block">
                      Reinforced 350 GSM cardboard insert at the bottom for heavy bottles, apparel, and structural stability.
                    </span>
                  </div>
                </label>

                <label className="flex items-start gap-3 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={hasFoodLining}
                    onChange={(e) => setHasFoodLining(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded text-[#1E3B2E] focus:ring-[#1E3B2E] accent-[#1E3B2E]"
                  />
                  <div>
                    <span className="text-xs font-bold text-stone-900 block">Food-Grade Greaseproof Barrier</span>
                    <span className="text-[11px] text-stone-500 block">
                      Internal food-contact coating resistant to bakery butter, oils, and warm pastries.
                    </span>
                  </div>
                </label>
              </div>
            </div>

            {/* 8. Turnaround Urgency (Admin Controlled) */}
            </>}
            <div className="bg-white rounded-3xl p-6 sm:p-7 border border-stone-200/90 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-stone-900">
                    8. Production Urgency & Schedule *
                  </h3>
                  <p className="text-[11px] text-stone-500 mt-0.5">
                    Lead times calibrated to plant production capacity in Addis Ababa.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {activeTurnarounds.map((t) => {
                  const isSelected = urgency === `${t.label} (${t.days})` || urgency === t.label || urgency.includes(t.days) || urgency.includes(t.label);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setUrgency(`${t.label} (${t.days})`)}
                      className={`p-4 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                        isSelected
                          ? "border-[#1E3B2E] bg-[#1E3B2E]/5 ring-2 ring-[#1E3B2E]/20 shadow-xs"
                          : "border-stone-200 hover:border-stone-300 bg-white"
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <div className="flex items-center gap-1.5">
                            <Clock size={14} className="text-[#1E3B2E]" />
                            <span className="font-bold text-xs text-stone-900">{t.label}</span>
                          </div>
                          {t.badge && (
                            <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">
                              {t.badge}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono font-bold text-[#8C4B31] mb-1">
                          {t.days} {t.multiplier > 1.0 ? `(×${t.multiplier.toFixed(2)})` : "(Standard rate)"}
                        </div>
                        <p className="text-[11px] text-stone-500 leading-snug">{t.description}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 9. Brand Logo, Reference Picture, Bag Print Copy & Artwork */}
            {isBag && <>
            <div className="bg-white rounded-3xl p-6 sm:p-7 border border-stone-200/90 shadow-sm space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-stone-900">
                    9. Logo, Reference Picture &amp; Print Parts
                  </h3>
                  <p className="text-[11px] text-stone-500 mt-0.5">
                    Upload your Brand Logo (previewed live on the bag), an inspiration photo/picture, and specify print copy &amp; ink colors. Our factory engineers see every single part.
                  </p>
                </div>

                <div className="flex items-center gap-1 bg-stone-100 p-1 rounded-xl text-xs font-semibold shrink-0 self-start">
                  <button
                    type="button"
                    onClick={() => setArtworkMode("upload")}
                    className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                      artworkMode === "upload" ? "bg-white text-stone-900 shadow-xs" : "text-stone-500"
                    }`}
                  >
                    Upload Files
                  </button>
                  <button
                    type="button"
                    onClick={() => setArtworkMode("need-draft")}
                    className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                      artworkMode === "need-draft" ? "bg-white text-stone-900 shadow-xs" : "text-stone-500"
                    }`}
                  >
                    Draft Dieline For Me
                  </button>
                </div>
              </div>

              {/* Dual Part Uploads: Logo + Reference Bag Picture */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Part A: Brand Logo */}
                <div className="p-4 rounded-2xl border border-stone-200 bg-[#FAF7F2] space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-stone-900 uppercase tracking-wider flex items-center gap-1.5">
                      <Sparkles size={13} className="text-[#1E3B2E]" />
                      <span>Part A: Brand Logo</span>
                    </span>
                    <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-white border border-stone-200 text-stone-600">
                      PNG / JPG / WEBP / PDF
                    </span>
                  </div>
                  <label className="border-2 border-dashed border-stone-300 hover:border-[#1E3B2E] bg-white rounded-xl p-4 flex flex-col items-center justify-center cursor-pointer transition-colors text-center">
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,application/pdf"
                      className="hidden"
                      onChange={handleLogoChange}
                    />
                    {logoPreview ? (
                      <div className="flex items-center gap-2.5">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={logoPreview} alt="Logo Preview" className="w-12 h-12 object-contain rounded border border-stone-200" />
                        <div className="text-left">
                          <span className="block text-xs font-bold text-emerald-800 truncate max-w-[140px]">{logoFile?.name}</span>
                          <span className="text-[10px] text-stone-500">Shown on live bag</span>
                        </div>
                      </div>
                    ) : logoFile ? (
                      <span className="text-xs font-bold text-emerald-800">{logoFile.name}</span>
                    ) : (
                      <div className="space-y-1">
                        <ImageIcon size={22} className="mx-auto text-[#1E3B2E]" />
                        <span className="block text-xs font-bold text-stone-800">Upload Your Logo</span>
                        <span className="block text-[10px] text-stone-500">Appears live on bag preview (max 4.5 MB)</span>
                      </div>
                    )}
                  </label>
                </div>

                {/* Part B: Reference Picture / Bag Inspiration Photo */}
                <div className="p-4 rounded-2xl border border-stone-200 bg-[#FAF7F2] space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-stone-900 uppercase tracking-wider flex items-center gap-1.5">
                      <ImageIcon size={13} className="text-[#8C4B31]" />
                      <span>Part B: Reference Picture / Style</span>
                    </span>
                    <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-white border border-stone-200 text-stone-600">
                      Optional Photo
                    </span>
                  </div>
                  <label className="border-2 border-dashed border-stone-300 hover:border-[#8C4B31] bg-white rounded-xl p-4 flex flex-col items-center justify-center cursor-pointer transition-colors text-center">
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,application/pdf"
                      className="hidden"
                      onChange={handleRefFileChange}
                    />
                    {refPreview ? (
                      <div className="flex items-center gap-2.5">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={refPreview} alt="Reference Preview" className="w-12 h-12 object-cover rounded border border-stone-200" />
                        <div className="text-left">
                          <span className="block text-xs font-bold text-emerald-800 truncate max-w-[140px]">{refFile?.name}</span>
                          <span className="text-[10px] text-stone-500">Sent to admin review</span>
                        </div>
                      </div>
                    ) : refFile ? (
                      <span className="text-xs font-bold text-emerald-800">{refFile.name}</span>
                    ) : (
                      <div className="space-y-1">
                        <Upload size={22} className="mx-auto text-[#8C4B31]" />
                        <span className="block text-xs font-bold text-stone-800">Upload Reference Photo</span>
                        <span className="block text-[10px] text-stone-500">Bag inspiration photo or sketch (max 4.5 MB)</span>
                      </div>
                    )}
                  </label>
                </div>
              </div>

              {/* Part C: Front Text, Side Gusset Text, Ink Color & Placement */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-stone-700 mb-1">
                    Front Tagline / Subtext
                  </label>
                  <input
                    type="text"
                    value={frontSubtext}
                    onChange={(e) => setFrontSubtext(e.target.value)}
                    placeholder="e.g. Ethiopian Arabica"
                    className="form-input text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-stone-700 mb-1">
                    Side / Hang-Tag Copy
                  </label>
                  <input
                    type="text"
                    value={sideText}
                    onChange={(e) => setSideText(e.target.value)}
                    placeholder="e.g. @mybrand / Phone"
                    className="form-input text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-stone-700 mb-1">
                    Logo / Print Ink Color
                  </label>
                  <select
                    value={inkColor}
                    onChange={(e) => setInkColor(e.target.value)}
                    className="form-input text-xs font-semibold"
                  >
                    <option value="Default Contrast">Auto Contrast Ink</option>
                    <option value="Matte Black Ink">Matte Black Ink</option>
                    <option value="Forest Green Ink">Forest Green Ink</option>
                    <option value="White Soy Ink">White Soy Ink</option>
                    <option value="Gold Foil">Metallic Gold Foil</option>
                    <option value="Copper Foil">Metallic Copper Foil</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-stone-700 mb-1">
                    Logo Position on Bag
                  </label>
                  <select
                    value={logoPlacement}
                    onChange={(e) => setLogoPlacement(e.target.value as "center" | "upper" | "lower")}
                    className="form-input text-xs font-semibold"
                  >
                    <option value="center">Center Emblem</option>
                    <option value="upper">Upper Panel</option>
                    <option value="lower">Lower Accent</option>
                  </select>
                </div>
              </div>

              {artworkMode === "upload" ? (
                <div>
                  <label className="border-2 border-dashed border-stone-300 hover:border-[#1E3B2E] bg-[#FAF7F2] hover:bg-white rounded-2xl p-6 flex flex-col items-center justify-center cursor-pointer transition-colors text-center">
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,application/pdf"
                      className="hidden"
                      onChange={handleFileChange}
                    />
                    <Upload size={28} className="text-[#1E3B2E] mb-2" />
                    {file ? (
                      <div>
                        <p className="text-xs font-bold text-emerald-800 flex items-center justify-center gap-1.5">
                          <FileCheck size={16} />
                          <span>{file.name}</span>
                        </p>
                        <p className="text-[11px] text-stone-500 mt-1">
                          {(file.size / 1024).toFixed(1)} KB • Click to change full artwork / dieline
                        </p>
                      </div>
                    ) : (
                      <div>
                        <p className="text-xs font-bold text-stone-800">
                          Full Artwork / CAD Dieline File (PDF, PNG, JPG, WEBP)
                        </p>
                        <p className="text-[11px] text-stone-500 mt-1">
                          PDF vector export or high-res artwork up to 4.5 MB (optional if you uploaded logo/photo above)
                        </p>
                      </div>
                    )}
                  </label>

                  {filePreview && (
                    <div className="mt-3 p-3 bg-stone-50 rounded-2xl border border-stone-200 flex items-center gap-3">
                      <img
                        src={filePreview}
                        alt="Artwork preview"
                        className="w-14 h-14 object-contain rounded-xl border border-stone-200 bg-white"
                      />
                      <span className="text-xs text-stone-600 font-medium">Artwork loaded for factory preflight review</span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-4 bg-amber-50/70 rounded-2xl border border-amber-200 text-xs text-stone-700 space-y-1">
                  <p className="font-bold text-amber-900 flex items-center gap-1.5">
                    <Sparkle size={14} className="text-[#8C4B31]" />
                    <span>Complimentary Dieline Drafting Service</span>
                  </p>
                  <p>
                    No vector CAD software needed! Our plant engineers will review your live bag preview, uploaded logo/reference picture, dimensions, paper color, and notes, and confirm feasibility with &ldquo;We Can Do It!&rdquo;.
                  </p>
                </div>
              )}

              {/* Special Instructions */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-stone-700 mb-1.5">
                  Branding Notes &amp; Special Instructions
                </label>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g., Centered logo on both front and back. Traditional Tibeb decorative borders along the top lip. White kraft interior."
                  rows={3}
                  className="form-input text-xs"
                />
              </div>
            </div>

            {/* 10. Customer Contact Person & Delivery Address */}
            </>}
            {!isBag && <label className="block rounded-2xl bg-white p-5 text-sm font-bold">Factory notes<textarea className="form-input mt-2" value={notes} onChange={e=>setNotes(e.target.value)} maxLength={4000} placeholder="Packing requirements, intended use, or delivery questions"/></label>}
            <div className="bg-white rounded-3xl p-6 sm:p-7 border border-stone-200/90 shadow-sm space-y-4">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-stone-900 flex items-center gap-2">
                  <User size={15} className="text-[#1E3B2E]" />
                  <span>10. Contact Person & Delivery Address *</span>
                </h3>
                <p className="text-[11px] text-stone-500 mt-0.5">
                  Enter your contact details and destination so our plant logistics desk can coordinate your quotation and delivery.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1">
                    Contact Person / Full Name *
                  </label>
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="e.g. Abebe Bikila / Meron Tadesse"
                    className="form-input text-xs"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1">
                    Direct Phone Number *
                  </label>
                  <input
                    type="tel"
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    placeholder="e.g. 0911 234 567 or +251 9..."
                    className="form-input text-xs font-mono"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1">
                    Company / Registered Brand
                  </label>
                  <input
                    type="text"
                    value={companyBrand}
                    onChange={(e) => setCompanyBrand(e.target.value)}
                    placeholder="e.g. Tomoca Coffee PLC / Personal Run"
                    className="form-input text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1">
                    Delivery Address / Plant Pickup Destination *
                  </label>
                  <input
                    type="text"
                    value={deliveryAddress}
                    onChange={(e) => setDeliveryAddress(e.target.value)}
                    placeholder="e.g. Addis Ababa, Bole Sub-City (or Factory Collection)"
                    className="form-input text-xs"
                    required
                  />
                </div>
              </div>
            </div>

          </div>

          {/* Right Column: Live Bag Mockup & Dynamic Quotation Sticky (5 Cols) */}
          <div className="lg:col-span-5 lg:sticky lg:top-28 space-y-6">
            
            {/* Live Interactive Mockup Card */}
            <div className="bg-white rounded-3xl p-6 sm:p-7 border border-stone-200 shadow-md space-y-5">
              {/* MODE 1: Live Interactive Mockup Visualizer (Option 1: Design Online ONLY) */}
              {!isBag ? <div className="hidden lg:block">{boxPreview}</div> : studioMode === "visual_builder" ? (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#8C4B31] flex items-center gap-1.5">
                      <Sparkles size={14} />
                      <span>Live Bag Visualizer</span>
                    </span>
                    <span className="text-[10px] font-bold bg-stone-100 text-stone-600 px-2.5 py-0.5 rounded-full">
                      Real-time render
                    </span>
                  </div>

                  {/* Mockup Canvas */}
                  <div className="hidden lg:block">{bagPreview}</div>
                  <details><summary className="cursor-pointer text-xs font-bold text-[#1E3B2E]">Inspect flat artwork proof</summary>
                  <div className="relative w-full h-96 rounded-2xl bg-gradient-to-b from-stone-100 to-stone-200/70 border border-stone-200/80 flex flex-col items-center justify-center p-6 overflow-hidden shadow-inner">
                    
                    {/* Background Shadow */}
                    <div className="absolute bottom-6 w-52 h-4 bg-black/20 blur-md rounded-full pointer-events-none" />

                    {/* Bag Body Simulation */}
                    <div
                      className="relative w-48 sm:w-52 h-68 rounded-md shadow-2xl border flex flex-col items-center justify-between p-4 transition-all duration-300"
                      style={{
                        backgroundColor: selectedColorMeta.bgHex,
                        borderColor: selectedColorMeta.borderHex,
                      }}
                    >
                      {/* Handle Graphic */}
                      {handleType !== "No Handles (Fold-Over)" && (
                        <div 
                          className="absolute -top-11 left-1/2 -translate-x-1/2 w-24 h-16 border-4 rounded-t-full transition-all pointer-events-none drop-shadow-xs"
                          style={{
                            borderColor: handleType.includes("Cotton")
                              ? "#E8E2D9"
                              : handleType.includes("Satin")
                              ? "#D4AF37"
                              : "#8A6946",
                            borderBottom: "none",
                          }}
                        />
                      )}

                      {/* Top Fold / Gusset Line & Side Hang Tag */}
                      <div className="w-full h-2 border-b border-black/15 opacity-60" />
                      {sideText.trim() && (
                        <div className="absolute -right-2 top-8 bg-amber-50 border border-amber-300 text-stone-800 px-2 py-0.5 rounded text-[9px] font-bold shadow-xs max-w-[95px] truncate">
                          {sideText.trim()}
                        </div>
                      )}

                      {/* Complete Center Brand & Typography Placement (Logo + Brand Name + Finish) */}
                      <div
                        className={`text-center w-full px-2 flex flex-col items-center justify-center gap-1.5 ${
                          logoPlacement === "upper"
                            ? "mb-auto pt-2"
                            : logoPlacement === "lower"
                            ? "mt-auto pb-2"
                            : "my-auto"
                        }`}
                      >
                        {(logoPreview || filePreview) && (
                          <div className="p-1 rounded-md bg-white/55 backdrop-blur-xs border border-white/50 shadow-xs max-w-full">
                            <img
                              src={logoPreview || filePreview || ""}
                              alt="Brand Logo"
                              className="max-h-14 max-w-full mx-auto object-contain drop-shadow-xs"
                            />
                          </div>
                        )}

                        <div className="w-full">
                          <span className={`font-serif text-sm font-black block tracking-wide truncate drop-shadow-xs ${selectedColorMeta.textClass}`}>
                            {companyBrand.trim() || title.trim() || "Brand Name Here"}
                          </span>
                          {frontSubtext.trim() && (
                            <span className={`text-[10px] font-semibold block truncate opacity-85 ${selectedColorMeta.textClass}`}>
                              {frontSubtext.trim()}
                            </span>
                          )}
                          <span className={`text-[10px] uppercase font-bold tracking-widest block opacity-75 mt-0.5 ${selectedColorMeta.textClass}`}>
                            {printFinish.split(" ")[0]}{inkColor !== "Default Contrast" ? ` • ${inkColor}` : " Finish"}
                          </span>
                        </div>

                        <div className="mt-1 px-2 py-0.5 rounded-full bg-black/10 text-[9px] font-semibold tracking-wider text-black/70 flex items-center gap-1">
                          <span>{hasBottomCard ? "350g Base" : "Std Base"}</span>
                          <span>•</span>
                          <span>{hasFoodLining ? "Food Liner" : "100% Recyclable"}</span>
                        </div>
                      </div>

                      {/* Bottom Gusset & Technical Specs Indicator */}
                      <div className="w-full flex justify-between items-center text-[10px] text-black/60 font-mono font-bold pt-2 border-t border-black/15">
                        <span>{gsm} GSM</span>
                        <span>{activeDimensions.split(" ")[0]}</span>
                      </div>
                    </div>

                    {/* Technical Floating Badge Details */}
                    <div className="absolute bottom-2 left-3 right-3 flex items-center justify-between text-[10px] text-stone-500 font-medium px-2">
                      <span className="truncate max-w-[120px]">{selectedColorMeta.name}</span>
                      <span className="truncate max-w-[140px]">{handleType.split(" ")[0]}</span>
                    </div>
                   </div></details>
                 </>
               ) : (
                 /* MODE 2: CAD Vector Preflight Inspection */
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#8C4B31] flex items-center gap-1.5">
                      <Upload size={14} />
                      <span>Vector CAD Intake</span>
                    </span>
                    <span className="text-[10px] font-bold bg-[#1E3B2E]/10 text-[#1E3B2E] px-2.5 py-0.5 rounded-full">
                      Fast-Track Dieline
                    </span>
                  </div>

                  <div className="p-5 rounded-2xl bg-[#FAF7F2] border border-stone-200/90 space-y-4">
                    <div>
                      <h4 className="font-serif text-base font-bold text-stone-900">
                        Direct Prepress Dieline Inspection
                      </h4>
                      <p className="text-xs text-stone-500 mt-1 leading-relaxed">
                        Send a PDF, PNG, JPEG or WebP for the factory to review.
                      </p>
                    </div>

                    {file ? (
                      <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-3">
                        <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
                        <div className="overflow-hidden flex-1">
                          <span className="block text-xs font-bold text-emerald-950 truncate">
                            {file.name}
                          </span>
                          <span className="text-[10px] text-emerald-700 font-medium">Ready for CAD dieline verification</span>
                        </div>
                      </div>
                    ) : (
                      <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex items-center gap-3">
                        <Info size={18} className="text-amber-700 shrink-0" />
                        <div className="text-xs text-amber-900">
                          <span className="font-bold block">No file uploaded yet</span>
                          <span className="text-[11px]">Upload your production artwork file in Step 1</span>
                        </div>
                      </div>
                    )}

                    {/* Preflight Checklist */}
                    <div className="space-y-2 pt-2 border-t border-stone-200">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-stone-500 block">
                        Prepress Engineering Standards:
                      </span>
                      <ul className="space-y-1.5 text-xs text-stone-700 font-medium">
                        <li className="flex items-center gap-2">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#1E3B2E]" />
                          <span>Vector cutlines & crease channels separated</span>
                        </li>
                        <li className="flex items-center gap-2">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#1E3B2E]" />
                          <span>Minimum 3mm bleed margin outside trim</span>
                        </li>
                        <li className="flex items-center gap-2">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#1E3B2E]" />
                          <span>All fonts outlined / converted to vector curves</span>
                        </li>
                        <li className="flex items-center gap-2">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#1E3B2E]" />
                          <span>CMYK or Pantone Spot ink separations</span>
                        </li>
                      </ul>
                    </div>

                    <div className="pt-2 text-[11px] text-stone-500 flex items-center gap-1.5">
                      <ShieldCheck size={14} className="text-[#1E3B2E]" />
                      <span>Free engineering preflight analysis & proof within 24h</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Dynamic Quotation Card */}
              <div className="p-5 bg-[#FAF7F2] rounded-2xl border border-stone-200/90 space-y-3">
                {isBag ? <>
                <div className="flex items-baseline justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-stone-700">Estimated Unit Cost:</span>
                  <span className="font-mono text-xl font-bold text-[#8C4B31]">
                    ~{unitPriceEstimate.toFixed(2)} ETB <span className="text-xs font-normal text-stone-500">/ bag</span>
                  </span>
                </div>

                <div className="flex items-baseline justify-between pt-2 border-t border-stone-200">
                  <span className="text-xs font-bold uppercase tracking-wider text-stone-900">Total Investment:</span>
                  <span className="font-mono text-2xl font-bold text-[#1E3B2E]">
                    {totalPriceEstimate.toLocaleString()} ETB
                  </span>
                </div>
                
                <p className="text-[10px] text-stone-500 leading-snug">
                   * Dynamic estimation for {effectiveCount.toLocaleString()} pcs based on chosen GSM, handles, and print technique. Binding formal proof confirmed upon submission.
                 </p>
                </> : <div><strong className="text-[#1E3B2E]">Factory quote required</strong><p className="mt-1 text-xs">{effectiveCount.toLocaleString()} units · {activeDimensions}. The owner will confirm the price, lead time and payment instructions after review.</p></div>}

                <button
                  type="button"
                  onClick={handleCopySpec}
                  className="w-full py-2.5 px-3 rounded-xl border border-stone-300 hover:border-stone-400 bg-white text-stone-700 hover:bg-stone-50 text-[11px] font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs mt-1"
                  title="Copy full technical specification to clipboard"
                >
                  {copiedSpec ? (
                    <>
                      <Check size={14} className="text-emerald-600" />
                      <span className="text-emerald-800">Specs Copied to Clipboard!</span>
                    </>
                  ) : (
                    <>
                      <Copy size={14} className="text-stone-500" />
                      <span>Copy Spec Sheet (for Procurement)</span>
                    </>
                  )}
                </button>
              </div>

              {/* Submit CTA (One Clear Main Action) */}
              <div>
                <button
                  type="submit"
                  disabled={isSubmitting || !title.trim()}
                  className="w-full py-4 px-5 bg-[#8C4B31] hover:bg-[#1E3B2E] text-white text-xs font-bold uppercase tracking-wider rounded-xl disabled:opacity-50 flex items-center justify-center gap-2 shadow-lg transition-all cursor-pointer"
                >
                  {isSubmitting ? (
                    <>
                      <Sparkles size={16} className="animate-spin" />
                      <span>{isAm ? "በመላክ ላይ..." : "Submitting..."}</span>
                    </>
                  ) : (
                    <>
                      <Package size={16} />
                      <span>
                        {resubmitId
                          ? isAm
                            ? "ዲዛይኑን እንደገና ይላኩ"
                            : "Resubmit Engineering Quote"
                          : isAm
                          ? "የዋጋ ግምት ይጠይቁ"
                          : "Submit Engineering Quote"}
                      </span>
                    </>
                  )}
                </button>

                <p className="text-[11px] text-center text-[#746f67] mt-2.5 font-medium">
                  {isAm
                    ? "ነፃ የምህንድስና ግምገማ። ዋጋውን እስኪቀበሉ ክፍያ አይጠየቅም።"
                    : "Free engineering consultation. No upfront commitment required."}
                </p>
              </div>

            </div>

          </div>

        </form>

      </div>

      <StickyBottomBar>
        <div className="flex flex-col">
          <span className="text-[9px] text-stone-500 font-bold uppercase tracking-wider">Estimated Quote</span>
          <span className="text-base font-serif font-bold text-[#8C4B31] leading-tight">
            {isBag ? `${totalPriceEstimate.toLocaleString()} ETB` : "Factory quote"}
          </span>
          <span className="text-[9px] text-stone-400">{effectiveCount.toLocaleString()} pcs · Direct Factory Tier</span>
        </div>
        <button
          type="button"
          onClick={() => {
             const form = document.querySelector<HTMLFormElement>("#factory-design-brief");
            if (form) form.requestSubmit();
          }}
          disabled={isSubmitting || !title.trim()}
          className="bg-[#8C4B31] hover:bg-[#1E3B2E] text-white font-bold touch-target text-xs px-5 py-2.5 rounded-xl disabled:opacity-50 flex items-center gap-1.5 cursor-pointer shadow-md"
        >
          <span>
            {isSubmitting
              ? isAm
                ? "በመላክ ላይ..."
                : "Submitting..."
              : resubmitId
              ? isAm
                ? "እንደገና ይላኩ"
                : "Resubmit"
              : isAm
              ? "ዋጋ ይጠይቁ"
              : "Submit Quote"}
          </span>
          <ArrowRight size={14} />
        </button>
      </StickyBottomBar>
    </div>
  );
}

function RoutedDesignForm() {
  const query=useSearchParams();
  return <DesignSubmissionForm key={query.toString()}/>;
}

export default function DesignSubmissionPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen pt-24 pb-20 bg-[#F9F6F0] flex items-center justify-center">
          <div className="flex items-center gap-2 text-stone-600 font-bold text-sm">
            <RefreshCw size={18} className="animate-spin text-[#1E3B2E]" />
            <span>Loading Packaging Design Studio...</span>
          </div>
        </div>
      }
    >
      <RoutedDesignForm />
    </Suspense>
  );
}
