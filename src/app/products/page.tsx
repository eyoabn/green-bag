"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { 
  Search, 
  ArrowRight, 
  Sparkles, 
  ShieldCheck,
  Eye,
  X,
  Package,
  ChevronLeft,
  ChevronRight,
  PenTool,
  ImageOff,
  ShoppingBag
} from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import { useCart } from "@/context/CartContext";
import { PRODUCT_TYPE_LABELS, studioLink, type ProductType } from "@/utils/productTypes";

export interface Product {
  id: string;
  name: string;
  client?: string;
  category: string;
  product_type?: ProductType;
  specs_json?: Record<string, any>;
  price: number;
  bundleSize?: number;
  gsm?: number;
  handleType?: string;
  image: string;
  gallery: string[];
  badge?: string;
  description: string;
  dimensions?: string;
  material?: string;
  is_available?: boolean;
  is_featured?: boolean;
  is_client_work?: boolean;
  stock_quantity?: number | null;
}

export default function ProductsPage() {
  const { t, lang } = useLanguage();
  const isAm = lang === "am";
  const { addItem, setIsCartOpen } = useCart();
  const [productsList, setProductsList] = useState<Product[]>([]);
  const [categories, setCategories] = useState<string[]>(["All"]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 9;

  const [selectedProductType, setSelectedProductType] = useState<"all" | ProductType>("all");
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [lightboxProduct, setLightboxProduct] = useState<Product | null>(null);
  const [selectedMobileProduct, setSelectedMobileProduct] = useState<Product | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const fetchProducts = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("pageSize", String(pageSize));
      if (selectedProductType !== "all") params.set("productType", selectedProductType);
      if (selectedCategory !== "All") params.set("category", selectedCategory);
      if (debouncedSearch) params.set("search", debouncedSearch);

      const res = await fetch(`/api/products?${params.toString()}`);
      const resJson = await res.json();
      if (res.ok && resJson.products) {
        const mappedProducts: Product[] = (resJson.products as any[]).map((p) => {
          const gallery = p.images && p.images.length > 0 ? p.images : (p.image_urls || ["/images/photo_6_2026-09-05_00-36-03.jpg"]);
          return {
            id: p.id,
            name: p.name,
            client: p.client || undefined,
            category: p.category || "Packaging",
            product_type: p.product_type || "paper_bag",
            specs_json: p.specs_json || {},
            price: Number(p.price),
            bundleSize: p.bundle_size || 100,
            gsm: p.product_type && p.product_type !== "paper_bag" ? undefined : p.gsm,
            handleType: p.product_type && p.product_type !== "paper_bag" ? undefined : p.handle_type,
            image: gallery[0],
            gallery,
            badge: p.is_client_work ? "Client Portfolio" : (p.is_featured ? "Featured" : "Catalog"),
            description: p.description || "",
            dimensions: p.dimensions || "Standard Dimensions",
            material: p.material || (p.product_type === "corrugated_box" ? "Corrugated board" : p.product_type === "safety_box" ? "Safety-box board" : "Kraft paper"),
            is_available: p.is_available,
            is_featured: p.is_featured,
            is_client_work: Boolean(p.is_client_work),
            stock_quantity: p.stock_quantity,
          };
        });

        if (resJson.categories && Array.isArray(resJson.categories) && resJson.categories.length > 0) {
          setCategories(resJson.categories);
        }

        setProductsList(mappedProducts);
        setTotalCount(resJson.totalCount ?? mappedProducts.length);
      } else {
        setLoadError(true);
        setProductsList([]);
        setTotalCount(0);
      }
    } catch (err) {
      console.error("Failed to load products from API:", err);
      setLoadError(true);
      setProductsList([]);
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, selectedProductType, selectedCategory, debouncedSearch]);

  useEffect(() => {
    fetchProducts();
  }, [fetchProducts]);

  // Desktop Lightbox keyboard navigation (Escape to close, ArrowLeft/Right to cycle)
  useEffect(() => {
    if (!lightboxProduct) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setLightboxProduct(null);
      } else if (e.key === "ArrowRight") {
        const idx = productsList.findIndex((p) => p.id === lightboxProduct.id);
        if (idx >= 0 && idx < productsList.length - 1) {
          setLightboxProduct(productsList[idx + 1]);
        }
      } else if (e.key === "ArrowLeft") {
        const idx = productsList.findIndex((p) => p.id === lightboxProduct.id);
        if (idx > 0) {
          setLightboxProduct(productsList[idx - 1]);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [lightboxProduct, productsList]);

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  return (
    <div className="flex flex-col min-h-screen pt-20 sm:pt-24 pb-28 sm:pb-20 bg-[#F9F6F0] overflow-x-hidden">
      
      {/* 1A. Mobile Page Intro (Reference Architecture) */}
      <div className="md:hidden px-4 pt-4 pb-2">
        <div className="eyebrow">Custom manufacturing</div>
        <h1 className="font-serif text-[32px] font-semibold tracking-tight text-stone-900 mt-1 mb-1 leading-tight">
          The packaging collection
        </h1>
        <p className="text-stone-600 text-xs">
          Proven forms, ready to be made unmistakably yours.
        </p>
      </div>

      {/* 1B. Desktop Header Banner */}
      <section className="hidden md:block bg-gradient-to-b from-[#F2ECE1] to-[#F9F6F0] border-b border-stone-200/80 py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 min-w-0">
          <div className="max-w-3xl">
            <span className="text-xs font-bold tracking-widest text-[#8C4B31] uppercase flex items-center gap-1.5 mb-2">
              <Sparkles size={14} /> {t.catalog_badge}
            </span>
            <h1 className="font-serif text-4xl sm:text-5xl lg:text-6xl font-bold text-stone-900 tracking-tight">
              {t.catalog_heading}
            </h1>
            <p className="text-stone-600 text-lg mt-4 leading-relaxed">
              {t.catalog_subheading}
            </p>
          </div>

          {/* Custom Order CTA */}
          <div className="mt-8 bg-white p-5 rounded-2xl border border-stone-300/80 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-[#1E3B2E]/10 text-[#1E3B2E]">
                <PenTool size={22} />
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[#1E3B2E]">{t.catalog_cta_label}</p>
                <p className="text-xs text-stone-600">Inspired by what you see? Submit your design or describe your vision — we manufacture your custom batch.</p>
              </div>
            </div>
            <Link 
              href="/design-submission" 
              className="bg-[#1E3B2E] text-white text-xs font-bold px-6 py-2.5 rounded-full hover:bg-[#8C4B31] transition-colors shrink-0 flex items-center gap-1.5"
            >
              <span>{t.catalog_cta_btn}</span>
              <ArrowRight size={13} />
            </Link>
          </div>
        </div>
      </section>

      {/* Filter and Search Bar */}
      <section className="max-w-7xl mx-auto px-4 sm:px-8 py-4 sm:py-8 w-full min-w-0">
        {/* Product Type Tabs (Paper Bags, Corrugated Boxes, Safety Boxes) */}
        <div className="flex items-center gap-2 overflow-x-auto pb-3 mb-3 border-b border-stone-200 hide-scrollbar">
          {(
            [
              { id: "all", en: "All Packaging", am: "ሁሉም ምርቶች" },
              { id: "paper_bag", ...PRODUCT_TYPE_LABELS.paper_bag },
              { id: "corrugated_box", ...PRODUCT_TYPE_LABELS.corrugated_box },
              { id: "safety_box", ...PRODUCT_TYPE_LABELS.safety_box },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setSelectedProductType(tab.id);
                setPage(1);
              }}
              className={`text-xs font-bold px-4 py-2 rounded-xl whitespace-nowrap transition-all cursor-pointer ${
                selectedProductType === tab.id
                  ? "bg-[#8C4B31] text-white shadow-xs"
                  : "bg-white text-stone-700 hover:bg-stone-100 border border-[#d9d2c7]"
              }`}
            >
              {isAm ? tab.am : tab.en}
            </button>
          ))}
        </div>

        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 pb-4 sm:pb-6 border-b border-stone-200">
          
          {/* Category Filter Pills */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 md:pb-0 hide-scrollbar touch-scroll -mx-4 px-4 sm:mx-0 sm:px-0">
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => {
                  setSelectedCategory(cat);
                  setPage(1);
                }}
                className={`text-xs font-bold px-3.5 sm:px-4 py-1.5 sm:py-2 rounded-full whitespace-nowrap transition-all cursor-pointer ${
                  selectedCategory === cat
                    ? "bg-[#1E3B2E] text-white shadow-sm"
                    : "bg-white text-stone-600 hover:bg-stone-200/70 border border-stone-200"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Search Input */}
          <div className="relative w-full sm:w-64 max-w-full sm:max-w-xs">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400" size={15} />
            <input
              type="text"
              placeholder={t.catalog_search_placeholder}
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              className="w-full bg-white border border-stone-200 rounded-full pl-9 pr-4 py-2 text-xs text-stone-900 placeholder-stone-400 focus:outline-none focus:ring-2 focus:ring-[#1E3B2E]/20"
            />
          </div>
        </div>

        {/* Results Counter */}
        <div className="py-3 sm:py-4 text-xs font-medium text-stone-500 flex items-center justify-between">
          <span>
            Showing <strong className="text-stone-900">{productsList.length}</strong> of{" "}
            <strong className="text-stone-900">{totalCount}</strong> portfolio pieces
          </span>
          {selectedCategory !== "All" && (
            <span className="text-[11px] bg-stone-100 text-stone-600 px-2.5 py-1 rounded-full font-bold">
              {selectedCategory}
            </span>
          )}
        </div>

        {/* 2A. MOBILE 2-COLUMN PRODUCT GRID (Reference Design) */}
        <div className="md:hidden grid grid-cols-2 gap-3 mt-1">
          {loading ? (
            Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="bg-white border border-stone-200 rounded-xl p-3 animate-pulse h-60" />
            ))
          ) : loadError ? <button onClick={fetchProducts} className="btn-secondary">Catalog unavailable · Retry</button> : productsList.length === 0 ? (
            <div className="col-span-full py-12 text-center bg-white rounded-2xl border border-stone-200 p-6">
              <Package size={32} className="mx-auto text-stone-300 mb-2" />
              <p className="text-xs text-stone-600">No packaging matches this filter.</p>
            </div>
          ) : (
            productsList.map((product) => (
              <button
                type="button"
                key={product.id}
                onClick={() => setSelectedMobileProduct(product)}
                className="text-left flex flex-col bg-white border border-stone-200/90 rounded-xl overflow-hidden active:scale-96 transition-all shadow-xs cursor-pointer"
              >
                <div className="relative h-40 bg-stone-100 overflow-hidden w-full">
                  <img src={product.image} alt={product.name} className="w-full h-full object-cover" />
                  <span className="absolute bottom-2 right-2 text-[8px] font-bold text-white bg-[#1E3B2E]/85 backdrop-blur-xs px-2 py-0.5 rounded-full border border-white/30">
                    {PRODUCT_TYPE_LABELS[product.product_type || "paper_bag"][isAm ? "am" : "en"]}
                  </span>
                </div>
                <div className="p-2.5 flex flex-col justify-between flex-1">
                  <span className="text-[9px] font-bold text-[#8C4B31] uppercase tracking-wider">{product.category}</span>
                  <h3 className="font-serif text-sm font-semibold text-stone-900 mt-1 mb-2 line-clamp-1">{product.name}</h3>
                  <div className="flex items-center justify-between text-xs font-bold text-[#1E3B2E] pt-1 border-t border-stone-100">
                    <span>{product.is_client_work || !product.price ? "Factory quote" : `${product.price} ETB`}</span>
                    <ArrowRight size={14} />
                  </div>
                </div>
              </button>
            ))
          )}
        </div>

        {/* 2B. MOBILE CUSTOM CALLOUT */}
        <section className="md:hidden custom-callout mt-6">
          <div className="callout-icon">
            <Sparkles size={20} />
          </div>
          <div>
            <span className="text-[9px] font-bold text-[#8C4B31] uppercase tracking-wider block mb-1">Need a different form?</span>
            <h2 className="font-serif text-xl font-bold text-stone-900">We engineer beyond the catalog.</h2>
            <p className="text-stone-600 text-xs mt-1 leading-relaxed">
              Share your dimensions and our structural team will make a production-ready dieline.
            </p>
          </div>
          <Link href="/design-submission" className="btn-primary w-full text-xs py-3 rounded-xl mt-4 flex items-center justify-center gap-2">
            <span>Open design studio</span>
            <ArrowRight size={15} />
          </Link>
        </section>

        {/* 2C. DESKTOP 3-COLUMN PORTFOLIO GRID */}
        <div className="hidden md:grid grid-cols-2 lg:grid-cols-3 gap-8 mt-2">
          {loading ? (
            Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="bg-white rounded-3xl p-6 border border-stone-200 animate-pulse flex flex-col">
                <div className="h-64 bg-stone-200 rounded-2xl mb-5" />
                <div className="h-4 bg-stone-200 rounded w-1/3 mb-2" />
                <div className="h-6 bg-stone-200 rounded w-3/4 mb-3" />
                <div className="h-4 bg-stone-200 rounded w-full mb-1" />
                <div className="h-4 bg-stone-200 rounded w-2/3" />
              </div>
            ))
          ) : loadError ? <button onClick={fetchProducts} className="btn-secondary">Catalog unavailable · Retry</button> : productsList.length === 0 ? (
            <div className="col-span-full py-20 text-center bg-white rounded-3xl border border-stone-200 p-8">
              <Package size={40} className="mx-auto text-stone-300 mb-3" />
              <h3 className="font-serif text-xl font-bold text-stone-800 mb-1">{t.catalog_empty}</h3>
              <p className="text-xs text-stone-500 max-w-sm mx-auto mb-4">
                Try selecting &ldquo;All&rdquo; or clearing your search term.
              </p>
              <button
                onClick={() => {
                  setSelectedCategory("All");
                  setSearchQuery("");
                }}
                className="px-5 py-2 rounded-full bg-[#1E3B2E] text-[#E0B382] text-xs font-bold cursor-pointer"
              >
                {t.catalog_reset}
              </button>
            </div>
          ) : (
            productsList.map((product) => (
              <div 
                key={product.id}
                className="group bg-white rounded-3xl overflow-hidden border border-stone-200/90 shadow-sm hover:shadow-xl transition-all duration-300 flex flex-col"
              >
                {/* Image */}
                <div className="h-64 bg-stone-100 relative overflow-hidden">
                  {product.image ? (
                    <img 
                      src={product.image} 
                      alt={product.name} 
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" 
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <ImageOff size={40} className="text-stone-300" />
                    </div>
                  )}
                  
                  <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent" />
                  
                  <span className={`absolute top-3 left-3 text-white text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full shadow-sm ${
                    product.is_client_work ? "bg-[#8C4B31]" : "bg-[#1E3B2E]"
                  }`}>
                    {product.badge}
                  </span>

                  <button
                    onClick={() => setLightboxProduct(product)}
                    className="absolute top-3 right-3 p-2 rounded-full bg-white/90 text-stone-800 hover:bg-white hover:text-[#8C4B31] transition-all opacity-100 sm:opacity-0 sm:group-hover:opacity-100 shadow-md cursor-pointer touch-target flex items-center justify-center"
                    title="Quick preview"
                  >
                    <Eye size={15} />
                  </button>

                  {product.client && (
                    <span className="absolute bottom-3 left-3 text-white text-xs font-semibold drop-shadow-sm truncate max-w-[85%]">
                      {product.client}
                    </span>
                  )}
                </div>

                {/* Card Body */}
                <div className="p-6 flex flex-col flex-1">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-[11px] font-semibold text-stone-500 uppercase tracking-wide">
                      {product.category}
                    </span>
                    {product.gsm && (
                      <span className="text-[11px] font-bold text-stone-600 bg-stone-100 px-2 py-0.5 rounded-md">
                        {product.gsm} GSM
                      </span>
                    )}
                  </div>

                  <h3 className="font-serif text-xl font-bold text-stone-900 group-hover:text-[#8C4B31] transition-colors line-clamp-1 mb-2">
                    {product.name}
                  </h3>

                  <p className="text-stone-600 text-xs line-clamp-2 leading-relaxed flex-1">
                    {product.description || "Premium Ethiopian recycled kraft packaging crafted with durability and precision."}
                  </p>

                  <div className="mt-4 pt-4 border-t border-stone-100 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-[11px] text-stone-500 min-w-0">
                      <ShieldCheck size={13} className="text-[#1E3B2E] shrink-0" />
                      <span className="truncate">{product.material?.split(" ").slice(0, 3).join(" ") || "Ethiopian Kraft"}</span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {!product.is_client_work && product.is_available !== false && (product.stock_quantity ?? 0) > 0 && product.price > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            addItem(
                              {
                                id: product.id,
                                 productId: product.id,
                                 product_type: product.product_type,
                                 specs_json: product.specs_json,
                                name: product.name,
                                price: product.price,
                                image: product.image,
                                category: product.category,
                                stock_quantity: product.stock_quantity ?? undefined,
                                bundleSize: product.bundleSize,
                              },
                              1
                            );
                            setIsCartOpen(true);
                          }}
                          className="p-2 rounded-full border border-[#1E3B2E]/25 bg-[#FAF7F2] hover:bg-[#1E3B2E] text-[#1E3B2E] hover:text-white transition-all cursor-pointer"
                          title="Add to Cart"
                          aria-label={`Add ${product.name} to cart`}
                        >
                          <ShoppingBag size={13} />
                        </button>
                      )}
                      <Link 
                        href={`/products/${product.id}`}
                        className="px-4 py-2 rounded-full bg-[#1E3B2E] hover:bg-[#8C4B31] text-white text-xs font-bold transition-all flex items-center gap-1.5"
                      >
                        <span>{product.is_client_work ? "View Showcase" : "Order / Specs"}</span>
                        <ArrowRight size={12} />
                      </Link>
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="mt-8 sm:mt-12 pt-6 border-t border-stone-200 flex items-center justify-between text-xs text-stone-600">
            <div>
              Page <strong className="text-stone-900">{page}</strong> of <strong className="text-stone-900">{totalPages}</strong>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1 || loading}
                className="inline-flex items-center gap-1 px-4 py-2 rounded-xl border border-stone-300 bg-white hover:bg-stone-100 text-stone-800 disabled:opacity-40 disabled:cursor-not-allowed font-semibold cursor-pointer"
              >
                <ChevronLeft size={14} />
                <span>Previous</span>
              </button>

              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages || loading}
                className="inline-flex items-center gap-1 px-4 py-2 rounded-xl border border-stone-300 bg-white hover:bg-stone-100 text-stone-800 disabled:opacity-40 disabled:cursor-not-allowed font-semibold cursor-pointer"
              >
                <span>Next</span>
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        )}

        {/* Bottom CTA */}
        <div className="mt-12 sm:mt-16 bg-[#1E3B2E] rounded-3xl p-8 sm:p-10 text-center">
          <span className="text-xs font-bold tracking-widest text-[#E0B382] uppercase">Ready to Order?</span>
          <h2 className="font-serif text-2xl sm:text-3xl font-bold text-white mt-2 mb-3">
            {t.catalog_bottom_heading}
          </h2>
          <p className="text-stone-400 text-sm max-w-xl mx-auto mb-6 leading-relaxed">
            {t.catalog_bottom_sub}
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link
              href="/design-submission"
              className="px-8 py-3.5 rounded-full bg-[#8C4B31] hover:bg-[#A3593B] text-white text-xs font-bold transition-all shadow-lg flex items-center gap-2"
            >
              <PenTool size={15} />
              <span>{t.catalog_submit_design}</span>
            </Link>
            <Link
              href="/learn/schedule"
              className="px-8 py-3.5 rounded-full border border-stone-600 hover:border-stone-400 text-stone-300 hover:text-white text-xs font-bold transition-all flex items-center gap-2"
            >
              <span>{t.catalog_workshops}</span>
              <ArrowRight size={14} />
            </Link>
          </div>
        </div>
      </section>

      {/* Mobile Detail Bottom Sheet (Reference Feature) */}
      {selectedMobileProduct && (
        <div className="sheet-backdrop md:hidden" onClick={() => setSelectedMobileProduct(null)}>
          <section className="bottom-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <div className="detail-image relative h-56 rounded-2xl overflow-hidden mb-4 bg-stone-100">
              <img src={selectedMobileProduct.image} alt={selectedMobileProduct.name} className="w-full h-full object-cover" />
              <button
                type="button"
                aria-label="Close details"
                onClick={() => setSelectedMobileProduct(null)}
                className="absolute top-3 right-3 w-8 h-8 rounded-full bg-white/90 text-stone-800 flex items-center justify-center shadow-md cursor-pointer"
              >
                <X size={18} />
              </button>
              <span className="absolute bottom-3 left-3 bg-stone-900/70 backdrop-blur-xs text-white text-[10px] font-semibold px-2.5 py-1 rounded-full">
                1 / {selectedMobileProduct.gallery.length || 1}
              </span>
            </div>
            <div className="eyebrow">{selectedMobileProduct.category}</div>
            <h2 className="font-serif text-2xl font-bold text-stone-900 mt-1 mb-2">{selectedMobileProduct.name}</h2>
            <p className="text-stone-600 text-xs leading-relaxed mb-4">
              {selectedMobileProduct.description || "A production-tested silhouette customized with your dimensions, colors, artwork and handle architecture."}
            </p>
            {selectedMobileProduct.is_client_work && <div className="case-notice">
              <ShieldCheck size={18} className="text-[#1E3B2E] shrink-0 mt-0.5" />
              <span><strong>Client case study.</strong> Final artwork shown belongs to its brand. Your batch is made uniquely for you.</span>
            </div>}
            <div className="spec-grid rounded-xl overflow-hidden my-4 border border-stone-200">
              <div><span>Material</span><strong>{selectedMobileProduct.material || `${selectedMobileProduct.gsm || 220} GSM Kraft`}</strong></div>
              <div><span>Structure</span><strong>{PRODUCT_TYPE_LABELS[selectedMobileProduct.product_type || "paper_bag"].en}</strong></div>
              <div><span>Origin</span><strong>Addis Ababa, Ethiopia</strong></div>
              <div><span>Terms</span><strong>Factory reviewed</strong></div>
            </div>
            <div className="sheet-action pt-3 border-t border-stone-200 gap-2">
              <div>
                <span>{selectedMobileProduct.is_client_work ? "Similar design" : "Catalog price"}</span>
                <strong>
                  {selectedMobileProduct.is_client_work
                    ? "Request quote"
                    : `${selectedMobileProduct.price} ETB`}
                </strong>
              </div>
              <div className="flex items-center gap-2">
                {!selectedMobileProduct.is_client_work &&
                  selectedMobileProduct.is_available !== false &&
                  (selectedMobileProduct.stock_quantity ?? 0) > 0 &&
                  selectedMobileProduct.price > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        addItem(
                          {
                            id: selectedMobileProduct.id,
                             productId: selectedMobileProduct.id,
                             product_type: selectedMobileProduct.product_type,
                             specs_json: selectedMobileProduct.specs_json,
                            name: selectedMobileProduct.name,
                            price: selectedMobileProduct.price,
                            image: selectedMobileProduct.image,
                            category: selectedMobileProduct.category,
                            stock_quantity: selectedMobileProduct.stock_quantity ?? undefined,
                            bundleSize: selectedMobileProduct.bundleSize,
                          },
                          1
                        );
                        setSelectedMobileProduct(null);
                        setIsCartOpen(true);
                      }}
                      className="px-4 py-3 rounded-xl bg-[#1E3B2E] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <ShoppingBag size={14} />
                      <span>Add</span>
                    </button>
                  )}
                <Link
                  href={studioLink(selectedMobileProduct)}
                  className="btn-primary text-xs py-3 px-4 rounded-xl flex items-center justify-center gap-1.5"
                >
                  <span>Commission</span>
                  <ArrowRight size={14} />
                </Link>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* Lightbox Modal */}
      {lightboxProduct && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-6 relative shadow-2xl">
            <button
              onClick={() => setLightboxProduct(null)}
              className="absolute top-4 right-4 p-1.5 rounded-full bg-stone-100 text-stone-600 hover:bg-stone-200 cursor-pointer"
            >
              <X size={18} />
            </button>

            <div className="flex flex-col sm:flex-row gap-6">
              <div className="w-full sm:w-1/2 h-72 rounded-2xl overflow-hidden bg-stone-100">
                <img
                  src={lightboxProduct.image}
                  alt={lightboxProduct.name}
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="w-full sm:w-1/2 flex flex-col justify-between">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#8C4B31] bg-amber-50 px-2 py-0.5 rounded-md inline-block mb-2">
                    {lightboxProduct.category}
                  </span>
                  <h3 className="font-serif text-2xl font-bold text-stone-900 leading-tight">
                    {lightboxProduct.name}
                  </h3>
                  {lightboxProduct.client && (
                    <p className="text-xs text-stone-500 mt-1">Made for: <strong className="text-stone-700">{lightboxProduct.client}</strong></p>
                  )}
                  <p className="text-stone-600 text-xs mt-3 leading-relaxed">
                    {lightboxProduct.description || "Manufactured with pride in Addis Ababa, Ethiopia using heavy-duty biodegradable kraft."}
                  </p>

                  {/* Quick specs */}
                  <div className="mt-4 grid grid-cols-2 gap-2 text-[11px]">
                    {lightboxProduct.gsm && (
                      <div className="bg-stone-50 rounded-lg p-2 border border-stone-100">
                        <span className="text-stone-400 block">Paper weight</span>
                        <span className="font-bold text-stone-800">{lightboxProduct.gsm} GSM</span>
                      </div>
                    )}
                    {lightboxProduct.handleType && (
                      <div className="bg-stone-50 rounded-lg p-2 border border-stone-100">
                        <span className="text-stone-400 block">Handle</span>
                        <span className="font-bold text-stone-800">{lightboxProduct.handleType}</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="pt-4 border-t border-stone-100 flex items-center justify-end gap-3 mt-4">
                  <button
                    onClick={() => setLightboxProduct(null)}
                    className="px-4 py-2 rounded-full text-xs font-bold text-stone-600 hover:bg-stone-100 cursor-pointer"
                  >
                    Close
                  </button>
                  <Link
                    href={`/products/${lightboxProduct.id}`}
                    className="px-5 py-2.5 rounded-full bg-[#1E3B2E] text-white text-xs font-bold hover:bg-[#8C4B31] transition-colors"
                  >
                    Full Details →
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
