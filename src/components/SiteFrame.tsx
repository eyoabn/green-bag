"use client";

import { usePathname } from "next/navigation";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import CartDrawer from "@/components/CartDrawer";
import PublicMobileNav from "@/components/PublicMobileNav";

export default function SiteFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // A shared browser can still belong to a different signed-in account. Never
  // mount profile, notifications or cart UI on the identity-entry screens.
  const accountOnly = ["/forgot-password", "/reset-password", "/login", "/signup"].includes(pathname);
  return <>
    {!accountOnly && <><Navbar /><CartDrawer /><PublicMobileNav /></>}
    <main className="flex-1 w-full max-w-full min-w-0 overflow-x-hidden">{children}</main>
    {!accountOnly && <Footer />}
  </>;
}
