"use client";

import { CheckCircle2, Clock, Circle, MapPin, Calendar, AlertTriangle } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import type { StageHistoryEntry } from "@/utils/orderWorkflowRules";

export const PRODUCTION_PIPELINE = [
  {
    id: "plate_engraving",
      en: "Prepress & tooling",
    am: "የፕሌት ቅርጻቅርጽ",
  },
  {
    id: "printing_and_cutting",
    en: "Printing & Cutting",
    am: "ህትመት እና መቁረጥ",
  },
  {
    id: "assembly_and_qc",
    en: "Assembly & QC",
    am: "መገጣጠም እና የጥራት ቁጥጥር",
  },
  {
    id: "ready_for_delivery",
    en: "Ready for Delivery",
    am: "ለማድረስ ዝግጁ",
  },
  {
    id: "delivered",
    en: "Delivered",
    am: "ደርሷል",
  },
] as const;

export function formatAddisTime(iso?: string | null): string {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: "Africa/Addis_Ababa",
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(d);
  } catch {
    return String(iso);
  }
}

function getStageLabel(stageId: string, isAm: boolean): string {
  const found = PRODUCTION_PIPELINE.find((s) => s.id === stageId);
  if (found) return isAm ? found.am : found.en;
  return stageId.replace(/_/g, " ");
}

export function ProductionTimeline({
  currentStage,
  stageHistory = [],
  currentLocation,
  expectedDate,
}: {
  currentStage: string;
  stageHistory?: StageHistoryEntry[];
  currentLocation?: string | null;
  expectedDate?: string | null;
}) {
  const { lang } = useLanguage();
  const isAm = lang === "am";

  const activeIndex = PRODUCTION_PIPELINE.findIndex((s) => s.id === currentStage);
  const effectiveIndex =
    activeIndex >= 0
      ? activeIndex
      : currentStage === "payment_verified"
      ? 0
      : -1;

  // Map latest matching entry per pipeline stage for stage-level date/location display
  const latestByStage = new Map<string, StageHistoryEntry>();
  for (const entry of stageHistory) {
    if (entry?.stage) {
      latestByStage.set(entry.stage, entry);
    }
  }

  return (
    <div className="space-y-4 min-w-0">
      <div className="flex flex-wrap gap-x-6 gap-y-1 rounded-xl bg-[#eff4ee] px-4 py-3 text-xs text-[#1E3B2E]"><span><strong>Last reported station:</strong> {currentLocation || "Awaiting factory update"}</span><span><strong>Target date:</strong> {expectedDate || "Awaiting factory update"}</span></div>
      {/* 5-Stage Done / Current / Upcoming Pipeline */}
      <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
        {PRODUCTION_PIPELINE.map((stage, idx) => {
          const isDone =
            currentStage === "delivered"
              ? true
              : effectiveIndex > idx;
          const isCurrent =
            currentStage !== "delivered" && effectiveIndex === idx;
          const stageEntry = latestByStage.get(stage.id);
          const displayLocation =
            stageEntry?.location || (isCurrent ? currentLocation : undefined);
          const displayExpected =
            stageEntry?.expected_date || (isCurrent ? expectedDate : undefined);

          return (
            <div
              key={stage.id}
              className={`p-3 rounded-2xl border text-xs transition-all min-w-0 ${
                isDone
                  ? "bg-emerald-50/80 border-emerald-200 text-emerald-950"
                  : isCurrent
                  ? "bg-[#1E3B2E] border-[#1E3B2E] text-white shadow-sm"
                  : "bg-[#FAF7F2] border-stone-200 text-stone-500"
              }`}
            >
              <div className="flex items-center justify-between gap-1 mb-1">
                <span className="text-[10px] font-bold uppercase tracking-wider opacity-80">
                  {isDone
                    ? isAm
                      ? "ተጠናቋል"
                      : "Done"
                    : isCurrent
                    ? isAm
                      ? "በሂደት ላይ"
                      : "Current"
                    : isAm
                    ? "ቀጣይ"
                    : "Upcoming"}
                </span>
                {isDone ? (
                  <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                ) : isCurrent ? (
                  <Clock size={14} className="text-amber-300 shrink-0" />
                ) : (
                  <Circle size={13} className="text-stone-300 shrink-0" />
                )}
              </div>

              <div className="font-bold text-xs leading-snug break-words">
                {isAm ? stage.am : stage.en}
              </div>

              {stageEntry?.changed_at && (
                <div className="mt-1.5 text-[10px] opacity-85 flex items-center gap-1">
                  <Clock size={10} className="shrink-0" />
                  <span className="truncate">
                    {formatAddisTime(stageEntry.changed_at)}
                  </span>
                </div>
              )}

              {displayLocation && (
                <div className="mt-1 text-[10px] opacity-90 flex items-center gap-1">
                  <MapPin size={10} className="shrink-0" />
                  <span className="truncate">{displayLocation}</span>
                </div>
              )}

              {displayExpected && (
                <div className="mt-1 text-[10px] opacity-85 flex items-center gap-1">
                  <Calendar size={10} className="shrink-0" />
                  <span className="truncate">
                    {isAm ? "የሚጠበቅ:" : "ETA:"} {displayExpected}
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Chronological Timeline Log (Africa/Addis_Ababa) */}
      {stageHistory.length > 0 && (
        <div className="p-3.5 sm:p-4 rounded-2xl bg-[#FAF7F2] border border-stone-200 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider text-stone-700">
            <span>
              {isAm ? "የምርት ታሪክ (የአዲስ አበባ ሰዓት)" : "Production Timeline (Africa/Addis_Ababa)"}
            </span>
          </div>

          <ol className="space-y-2.5 border-l-2 border-stone-300 pl-3.5 ml-1">
            {stageHistory.map((item, idx) => (
              <li key={`${item.changed_at}-${idx}`} className="relative text-xs space-y-0.5 min-w-0">
                <span
                  className={`absolute -left-[19px] top-1 w-2.5 h-2.5 rounded-full border-2 border-white ${
                    item.is_correction ? "bg-amber-600" : "bg-[#1E3B2E]"
                  }`}
                />
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-bold text-stone-900">
                    {getStageLabel(item.to_status || item.stage, isAm)}
                  </span>
                  {item.is_correction && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-bold">
                      <AlertTriangle size={10} />
                      <span>{isAm ? "እርማት" : "Corrected"}</span>
                    </span>
                  )}
                  <span className="text-[10px] font-mono text-stone-500">
                    {formatAddisTime(item.changed_at || item.updated_at)}
                  </span>
                </div>

                {(item.location || item.expected_date) && (
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-stone-600">
                    {item.location && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin size={11} className="text-[#8C4B31]" />
                        <span>{item.location}</span>
                      </span>
                    )}
                    {item.expected_date && (
                      <span className="inline-flex items-center gap-1">
                        <Calendar size={11} className="text-[#1E3B2E]" />
                        <span>
                          {isAm ? "የሚጠበቅ ቀን:" : "Expected:"} {item.expected_date}
                        </span>
                      </span>
                    )}
                  </div>
                )}

                {item.note && (
                  <p className="text-[11px] text-stone-700 leading-snug break-words">
                    {item.note}
                  </p>
                )}
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
