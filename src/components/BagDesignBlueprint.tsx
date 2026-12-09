"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Layers,
  Palette,
  PenTool,
  Ruler,
  Scale,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { DEFAULT_STUDIO_CONFIG } from "@/utils/designPricing";
import { sanitizeHref } from "@/utils/validation";
import BoxPreview from "@/components/BoxPreview";
import PaperBagPreview from "@/components/PaperBagPreview";
import { normalizeProductType, type ProductType } from "@/utils/productTypes";

export interface DesignRecordForBlueprint {
  id: string;
  title: string;
  product_type?: ProductType;
  file_path: string;
  description?: string;
  quantity?: string;
  dimensions?: string;
  gsm?: number;
  handle_type?: string;
  print_finish?: string;
  urgency?: string;
  specs_json?: any;
}

function parseSpecsObject(design: DesignRecordForBlueprint): Record<string, any> {
  let specsObj: Record<string, any> = {};
  try {
    if (design.specs_json) {
      specsObj =
        typeof design.specs_json === "string"
          ? JSON.parse(design.specs_json)
          : design.specs_json;
    }
  } catch {}

  let parsedDesc: Record<string, any> = {};
  try {
    if (design.description && design.description.trim().startsWith("{")) {
      parsedDesc = JSON.parse(design.description);
    }
  } catch {}

  return { ...parsedDesc, ...specsObj };
}

function isRealStoragePath(path: unknown): path is string {
  return (
    typeof path === "string" &&
    path.trim().length > 0 &&
    path.trim() !== "spec-draft-pending-artwork" &&
    !path.startsWith("qr-ref://")
  );
}

function isPdfPath(path: string): boolean {
  return path.toLowerCase().endsWith(".pdf");
}

function resolveInkHex(inkLabel?: string, printFinish?: string, defaultTextClass?: string): string {
  const combined = `${inkLabel || ""} ${printFinish || ""}`.toLowerCase();
  if (combined.includes("gold")) return "#C69C3A";
  if (combined.includes("copper")) return "#A45A36";
  if (combined.includes("silver")) return "#9CA3AF";
  if (combined.includes("white")) return "#FFFFFF";
  if (combined.includes("forest") || combined.includes("green")) return "#1E3B2E";
  if (combined.includes("black") || combined.includes("dark")) return "#1C1917";
  return defaultTextClass?.includes("white") ? "#FFFFFF" : "#1C1917";
}

export default function BagDesignBlueprint({
  design,
  compact = false,
}: {
  design: DesignRecordForBlueprint;
  compact?: boolean;
}) {
  const specs = useMemo(() => parseSpecsObject(design), [design]);
  const parts = specs.design_parts || specs.designParts || {};

  const paperColorName =
    parts.paperColor || specs.paperColor || specs.paperShade || "Natural Brown Kraft";
  const matchedPaper =
    DEFAULT_STUDIO_CONFIG.paper_colors.find(
      (c) =>
        c.id.toLowerCase() === String(paperColorName).toLowerCase() ||
        c.name.toLowerCase() === String(paperColorName).toLowerCase()
    ) || DEFAULT_STUDIO_CONFIG.paper_colors[0];

  const bgHex = parts.paperColorHex || specs.paperColorHex || matchedPaper.bgHex;
  const borderHex = parts.paperBorderHex || specs.paperBorderHex || matchedPaper.borderHex;
  const isDarkPaper = matchedPaper.textClass?.includes("white") || bgHex.toLowerCase() === "#1c1917" || bgHex.toLowerCase() === "#1e3b2e";

  const handleLabel = parts.handleType || design.handle_type || "Twisted Kraft Cord";
  const handleLower = handleLabel.toLowerCase();
  const handleColorHex =
    parts.handleColorHex ||
    (handleLower.includes("cotton")
      ? "#E8E2D9"
      : handleLower.includes("satin")
      ? "#D4AF37"
      : handleLower.includes("flat")
      ? "#9B7653"
      : "#7A5B3E");

  const printLabel = parts.printFinish || design.print_finish || "1-Color Soy Screenprint";
  const inkColorName = parts.inkColor || specs.inkColor || "";
  const inkHex = resolveInkHex(inkColorName, printLabel, isDarkPaper ? "text-white" : "");

  const frontHeadline =
    parts.frontHeadline || specs.companyBrand || design.title || "Custom Brand Packaging";
  const frontSubtext = parts.frontSubtext || specs.tagline || "";
  const sideText = parts.sideText || specs.sideText || "";
  const logoPlacement = parts.logoPlacement || "center";

  const hasBottomCard =
    parts.hasBottomCard !== undefined
      ? Boolean(parts.hasBottomCard)
      : specs.hasBottomCard !== undefined
      ? Boolean(specs.hasBottomCard)
      : true;
  const hasFoodLining =
    parts.hasFoodLining !== undefined
      ? Boolean(parts.hasFoodLining)
      : Boolean(specs.hasFoodLining);

  const logoPath = isRealStoragePath(specs.logo_file_path)
    ? specs.logo_file_path
    : isRealStoragePath(design.file_path) && !isPdfPath(design.file_path)
    ? design.file_path
    : null;

  const assetSlots = useMemo(() => {
    const seen = new Set<string>();
    const list: { key: string; label: string; badge: string; path: string }[] = [];

    const pushSlot = (key: string, label: string, badge: string, path: unknown) => {
      if (!isRealStoragePath(path) || seen.has(path)) return;
      seen.add(path);
      list.push({ key, label, badge, path });
    };

    pushSlot("logo", "Brand Logo Asset", "Front Placement", specs.logo_file_path);
    pushSlot("reference", "Reference Picture / Inspiration", "Visual Guide", specs.reference_image_path);
    pushSlot("dieline", "CAD Dieline / Primary Artwork", "Production File", specs.dieline_file_path || design.file_path);
    return list;
  }, [specs.logo_file_path, specs.reference_image_path, specs.dieline_file_path, design.file_path]);

  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});
  const [loadingUrls, setLoadingUrls] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (assetSlots.length === 0) {
      setSignedUrls({});
      return;
    }

    setLoadingUrls(true);
    Promise.all(
      assetSlots.map(async (slot) => {
        try {
          const res = await fetch(
            `/api/storage/signed-url?bucket=designs&path=${encodeURIComponent(slot.path)}`
          );
          const data = await res.json();
          return [slot.path, res.ok && data?.signedUrl ? data.signedUrl : ""] as const;
        } catch {
          return [slot.path, ""] as const;
        }
      })
    ).then((entries) => {
      if (cancelled) return;
      const map: Record<string, string> = {};
      for (const [p, url] of entries) {
        if (url) map[p] = url;
      }
      setSignedUrls(map);
      setLoadingUrls(false);
    });

    return () => {
      cancelled = true;
    };
  }, [assetSlots]);

  const logoSignedUrl = logoPath ? signedUrls[logoPath] : "";

  const plainNotes = useMemo(() => {
    if (!design.description) return "";
    if (design.description.trim().startsWith("{")) {
      return specs.notes || "";
    }
    return design.description;
  }, [design.description, specs.notes]);

  const type = normalizeProductType(design.product_type || specs.product_type);
  if (type !== "paper_bag") return <div className="grid gap-4 md:grid-cols-2 items-start">
    <BoxPreview type={type} length={specs.length_mm} width={specs.width_mm} height={specs.height_mm} flute={specs.flute_grade} closure={specs.closure_type} capacity={specs.capacity} brand={frontHeadline} quantity={design.quantity}/>
    <div className="space-y-3 rounded-2xl border border-stone-200 p-4 text-sm"><h3 className="font-serif text-lg font-bold text-[#1E3B2E]">Factory specification</h3><p>{design.dimensions} · {design.quantity}</p><p>{design.urgency}</p>{plainNotes && <p>{plainNotes}</p>}
      {type === "corrugated_box" && assetSlots.map(slot => signedUrls[slot.path] ? <a key={slot.path} className="block underline" href={signedUrls[slot.path]} target="_blank" rel="noreferrer">Open {slot.label}</a> : <p key={slot.path}>{slot.label}: {loadingUrls ? "Loading…" : "File unavailable"}</p>)}
    </div></div>;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left: Visual Bag Preview (4 Cols) */}
      <div className="lg:col-span-5 bg-[#FAF7F2] rounded-2xl border border-stone-200/90 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#8C4B31] flex items-center gap-1.5">
            <Sparkles size={12} />
            <span>Complete Bag Visual Blueprint</span>
          </span>
          <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-white border border-stone-200 text-stone-700">
            {design.gsm || 220} GSM
          </span>
        </div>

        {/* Visual Bag Simulation Canvas */}
        <PaperBagPreview width={Number(specs.size_config?.width)||26} height={Number(specs.size_config?.height)||32} gusset={Number(specs.size_config?.gusset)||10} color={bgHex} handle={handleLabel} brand={frontHeadline} ink={inkHex} gsm={design.gsm} subtitle={frontSubtext} placement={logoPlacement} logo={logoPath && !isPdfPath(logoPath) ? logoSignedUrl : undefined}/>
        <details><summary className="cursor-pointer text-xs font-bold">View flat artwork proof</summary>
        <div
          className={`relative w-full ${
            compact ? "h-64" : "h-80"
          } rounded-2xl bg-gradient-to-b from-stone-100 to-stone-200/70 border border-stone-200/80 flex flex-col items-center justify-center p-4 overflow-hidden shadow-inner`}
        >
          {/* Ambient floor shadow */}
          <div className="absolute bottom-5 w-44 h-3.5 bg-black/20 blur-md rounded-full pointer-events-none" />

          {/* Bag Body */}
          <div
            className="relative w-40 sm:w-44 h-52 sm:h-56 rounded-md shadow-xl border flex flex-col items-center justify-between p-3.5 transition-all"
            style={{
              backgroundColor: bgHex,
              borderColor: borderHex,
            }}
          >
            {/* Handles */}
            {!handleLower.includes("no handle") && !handleLower.includes("fold-over") && !handleLower.includes("die-cut") && (
              <div
                className="absolute -top-9 left-1/2 -translate-x-1/2 w-20 h-12 border-4 rounded-t-full pointer-events-none drop-shadow-xs"
                style={{
                  borderColor: handleColorHex,
                  borderBottom: "none",
                }}
              />
            )}

            {/* Die-cut handle cutout */}
            {handleLower.includes("die-cut") && (
              <div className="w-12 h-2.5 rounded-full bg-stone-200/90 border border-black/15 mt-0.5 shadow-inner" />
            )}

            {/* Side Hang Tag / Side Copy Badge */}
            {sideText && (
              <div className="absolute -right-2 top-8 bg-amber-50 border border-amber-300 text-stone-800 px-1.5 py-0.5 rounded text-[8px] font-bold shadow-xs max-w-[85px] truncate">
                {sideText}
              </div>
            )}

            {/* Top Fold Line */}
            <div className="w-full h-1.5 border-b border-black/15 opacity-60" />

            {/* Front Center Branding Zone */}
            <div
              className={`w-full px-1 flex flex-col items-center text-center gap-1.5 ${
                logoPlacement === "upper"
                  ? "mb-auto pt-2"
                  : logoPlacement === "lower"
                  ? "mt-auto pb-2"
                  : "my-auto"
              }`}
            >
              {logoSignedUrl ? (
                <div className="p-1 rounded-lg bg-white/75 border border-black/10 shadow-2xs max-w-[110px]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={sanitizeHref(logoSignedUrl, "")}
                    alt="Customer Logo"
                    className="max-h-14 max-w-full mx-auto object-contain"
                  />
                </div>
              ) : isRealStoragePath(specs.logo_file_path) && isPdfPath(specs.logo_file_path) ? (
                <span className="px-2 py-0.5 rounded bg-white/80 text-[9px] font-bold text-stone-800 border border-stone-300">
                  PDF Logo Attached
                </span>
              ) : null}

              <div className="w-full">
                <span
                  className="font-serif text-xs sm:text-sm font-black block tracking-wide truncate"
                  style={{ color: inkHex }}
                >
                  {frontHeadline}
                </span>
                {frontSubtext && (
                  <span
                    className="text-[9px] font-semibold block truncate opacity-85"
                    style={{ color: inkHex }}
                  >
                    {frontSubtext}
                  </span>
                )}
                <span
                  className="text-[9px] uppercase font-bold tracking-widest block opacity-75 mt-0.5"
                  style={{ color: inkHex }}
                >
                  {printLabel.split(" ")[0]}
                  {inkColorName ? ` • ${inkColorName}` : ""}
                </span>
              </div>
            </div>

            {/* Bottom Reinforcement & Size Indicator */}
            <div
              className="w-full flex justify-between items-center text-[9px] font-mono font-bold pt-1.5 border-t border-black/15 opacity-75"
              style={{ color: inkHex }}
            >
              <span>{hasBottomCard ? "350g Base" : "Std Base"}</span>
              <span>{hasFoodLining ? "Food Liner" : `${design.gsm || 220} GSM`}</span>
            </div>
          </div>

          <div className="mt-3 flex items-center justify-between w-full px-1 text-[10px] text-stone-600 font-semibold">
            <span className="flex items-center gap-1 truncate">
              <span
                className="w-2.5 h-2.5 rounded-full border shrink-0"
                style={{ backgroundColor: bgHex, borderColor: borderHex }}
              />
              <span className="truncate">{paperColorName}</span>
            </span>
            <span className="truncate">{handleLabel}</span>
          </div>
        </div></details>
      </div>

      {/* Right: All Design Parts & Attached Pictures/Files (7 Cols) */}
      <div className="lg:col-span-7 space-y-4">
        {/* Structured Design Parts Grid */}
        <div className="bg-[#FAF7F2] rounded-2xl border border-stone-200/90 p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-stone-200/70 pb-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-stone-700 flex items-center gap-1.5">
              <Layers size={13} className="text-[#1E3B2E]" />
              <span>Every Design Part & Manufacturing Specification</span>
            </span>
            <span className="text-[10px] font-bold text-[#1E3B2E] bg-[#1E3B2E]/10 px-2.5 py-0.5 rounded-full">
              {specs.artworkMode === "need-draft" ? "Plant Dieline Draft Requested" : "Client Artwork Provided"}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="p-2.5 bg-white rounded-xl border border-stone-200/80">
              <span className="text-[9px] uppercase font-bold text-stone-400 flex items-center gap-1">
                <Ruler size={10} />
                <span>Size & Gusset</span>
              </span>
              <span className="font-bold text-stone-900 mt-0.5 block text-[11px] leading-snug">
                {design.dimensions || specs.dimensions || "Standard Size"}
              </span>
            </div>

            <div className="p-2.5 bg-white rounded-xl border border-stone-200/80">
              <span className="text-[9px] uppercase font-bold text-stone-400 flex items-center gap-1">
                <Palette size={10} />
                <span>Paper Color & GSM</span>
              </span>
              <span className="font-bold text-stone-900 mt-0.5 flex items-center gap-1.5 text-[11px]">
                <span
                  className="w-3 h-3 rounded-full border shrink-0"
                  style={{ backgroundColor: bgHex, borderColor: borderHex }}
                />
                <span className="truncate">
                  {design.gsm || 220} GSM • {paperColorName}
                </span>
              </span>
            </div>

            <div className="p-2.5 bg-white rounded-xl border border-stone-200/80">
              <span className="text-[9px] uppercase font-bold text-stone-400 flex items-center gap-1">
                <PenTool size={10} />
                <span>Handle Style</span>
              </span>
              <span className="font-bold text-stone-900 mt-0.5 block text-[11px] leading-snug">
                {handleLabel}
              </span>
            </div>

            <div className="p-2.5 bg-white rounded-xl border border-stone-200/80">
              <span className="text-[9px] uppercase font-bold text-stone-400 block">Print & Ink</span>
              <span className="font-bold text-stone-900 mt-0.5 block text-[11px] leading-snug">
                {printLabel}
                {inkColorName ? ` (${inkColorName})` : ""}
              </span>
            </div>

            <div className="p-2.5 bg-white rounded-xl border border-stone-200/80">
              <span className="text-[9px] uppercase font-bold text-stone-400 flex items-center gap-1">
                <ShieldCheck size={10} />
                <span>Reinforcements</span>
              </span>
              <span className="font-bold text-stone-900 mt-0.5 block text-[11px] leading-snug">
                {hasBottomCard ? "Bottom Board" : "Standard Fold"}
                {hasFoodLining ? " + Food Liner" : ""}
              </span>
            </div>

            <div className="p-2.5 bg-white rounded-xl border border-stone-200/80">
              <span className="text-[9px] uppercase font-bold text-stone-400 flex items-center gap-1">
                <Scale size={10} />
                <span>Batch & Turnaround</span>
              </span>
              <span className="font-bold text-stone-900 mt-0.5 block text-[11px] leading-snug">
                {design.quantity || "Custom"} • {design.urgency || "Standard"}
              </span>
            </div>
          </div>

          {/* Copy / Placement Details if entered */}
          {(frontHeadline || frontSubtext || sideText || specs.totalPriceEstimate) && (
            <div className="p-3 bg-white rounded-xl border border-stone-200/80 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-stone-700">
                <span>
                  <strong className="text-stone-900">Front Text:</strong> {frontHeadline}
                  {frontSubtext ? ` — "${frontSubtext}"` : ""}
                </span>
                {sideText && (
                  <span>
                    <strong className="text-stone-900">Side / Tag:</strong> {sideText}
                  </span>
                )}
                <span>
                  <strong className="text-stone-900">Placement:</strong>{" "}
                  <span className="capitalize">{logoPlacement}</span>
                </span>
              </div>

              {specs.totalPriceEstimate && (
                <span className="font-mono font-bold text-[#8C4B31] bg-amber-50 px-2.5 py-0.5 rounded-full border border-amber-200">
                  Client Est: {Number(specs.totalPriceEstimate).toLocaleString()} ETB
                </span>
              )}
            </div>
          )}

          {/* Customer Written Notes */}
          <div className="p-3 bg-white rounded-xl border border-stone-200/80 text-xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400 block mb-0.5">
              Customer Design Instructions & Branding Notes
            </span>
            <p className="text-stone-700 leading-relaxed">
              {plainNotes || "No extra written notes provided."}
            </p>
          </div>
        </div>

        {/* Auto-loaded Customer Uploaded Pictures, Logo & CAD Files */}
        <div className="bg-white rounded-2xl border border-stone-200/90 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-stone-700 flex items-center gap-1.5">
              <ImageIcon size={13} className="text-[#8C4B31]" />
              <span>Uploaded Design Images, Logo & Artwork ({assetSlots.length})</span>
            </span>
            {loadingUrls && (
              <span className="text-[10px] text-stone-400 font-medium">Loading previews...</span>
            )}
          </div>

          {assetSlots.length === 0 ? (
            <div className="p-4 rounded-xl bg-stone-50 border border-dashed border-stone-300 text-xs text-stone-500 text-center">
              No image/artwork files attached — customer requested engineering dieline drafting based on the visual mockup and specifications above.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {assetSlots.map((slot) => {
                const url = signedUrls[slot.path];
                const pdf = isPdfPath(slot.path);
                return (
                  <div
                    key={slot.key}
                    className="rounded-xl border border-stone-200 bg-[#FAF7F2] overflow-hidden flex flex-col justify-between"
                  >
                    <div className="px-3 py-2 border-b border-stone-200/70 bg-white flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold text-stone-900 truncate">
                        {slot.label}
                      </span>
                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 shrink-0">
                        {slot.badge}
                      </span>
                    </div>

                    <div className="h-36 bg-stone-900/5 flex items-center justify-center p-2">
                      {!url ? (
                        <div className="text-[11px] text-stone-400 flex flex-col items-center gap-1">
                          <FileText size={22} />
                          <span>{loadingUrls ? "Loading preview..." : "Ready"}</span>
                        </div>
                      ) : pdf ? (
                        <div className="flex flex-col items-center justify-center text-center gap-2 p-2">
                          <FileText size={30} className="text-[#8C4B31]" />
                          <span className="text-[10px] font-bold text-stone-700">
                            PDF Vector / Dieline
                          </span>
                          <a
                            href={sanitizeHref(url, "#")}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1E3B2E] text-white text-[10px] font-bold hover:bg-[#8C4B31]"
                          >
                            <ExternalLink size={11} />
                            <span>Open PDF</span>
                          </a>
                        </div>
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={sanitizeHref(url, "")}
                          alt={slot.label}
                          className="max-h-32 w-auto object-contain rounded shadow-2xs"
                        />
                      )}
                    </div>

                    {url && (
                      <div className="px-3 py-1.5 bg-white border-t border-stone-200/70 flex items-center justify-between text-[10px]">
                        <span className="text-emerald-700 font-semibold flex items-center gap-1">
                          <CheckCircle2 size={11} />
                          <span>Attached</span>
                        </span>
                        <a
                          href={sanitizeHref(url, "#")}
                          target="_blank"
                          rel="noreferrer"
                          download
                          className="font-bold text-[#8C4B31] hover:underline flex items-center gap-1"
                        >
                          <Download size={11} />
                          <span>Open / Save</span>
                        </a>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
