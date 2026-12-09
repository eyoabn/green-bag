"use client";

import { useState } from "react";

interface Props { width:number; height:number; gusset:number; color:string; handle:string; brand:string; ink?:string; logo?:string|null; placement?:string; subtitle?:string; gsm?:number }

export default function PaperBagPreview({width,height,gusset,color,handle,brand,ink="#382d21",logo,placement,subtitle,gsm}:Props) {
  const [front,setFront]=useState(false);
  const scale=Math.min(160/Math.max(width,1),145/Math.max(height,1));
  const w=Math.max(42,width*scale), h=Math.max(50,height*scale), depth=front?0:Math.max(8,Math.min(45,gusset*scale*.72));
  const dy=depth*.42, x=(320-w-depth)/2, y=66+(145-h)/2;
  const cut=handle.toLowerCase().includes("die-cut"), bare=/no handle|fold-over/i.test(handle),flat=/flat|satin/i.test(handle);
  const cord=/cotton/i.test(handle)?"#e2dbcd":/satin/i.test(handle)?"#c99751":"#806345";
  const cy=h*(placement==="upper"?.37:placement==="lower"?.72:.53);
  const drawHandle=(offset:number,back:boolean)=><path d={`M${w*.26+offset} 7 C${w*.26+offset} -40 ${w*.74+offset} -40 ${w*.74+offset} 7`} fill="none" stroke={back?"#9a856d":cord} strokeWidth={flat?7:4} strokeLinecap="round"/>;
  return <figure data-product-preview="paper_bag" className="overflow-hidden rounded-2xl border border-[#d7cdbb] bg-[#f7f3ea]">
    <figcaption className="flex flex-wrap items-start justify-between gap-2 px-4 pt-4"><div><p className="eyebrow">Structure preview</p><h3 className="font-serif text-xl font-bold text-[#1E3B2E]">Paper carrier bag</h3></div><div className="flex rounded-full border border-stone-300 bg-white p-0.5 text-[11px]">{[false,true].map(f=><button key={String(f)} type="button" aria-pressed={front===f} className={`rounded-full px-3 py-2 ${front===f?"bg-[#1E3B2E] text-white":"text-stone-700"}`} onClick={()=>setFront(f)}>{f?"Front":"Assembly"}</button>)}</div></figcaption>
    <svg viewBox="0 0 320 230" role="img" aria-label={`Paper bag ${width} by ${height} cm with ${gusset} cm gusset, ${handle}`} className="mx-auto block w-full max-h-72"><g transform={`translate(${x} ${y})`}>
      <ellipse cx={(w+depth)/2} cy={h+5} rx={(w+depth)*.55} ry="6" fill="#43372b" opacity=".12"/>
      {!front && <><path d={`M0 0l${depth} ${-dy}h${w}l${-depth} ${dy}z`} fill="#795a40"/>{!bare&&!cut&&<g transform={`translate(0 ${-dy})`}>{drawHandle(depth,true)}</g>}<path d={`M${w} 0l${depth} ${-dy}v${h}l${-depth} ${dy}z`} fill={color}/><path d={`M${w} 0l${depth} ${-dy}v${h}l${-depth} ${dy}z`} fill="#352c22" opacity=".24"/><path d={`M${w+depth*.5} ${-dy*.5}v${h*.83}l${-depth*.5} ${h*.17+dy*.5}`} fill="none" stroke="#554532" opacity=".5"/></>}
      <rect width={w} height={h} rx="2" fill={color} stroke="#89755d"/><path d={`M2 9H${w-2}M3 ${h-8}H${w-3}`} stroke="#857662" strokeDasharray="3 2" opacity=".65"/>
      {!bare && (cut?<rect x={w*.34} y="9" width={w*.32} height="8" rx="4" fill="#756452"/>:drawHandle(0,false))}
      {logo && <image href={logo} x={w*.28} y={cy-26} width={w*.44} height="23" preserveAspectRatio="xMidYMid meet"/>}
      <text x={w/2} y={cy+9} textAnchor="middle" fill={ink} fontFamily="Georgia,serif" fontWeight="bold" fontSize={Math.min(14,w/12)}>{(brand||"Your brand").slice(0,22)}</text>
      {subtitle && <text x={w/2} y={cy+20} textAnchor="middle" fill={ink} fontSize={Math.min(8,w/18)}>{subtitle.slice(0,28)}</text>}
    </g></svg><div className="border-t border-[#d7cdbb] bg-[#fcfaf5] px-4 py-3 text-xs"><strong>{width} × {height} cm · {gusset} cm gusset</strong><p>{handle}{gsm ? ` · ${gsm} GSM` : ""}</p></div>
  </figure>;
}
