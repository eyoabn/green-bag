"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export function useDeskClock() {
  const [now,setNow] = useState(0);
  useEffect(() => { const tick = () => setNow(Date.now()); tick(); const timer = window.setInterval(tick,30_000); return () => clearInterval(timer); },[]);
  return now;
}

/** Refresh committed records across desks while preserving open forms and ignoring superseded reads. */
export function useDeskResource<T>(url: string, field: string) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const current = useRef<AbortController | null>(null);
  const load = useCallback(async (quiet: boolean) => {
    if (quiet && current.current) return;
    current.current?.abort();
    const c = new AbortController(); current.current = c;
    if (!quiet) setLoading(true);
    try {
      const res = await fetch(url, { cache: "no-store", signal: c.signal });
      const payload = await res.json();
      if (!res.ok || payload[field] == null) throw new Error(payload.error || "The records could not be loaded.");
      if (!c.signal.aborted) { setData(payload[field]); setError(""); }
    } catch (e) { if (!c.signal.aborted) setError(e instanceof Error ? e.message : "Could not reach the database."); }
    finally { if (current.current === c) { current.current = null; if (!c.signal.aborted) setLoading(false); } }
  },[url,field]);
  useEffect(() => {
    setData(null); setError(""); void load(false);
    const refresh = () => { if (!document.hidden) void load(true); };
    const timer = window.setInterval(refresh, 30_000);
    window.addEventListener("focus",refresh); document.addEventListener("visibilitychange",refresh);
    return () => { current.current?.abort(); clearInterval(timer); window.removeEventListener("focus",refresh); document.removeEventListener("visibilitychange",refresh); };
  },[load]);
  return { data,loading,error,refresh:useCallback(() => load(false),[load]) };
}
