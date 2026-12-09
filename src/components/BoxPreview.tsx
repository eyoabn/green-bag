"use client";

import { useId, useState } from "react";

interface BoxPreviewProps {
  type: "corrugated_box" | "safety_box";
  length?: number; width?: number; height?: number;
  flute?: string; closure?: string; capacity?: string; brand?: string; quantity?: string;
}

/** A dimension-driven axonometric proof; no WebGL or network assets needed on a phone. */
export default function BoxPreview({ type, length = 320, width = 240, height = 120, flute = "B", closure = "Self-locking", capacity = "5L", brand, quantity }: BoxPreviewProps) {
  const [view, setView] = useState<"assembly" | "top">("assembly");
  const uid = useId().replace(/:/g, "");
  const safety = type === "safety_box";
  const liters = Number.parseFloat(capacity) || 5;
  const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
  const largest = Math.max(length, width, height, 1);
  const w = safety ? 100 + Math.sqrt(liters) * 7 : clamp(length / largest * 175, 38, 175);
  const h = safety ? 110 + Math.sqrt(liters) * 11 : clamp(height / largest * 153, 28, 153);
  const d = safety ? 42 : clamp(width / largest * 76, 16, 76);
  const dx = d * .87, dy = d * .52;
  const x = (320 - w - dx) / 2, y = (230 - h + dy) / 2 + 3;
  const top = view === "top";
  const pitch = flute === "E" ? 4 : flute === "BC" ? 10 : flute === "C" ? 8 : 6;
  const label = safety ? "Sharps safety box" : "Corrugated carton";
  const spec = safety ? `${capacity} · Fixed pattern` : `${length} × ${width} × ${height} mm`;
  const front = safety ? "#f2c94d" : "#ceaa79";
  const lid = safety ? "#ffe38a" : "#e5c79f";
  const edge = safety ? "#745828" : "#805f3f";
  // Draw lid details in the lid's own coordinate system, then project onto the top plane.
  const lidDetail = <>
    <rect width={w} height={d} fill={lid} stroke={edge} />
    {safety ? <>
      <rect x={w*.13} y={d*.12} width={w*.74} height={d*.76} rx="3" fill="#e9ad3e" stroke={edge}/>
      <ellipse cx={w*.5} cy={d*.52} rx={w*.19} ry={d*.26} fill="#443927" stroke={edge}/>
      <path d={`M${w*.18} ${d*.19}h${w*.64}v${d*.15}h${-w*.64}z`} fill="#ffe998" stroke={edge}/>
    </> : closure === "Self-locking" ? <>
      <path d={`M3 ${d*.16}H${w-3}V${d*.79}H${w*.62}l-4 5h${-w*.19}l-4-5H3z`} fill="#edcfaa" stroke={edge}/>
      <path d={`M3 ${d*.16}H${w-3}`} stroke={edge} strokeDasharray="4 3"/>
    </> : <>
      <path d={`M0 ${d*.5}H${w}M${w*.18} 0v${d}M${w*.82} 0v${d}`} stroke={edge} strokeDasharray="4 2"/>
      {closure === "Tape seal" && <rect x="1" y={d*.37} width={w-2} height={d*.26} fill="#ac8052" opacity=".85"/>}
    </>}
  </>;
  return <figure data-product-preview={type} className="overflow-hidden rounded-2xl border border-[#d7cdbb] bg-[#f7f3ea]">
    <figcaption className="flex flex-wrap items-start justify-between gap-2 px-4 pt-4">
      <div><p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#8C4B31]">Structure preview</p><h3 className="font-serif text-xl font-bold text-[#1E3B2E]">{label}</h3></div>
      <div className="flex rounded-full border border-stone-300 bg-white p-0.5 text-[11px]">{(["assembly", "top"] as const).map(v=><button key={v} type="button" aria-pressed={view===v} onClick={()=>setView(v)} className={`rounded-full px-3 py-2 ${view===v ? "bg-[#1E3B2E] text-white" : "text-stone-700"}`}>{v==="assembly" ? "Assembly" : "Top view"}</button>)}</div>
    </figcaption>
    <svg viewBox="0 0 320 230" role="img" aria-label={`${label}, ${spec}, ${view} view`} className="mx-auto block w-full max-h-72">
      <defs><pattern id={`${uid}grid`} width="14" height="14" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".7" fill="#c7bfad"/></pattern><pattern id={`${uid}flute`} width={pitch} height="5" patternUnits="userSpaceOnUse"><path d={`M0 5Q${pitch/2} -3 ${pitch} 5`} stroke={edge} fill="none"/></pattern></defs>
      <rect width="320" height="230" fill={`url(#${uid}grid)`}/>
      {top ? <g transform={`translate(${160-w/2} ${115-d/2})`}>{lidDetail}</g> : <g transform={`translate(${x} ${y})`}>
        <ellipse cx={(w+dx)/2} cy={h+5} rx={(w+dx)*.52} ry="6" fill="#4b4638" opacity=".12"/>
        <path d={`M${w} 0l${dx} ${-dy}v${h}l${-dx} ${dy}z`} fill={safety?"#c99e39":"#a98156"} stroke={edge}/>
        <rect width={w} height={h} fill={front} stroke={edge}/>
        <g transform={`matrix(1 0 .87 -.52 0 0)`}>{lidDetail}</g>
        {safety ? <>
          <path d={`M4 ${h*.28}H${w-4}`} stroke="#99462b" strokeWidth="2" strokeDasharray="6 3"/>
          <text x={w/2} y={h*.23} textAnchor="middle" fontSize="7" fill="#553d23">FILL LINE</text>
          <path d={`M${w/2} ${h*.35}l15 26h-30z`} fill="#fff2b8" stroke="#473d2b" strokeWidth="2"/>
          <text x={w/2} y={h*.35+21} fontSize="18" textAnchor="middle" fontWeight="bold">!</text>
          <text x={w/2} y={h*.71} textAnchor="middle" fontWeight="bold" fontSize="12" fill="#352d22">SHARPS</text><text x={w/2} y={h*.85} textAnchor="middle" fontSize="10">{capacity}</text>
        </> : <>
          <rect x="1" y="1" width={w-2} height="5" fill={`url(#${uid}flute)`}/>
          <text x={w/2} y={h*.55+4} textAnchor="middle" fontFamily="Georgia,serif" fontWeight="bold" fontSize={Math.min(14,w/10)} fill="#493a2a">{(brand || "Green Packaging").slice(0,20)}</text>
          <path d={`M5 ${h-5}H${w-5}`} stroke={edge} strokeDasharray="3 3"/>
        </>}
      </g>}
    </svg>
    <div className="border-t border-[#d7cdbb] bg-[#fcfaf5] px-4 py-3 text-xs text-stone-700"><strong>{spec}</strong><p>{safety ? "Standard warning panel · Closure and disposal opening" : `${flute} flute · ${closure}`} {quantity ? `· ${quantity}` : ""}</p></div>
  </figure>;
}
