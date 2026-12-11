"use client";

import { Component, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { BRAND_ART } from "@/config/brand";

function StudioPoster() {
  return <svg viewBox="0 0 320 320" aria-label="Kraft paper bag with the workshop emblem" role="img" className="h-full w-full">
    <ellipse cx="160" cy="274" rx="91" ry="9" fill="#112f24" opacity=".4" />
    <path d="m91 75 132 6 15 173-141 12z" fill="#c79b68"/><path d="m223 81 20-12 13 170-18 15z" fill="#91673f"/>
    <path d="M123 83q4 61 61 7" fill="none" stroke="#704924" strokeWidth="7" strokeLinecap="round"/>
    <path d="m128 83-4 12-7 31 22 3 7-31-6-13z" fill="#e7d4b7"/>
    <rect x="135" y="152" width="58" height="61" rx="2" fill="#f3e9d7"/><image href={BRAND_ART.mark} x="147" y="158" width="34" height="48"/>
  </svg>;
}

class StageBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <StudioPoster /> : this.props.children; }
}

const Scene = dynamic(() => import("@/components/ThreeBag"), { ssr: false, loading: StudioPoster });

export function BagTurntable({ live }: { live: boolean }) {
  return <div role="group" aria-label="360° bag preview" className="relative isolate aspect-square w-full overflow-hidden rounded-3xl border border-[#789983] bg-[#315845] shadow-[0_14px_32px_-20px_#173b2b]" style={{ backgroundImage: "radial-gradient(ellipse at 48% 32%, #62856b 0%, #365e48 52%, #204433 100%)" }}>
    <span className="pointer-events-none absolute left-4 top-4 z-10 border-l-2 border-[#dfc18f] pl-2.5 text-[10px] font-bold uppercase tracking-[.21em] text-[#fcf4df]">Workshop studio</span>
    {live ? <StageBoundary><Scene /></StageBoundary> : <StudioPoster />}
  </div>;
}
