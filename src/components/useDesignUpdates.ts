"use client";
import { useEffect } from "react";

/** Pull committed snapshots when the other desk acts, without resetting an in-progress form. */
export function useDesignUpdates<T>(receive: (rows:T[])=>void, focus:string|null, own = false) {
  useEffect(()=>{
    let controller:AbortController | undefined;
    const refresh=async()=>{
      if(document.visibilityState!=="visible" || controller) return;
      controller=new AbortController();
      try { const r=await fetch(`/api/designs?focus=${encodeURIComponent(focus || "")}${own ? "&scope=mine" : ""}`,{cache:"no-store",signal:controller.signal});if(r.ok){ const data=await r.json();if(!controller.signal.aborted && Array.isArray(data.designs))receive(data.designs); } }
      catch { /* keep the last successful snapshot while offline */ } finally {controller=undefined;}
    };
    const timer=window.setInterval(refresh,15000);
    window.addEventListener("focus",refresh);document.addEventListener("visibilitychange",refresh);
    window.addEventListener("hashchange",refresh);
    return ()=>{controller?.abort();clearInterval(timer);window.removeEventListener("focus",refresh);window.removeEventListener("hashchange",refresh);document.removeEventListener("visibilitychange",refresh);};
  },[receive,focus,own]);
}
