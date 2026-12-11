"use client";

import Link from "next/link";
import { useCart } from "@/context/CartContext";
import { studioLink } from "@/utils/productTypes";

export default function CheckoutPage() {
  const { items, removeItem } = useCart();
  return <div className="mx-auto min-h-screen max-w-3xl px-4 pb-28 pt-28">
    <p className="eyebrow">Green Packaging Ethiopia · Order requests</p>
    <h1 className="mt-2 font-serif text-4xl font-bold text-[#1E3B2E]">Prepare your design brief</h1>
    <p className="my-5 text-stone-600">Choose a format below and tell the factory what to make. Each design gets its own quote and tracking record. Payment instructions arrive after the owner accepts the brief.</p>
    {items.map(item=><article key={item.productId} className="mb-3 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-stone-200 bg-white p-5">
      <div className="min-w-0 [overflow-wrap:anywhere]"><h2 className="font-serif text-lg font-bold">{item.name}</h2><p className="text-sm text-stone-600">Requested quantity: {item.quantity}</p></div>
      <div className="flex items-center gap-4"><button onClick={()=>removeItem(item.productId)} className="text-xs underline">Remove</button><Link className="btn-primary text-xs" href={studioLink({...item,id:item.productId})}>Configure design</Link></div>
    </article>)}
    {!items.length && <p className="rounded-2xl bg-white p-5 text-sm">No formats shortlisted yet. You can also start with your own design.</p>}
    <div className="mt-6 grid gap-3 sm:flex sm:flex-wrap"><Link href="/products" className="btn-secondary">Browse catalog</Link><Link href="/design-submission" className="btn-primary">Start a new brief</Link></div>
  </div>;
}
