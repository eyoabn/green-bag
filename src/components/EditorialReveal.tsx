"use client";

import { useEffect,useRef, type ReactNode } from 'react';

/** The HTML is readable before hydration, without animation, and with reduced motion. */
export function EditorialReveal({children}:{children:ReactNode}) {
  const ref=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const element=ref.current, motion=window.matchMedia('(prefers-reduced-motion: reduce)');
    if(!element || motion.matches || !('IntersectionObserver' in window))return;
    let cancelled=false,stop:(()=>void)|undefined;
    const observer=new IntersectionObserver(entries=>{
      if(!entries.some(e=>e.isIntersecting))return;observer.disconnect();
      void import('framer-motion').then(({animate})=>{if(cancelled || motion.matches)return;const animation=animate(element,{y:[8,0],opacity:[.88,1]},{duration:.28,ease:'easeOut'});stop=()=>animation.stop();}).catch(()=>{});
    },{threshold:.15});
    observer.observe(element);return ()=>{cancelled=true;observer.disconnect();stop?.();};
  },[]);
  return <div ref={ref} className="min-w-0">{children}</div>;
}
