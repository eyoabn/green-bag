"use client";

import { useState, useEffect, useMemo, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { sanitizeHref } from "@/utils/validation";
import { useLanguage } from "@/context/LanguageContext";
import BagDesignBlueprint from "@/components/BagDesignBlueprint";
import DesignSettlement, { type Settlement } from "@/components/DesignSettlement";
import { useDesignUpdates } from "@/components/useDesignUpdates";
import { ProductionTimeline, PRODUCTION_PIPELINE } from "@/components/ProductionTimeline";
import { getNextProductionStage, quoteFieldErrors } from "@/utils/orderWorkflowRules";
import { FieldFeedback, fieldProps, focusField, type FieldErrors } from "@/components/FieldFeedback";
import { etb, settlementSummary } from "@/utils/settlement";
import { PRODUCT_TYPE_LABELS, type ProductType } from "@/utils/productTypes";
import {
  PenTool,
  FileText,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  ArrowRight,
  Sparkles,
  Check,
  X,
  ShoppingBag,
  AlertCircle,
  DollarSign,
  ShieldCheck,
  Layers,
  Truck,
  Building2,
  User,
  Phone,
  MapPin,
  QrCode,
  Search,
  RefreshCw,
  Inbox,
  Ban,
  ChevronDown,
  ChevronUp,
  PackageCheck,
} from "lucide-react";

interface DesignItem {
  settlement?: Settlement;
  id: string;
  submitted_by: string;
  title: string;
  file_path: string;
  description: string;
  quantity?: string;
  dimensions?: string;
  gsm?: number;
  handle_type?: string;
  print_finish?: string;
  urgency?: string;
  specs_json?: any;
  admin_reply?: string | null;
  quoted_price: number | null;
  status: "new" | "reviewing" | "quoted" | "accepted" | "declined";
  linked_order_id?: string | null;
  created_at: string;
  updated_at: string;
  profiles?: {
    id: string;
    full_name: string;
    email: string;
    phone: string;
  };
}

type WorkflowBucket =
  | "all"
  | "needs_review"
  | "awaiting_payment"
  | "verify_payment"
  | "in_production"
  | "delivery"
  | "declined";

const MANUFACTURING_STAGES = [
  { id: "payment_verified", label: "Payment Approved" },
  { id: "plate_engraving", label: "Plate Engraving" },
  { id: "printing_and_cutting", label: "Printing & Cutting" },
  { id: "assembly_and_qc", label: "Assembly & QC" },
  { id: "ready_for_delivery", label: "Finished / Ready" },
  { id: "delivered", label: "Delivered" },
];

function parseDesignSpecs(design: DesignItem): Record<string, any> {
  try {
    if (!design.specs_json) return {};
    return typeof design.specs_json === "string"
      ? JSON.parse(design.specs_json)
      : design.specs_json;
  } catch {
    return {};
  }
}

function getWorkflowBucket(design: DesignItem, specs: Record<string, any>): WorkflowBucket {
  if (design.status === "declined") return "declined";
  if (design.status === "new" || design.status === "reviewing") return "needs_review";
  if (design.status === "quoted") return "awaiting_payment";

  // accepted
  const stage = specs.production_stage || "";
  const wf = specs.workflow_stage || "";
  if (
    stage === "ready_for_delivery" ||
    stage === "delivered" ||
    wf === "finished" ||
    wf === "delivery_confirmed" ||
    wf === "delivered"
  ) {
    return "delivery";
  }
  if (specs.payment_verified) return "in_production";
  if (specs.payment_submitted && specs.payment_proof_url) return "verify_payment";
  return "awaiting_payment";
}

function AdminDesignsContent() {
  const { lang } = useLanguage();
  const isAm = lang === "am";
  const searchParams = useSearchParams();
  const focusedDesignId = searchParams?.get("id") || null;

  const [designs, setDesigns] = useState<DesignItem[]>([]);
  useDesignUpdates<DesignItem>(setDesigns,focusedDesignId);
  const [bankAccounts, setBankAccounts] = useState<any[]>([]);
  const [selectedFilter, setSelectedFilter] = useState<WorkflowBucket>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Per-design form state
  const [quotePrices, setQuotePrices] = useState<Record<string, string>>({});
  const [depositAmounts, setDepositAmounts] = useState<Record<string, string>>({});
  const [expectedProdTimes, setExpectedProdTimes] = useState<Record<string, string>>({});
  const [adminReplies, setAdminReplies] = useState<Record<string, string>>({});
  const [selectedBankAccounts, setSelectedBankAccounts] = useState<Record<string, string>>({});
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});
  const [showRejectBox, setShowRejectBox] = useState<Record<string, boolean>>({});
  const [stageLocations, setStageLocations] = useState<Record<string, string>>({});
  const [stageExpectedDates, setStageExpectedDates] = useState<Record<string, string>>({});
  const [stageNotes, setStageNotes] = useState<Record<string, string>>({});
  const [showCorrectBox, setShowCorrectBox] = useState<Record<string, boolean>>({});
  const [correctTargets, setCorrectTargets] = useState<Record<string, string>>({});
  const [correctReasons, setCorrectReasons] = useState<Record<string, string>>({});
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [quoteAttempt,setQuoteAttempt]=useState<Record<string,boolean>>({});
  const [localIssues,setLocalIssues]=useState<Record<string,FieldErrors>>({});
  const controlId=(id:string,field:string)=>`job-${id}-${field}`;
  const report=(id:string,issues:FieldErrors,focus=true)=>{setLocalIssues(p=>({...p,[id]:issues}));if(focus && Object.keys(issues).length)focusField(controlId(id,Object.keys(issues)[0]));};
  const quoteDraft=(id:string)=>({quoted_price:quotePrices[id],deposit_amount:depositAmounts[id],expected_production_time:expectedProdTimes[id],bank_account_id:selectedBankAccounts[id],location:stageLocations[id],expected_date:stageExpectedDates[id]});

  // Expanded design blueprint sections
  const [expandedBlueprints, setExpandedBlueprints] = useState<Record<string, boolean>>({});
  // Auto-loaded payment proof signed URLs
  const [paymentProofUrls, setPaymentProofUrls] = useState<Record<string, string>>({});

  const showToast = (type: "success" | "error", text: string) => {
    setToastMsg({ type, text });
    setTimeout(() => setToastMsg(null), 5000);
  };

  const loadPaymentProofUrl = async (designId: string, path: string) => {
    if (!path || path.startsWith("qr-ref://")) return;
    try {
      const res = await fetch(
        `/api/storage/signed-url?bucket=payment-proofs&path=${encodeURIComponent(path)}`
      );
      const data = await res.json();
      if (res.ok && data.signedUrl) {
        setPaymentProofUrls((prev) => ({ ...prev, [path]: data.signedUrl }));
      }
    } catch {}
  };

  const loadDesigns = async () => {
    setLoading(designs.length===0);
    setErrorMsg(null);
    try {
      const [res, banksRes] = await Promise.all([
        fetch(`/api/designs?focus=${encodeURIComponent(focusedDesignId || "")}`, { cache: "no-store", headers: { "Cache-Control": "no-cache" } }),
        fetch("/api/bank-accounts", { cache: "no-store", headers: { "Cache-Control": "no-cache" } }).catch(
          () => null
        ),
      ]);

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load custom designs.");

      const loadedDesigns: DesignItem[] = data.designs || [];
      setDesigns(loadedDesigns);

      if (banksRes && banksRes.ok) {
        const banksData = await banksRes.json();
        const accs = banksData.accounts || banksData.bankAccounts || [];
        setBankAccounts(accs);
      }

      const quotes: Record<string, string> = {};
      const deposits: Record<string, string> = {};
      const prodTimes: Record<string, string> = {};
      const replies: Record<string, string> = {};
      const designatedBanks: Record<string, string> = {};
      const defaultBlueprints: Record<string, boolean> = {};

      loadedDesigns.forEach((d) => {
        const specs = parseDesignSpecs(d);
        if (d.quoted_price) quotes[d.id] = String(d.quoted_price);
        if (specs.deposit_amount) deposits[d.id] = String(specs.deposit_amount);
        if (specs.expected_production_time) prodTimes[d.id] = String(specs.expected_production_time);
        if (d.admin_reply) replies[d.id] = d.admin_reply;
        if (specs.designated_bank_account_id) {
          designatedBanks[d.id] = specs.designated_bank_account_id;
        }
        // Keep complete bag visual + parts expanded by default for new/reviewing/focused requests
        if (d.status === "new" || d.status === "reviewing" || d.id === focusedDesignId) {
          defaultBlueprints[d.id] = true;
        }
        // Automatically load payment screenshot preview when a slip is attached
        if (specs.payment_proof_url && !specs.payment_proof_url.startsWith("qr-ref://")) {
          loadPaymentProofUrl(d.id, specs.payment_proof_url);
        }
      });

      setQuotePrices(p=>({...quotes,...p}));
      setDepositAmounts(p=>({...deposits,...p}));
      setExpectedProdTimes(p=>({...prodTimes,...p}));
      setAdminReplies(p=>({...replies,...p}));
      setSelectedBankAccounts(p=>({...designatedBanks,...p}));
      const quoted=loadedDesigns.filter(d=>d.status==='quoted');
      setStageLocations(p=>({...Object.fromEntries(quoted.map(d=>[d.id,parseDesignSpecs(d).initial_station || ''])),...p}));
      setStageExpectedDates(p=>({...Object.fromEntries(quoted.map(d=>[d.id,parseDesignSpecs(d).expected_date || ''])),...p}));
      setExpandedBlueprints((prev) => ({ ...defaultBlueprints, ...prev }));
    } catch (err: any) {
      console.error("Load designs error:", err);
      setErrorMsg(err.message || "Failed to load designs");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDesigns();
  }, [focusedDesignId]);

  const metrics = useMemo(() => {
    const counts = {
      all: designs.length,
      needs_review: 0,
      awaiting_payment: 0,
      verify_payment: 0,
      in_production: 0,
      delivery: 0,
      declined: 0,
    };

    designs.forEach((d) => {
      const bucket = getWorkflowBucket(d, parseDesignSpecs(d));
      counts[bucket] += 1;
    });

    return counts;
  }, [designs]);

  const filteredDesigns = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();

    return designs
      .filter((d) => {
        if (focusedDesignId && d.id !== focusedDesignId && selectedFilter === "all" && !q) {
          return true;
        }
        const specs = parseDesignSpecs(d);
        const bucket = getWorkflowBucket(d, specs);
        if (selectedFilter !== "all" && bucket !== selectedFilter) return false;
        if (!q) return true;

        const titleMatch = (d.title || "").toLowerCase().includes(q);
        const idMatch = d.id.toLowerCase().includes(q);
        const nameMatch = (specs.customerName || d.profiles?.full_name || "").toLowerCase().includes(q);
        const emailMatch = (d.profiles?.email || "").toLowerCase().includes(q);
        const phoneMatch = (specs.contactPhone || d.profiles?.phone || "").toLowerCase().includes(q);
        const brandMatch = (specs.companyBrand || "").toLowerCase().includes(q);
        return titleMatch || idMatch || nameMatch || emailMatch || phoneMatch || brandMatch;
      })
      .sort((a, b) => {
        // Put deep-linked notification design at the very top
        if (focusedDesignId) {
          if (a.id === focusedDesignId) return -1;
          if (b.id === focusedDesignId) return 1;
        }
        return 0;
      });
  }, [designs, selectedFilter, searchQuery, focusedDesignId]);

  const handleAcceptAndQuote = async (id: string) => {
    setQuoteAttempt(p=>({...p,[id]:true}));report(id,{});
    const issues=quoteFieldErrors(quoteDraft(id),bankAccounts.map(b=>b.id));
    if(Object.keys(issues).length) {focusField(controlId(id,Object.keys(issues)[0]));return;}
    const priceNum=Number(quotePrices[id]),depositNum=Number(depositAmounts[id]);
    const prodTime = (expectedProdTimes[id] || "").trim();

    const targetBankId = selectedBankAccounts[id];
    const defaultNote = `Design accepted. Total: ${priceNum.toLocaleString()} ETB; deposit due: ${depositNum.toLocaleString()} ETB. Expected production time: ${prodTime}. Use the current bank details on this design and attach your receipt.`;

    setActionLoadingId(id);
    try {
      const res = await fetch(`/api/designs/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "accept_and_quote",
          expectedUpdatedAt:designs.find(d=>d.id===id)?.updated_at,
          quoted_price: priceNum,
          deposit_amount: depositNum,
           expected_production_time: prodTime,
           location: stageLocations[id]?.trim(),
           expected_date: stageExpectedDates[id],
          admin_reply: adminReplies[id]?.trim() || defaultNote,
          bank_account_id: targetBankId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {if(data.fields) {report(id,data.fields);return;}throw new Error(data.error || "Failed to send quotation.");}
      setQuoteAttempt(p=>({...p,[id]:false}));

      await loadDesigns();
      showToast(
        "success",
        isAm
          ? `ዋጋ (${priceNum.toLocaleString()} ETB) እና የቅድመ ክፍያ መረጃ ለደንበኛው ተልኳል።`
          : `Sent quote (${priceNum.toLocaleString()} ETB, deposit ${depositNum.toLocaleString()} ETB, ${prodTime}) & payment accounts to customer.`
      );
    } catch (err: any) {
      report(id,{quoteAction:err.message || "Could not send this quote. Please retry."},false);
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleDeclineDesign = async (id: string) => {
    const reason = (adminReplies[id] || "").trim();
    if (!reason) {
      setQuoteAttempt(p=>({...p,[id]:false}));report(id,{admin_reply:"Explain why the factory cannot manufacture this design."});
      return;
    }
    if (!confirm(`Decline this design and notify customer?\nReason: "${reason}"`)) return;

    setActionLoadingId(id);
    try {
      const res = await fetch(`/api/designs/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "decline_design", admin_reply: reason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to decline design.");

      await loadDesigns();
      showToast(
        "success",
        isAm ? "ዲዛይኑ ውድቅ ተደርጓል እና ለደንበኛው ማሳወቂያ ተልኳል።" : "Design marked as declined and customer notified."
      );
    } catch (err: any) {
      report(id,{quoteAction:err.message || "Could not decline this design."},false);
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleUpdateStatusAndQuote = async (id: string, newStatus?: string) => {
    setActionLoadingId(id);
    try {
      const payload: Record<string, any> = {};
      if (newStatus) payload.status = newStatus;
      const rawPrice = quotePrices[id];
      if (rawPrice !== undefined && rawPrice !== "") {
        payload.quoted_price = Number(rawPrice);
      }
      const reply = adminReplies[id];
      if (reply !== undefined) {
        payload.admin_reply = reply;
      }

      const res = await fetch(`/api/designs/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update design.");

      await loadDesigns();
      showToast("success", "Design note/status saved and customer notified.");
    } catch (err: any) {
      showToast("error", err.message || "Could not update design.");
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleVerifyPayment = async (id: string) => {
    setActionLoadingId(id);
    try {
      const res = await fetch(`/api/designs/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "verify_payment", expectedProofPath:designs.find(d=>d.id===id)?.specs_json?.payment_proof_url }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to verify payment.");

      await loadDesigns();
      showToast("success", "Payment approved and production started! Customer notified.");
    } catch (err: any) {
      report(id,{receiptAction:err.message || "Failed to approve payment."},false);
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleRejectPayment = async (id: string) => {
    const reason = (rejectReasons[id] || "").trim();
    if (!reason) {
      report(id,{rejectReason:"Tell the customer what needs correcting on the receipt."});
      return;
    }
    setActionLoadingId(id);
    try {
      const res = await fetch(`/api/designs/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reject_payment", reason, expectedProofPath:designs.find(d=>d.id===id)?.specs_json?.payment_proof_url }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to reject payment screenshot.");

      setShowRejectBox((prev) => ({ ...prev, [id]: false }));
      await loadDesigns();
      showToast(
        "success",
        isAm
          ? "የክፍያ ደረሰኝ ውድቅ ተደርጓል፤ ደንበኛው እንደገና እንዲልክ ማሳወቂያ ተልኳል።"
          : "Payment screenshot rejected; customer notified to re-upload."
      );
    } catch (err: any) {
      report(id,{receiptAction:err.message || "Failed to return the receipt."},false);
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleAdvanceStage = async (id: string, stage: string, trackingOnly=false) => {
    if(!trackingOnly && stage==='ready_for_delivery' && !stageLocations[id]?.trim()) {report(id,{dispatchLocation:"Enter the pickup or dispatch location to mark this job ready."});return;}
    report(id,{});
    setActionLoadingId(id);
    try {
      const res = await fetch(`/api/designs/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: trackingOnly ? "update_tracking" : "advance_stage",
          expectedUpdatedAt:designs.find(d=>d.id===id)?.updated_at,
          stage,
          location: (stageLocations[id] || "").trim() || undefined,
          expected_date: (stageExpectedDates[id] || "").trim() || undefined,
          note: (stageNotes[id] || "").trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to advance stage.");

      setStageLocations((prev) => ({ ...prev, [id]: "" }));
      setStageExpectedDates((prev) => ({ ...prev, [id]: "" }));
      setStageNotes((prev) => ({ ...prev, [id]: "" }));
      await loadDesigns();
      showToast(
        "success",
        isAm
          ? `ደረጃው ወደ "${stage.replace(/_/g, " ")}" ተዘምኗል። ደንበኛው ማሳወቂያ ደርሶታል።`
          : trackingOnly ? "Factory tracking updated. Customer notified." : `Stage updated to "${stage.replace(/_/g, " ")}". Customer notified.`
      );
    } catch (err: any) {
      report(id,{stageAction:err.message || "Could not update this stage. Please retry."},false);
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleCorrectStage = async (id: string, fallbackStage: string) => {
    const targetStage = correctTargets[id] || fallbackStage;
    const reason = (correctReasons[id] || "").trim();
    if (!reason) {
      report(id,{correction:"Explain why the recorded stage needs correcting."});
      return;
    }

    setActionLoadingId(id);
    try {
      const res = await fetch(`/api/designs/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "correct_stage",
          stage: targetStage,
          reason,
          location: (stageLocations[id] || "").trim() || undefined,
          expected_date: (stageExpectedDates[id] || "").trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to correct stage.");

      setShowCorrectBox((prev) => ({ ...prev, [id]: false }));
      setCorrectReasons((prev) => ({ ...prev, [id]: "" }));
      await loadDesigns();
      showToast(
        "success",
        isAm
          ? "የምርት ደረጃው ታርሟል እና በታሪክ ተመዝግቧል።"
          : "Stage corrected and recorded in history. Customer notified."
      );
    } catch (err: any) {
      report(id,{correction:err.message || "Could not correct this stage."});
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleMarkFinished = async (id: string) => {
    setActionLoadingId(id);
    try {
      const res = await fetch(`/api/designs/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "mark_finished" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to mark production finished.");

      await loadDesigns();
      showToast("success", "Marked finished & ready for delivery! Customer notified to pick delivery method.");
    } catch (err: any) {
      showToast("error", err.message || "Failed to mark finished.");
    } finally {
      setActionLoadingId(null);
    }
  };

  const FILTER_PILLS: { id: WorkflowBucket; label: string; count: number; urgent?: boolean }[] = [
    { id: "all", label: "All Requests", count: metrics.all },
    { id: "needs_review", label: "1. Needs Review", count: metrics.needs_review, urgent: metrics.needs_review > 0 },
    { id: "awaiting_payment", label: "2. Waiting Payment", count: metrics.awaiting_payment },
    { id: "verify_payment", label: "3. Verify Screenshot", count: metrics.verify_payment, urgent: metrics.verify_payment > 0 },
    { id: "in_production", label: "4. In Production", count: metrics.in_production },
    { id: "delivery", label: "5. Finished & Delivery", count: metrics.delivery },
    { id: "declined", label: "Declined", count: metrics.declined },
  ];

  return (
    <div className="flex w-full min-w-0 max-w-7xl flex-col mx-auto space-y-6 pb-16 [overflow-wrap:anywhere]">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-xs font-bold uppercase tracking-wider text-[#8C4B31]">
              Custom Manufacturing &amp; Design Desk
            </span>
          </div>
          <h1 className="font-serif text-3xl sm:text-4xl font-bold text-stone-900 mt-1">
            Customer Design Submissions &amp; Production
          </h1>
          <p className="text-xs text-stone-500 mt-1 max-w-3xl">
            Review packaging briefs, send a quote and bank details, verify receipts, and publish factory progress to the customer.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            onClick={loadDesigns}
            disabled={loading}
            className="px-4 py-2.5 rounded-xl bg-white hover:bg-stone-100 border border-stone-200 text-stone-700 text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            <span>Refresh</span>
          </button>

          <Link
            href="/admin/orders"
            className="px-4 py-2.5 rounded-xl bg-[#1E3B2E] hover:bg-[#8C4B31] text-white text-xs font-bold transition-all shadow-xs flex items-center gap-1.5"
          >
            <ShoppingBag size={14} />
            <span>Orders Queue</span>
          </Link>
        </div>
      </div>

      {/* Inline Toast Feedback */}
      {toastMsg && (
        <div
          className={`p-4 rounded-2xl border text-xs font-semibold flex items-center justify-between gap-3 shadow-sm animate-in fade-in ${
            toastMsg.type === "success"
              ? "bg-emerald-50 border-emerald-300 text-emerald-950"
              : "bg-red-50 border-red-300 text-red-900"
          }`}
        >
          <span className="flex items-center gap-2">
            {toastMsg.type === "success" ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
            <span>{toastMsg.text}</span>
          </span>
          <button onClick={() => setToastMsg(null)} className="text-xs font-bold opacity-60 hover:opacity-100 cursor-pointer">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Executive Stage Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <button
          type="button"
          onClick={() => setSelectedFilter("needs_review")}
          className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
            metrics.needs_review > 0
              ? "bg-amber-50/80 border-amber-300 ring-1 ring-amber-300"
              : "bg-white border-stone-200"
          }`}
        >
          <span className="text-[10px] font-bold text-amber-900 uppercase tracking-wider block">
            1. Needs Review
          </span>
          <span className="font-serif text-2xl font-bold text-amber-950 mt-1 block">
            {metrics.needs_review}
          </span>
          <span className="text-[10px] text-amber-800 block">Inspect parts &amp; quote</span>
        </button>

        <button
          type="button"
          onClick={() => setSelectedFilter("awaiting_payment")}
          className="p-4 rounded-2xl bg-white border border-stone-200 text-left hover:border-stone-300 transition-all cursor-pointer"
        >
          <span className="text-[10px] font-bold text-purple-900 uppercase tracking-wider block">
            2. Waiting Payment
          </span>
          <span className="font-serif text-2xl font-bold text-purple-950 mt-1 block">
            {metrics.awaiting_payment}
          </span>
          <span className="text-[10px] text-stone-500 block">Client sending transfer</span>
        </button>

        <button
          type="button"
          onClick={() => setSelectedFilter("verify_payment")}
          className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
            metrics.verify_payment > 0
              ? "bg-blue-50/80 border-blue-300 ring-1 ring-blue-300"
              : "bg-white border-stone-200"
          }`}
        >
          <span className="text-[10px] font-bold text-blue-900 uppercase tracking-wider block">
            3. Verify Screenshot
          </span>
          <span className="font-serif text-2xl font-bold text-blue-950 mt-1 block">
            {metrics.verify_payment}
          </span>
          <span className="text-[10px] text-blue-800 block">Approve to start plant</span>
        </button>

        <button
          type="button"
          onClick={() => setSelectedFilter("in_production")}
          className="p-4 rounded-2xl bg-white border border-stone-200 text-left hover:border-stone-300 transition-all cursor-pointer"
        >
          <span className="text-[10px] font-bold text-emerald-800 uppercase tracking-wider block">
            4. In Production
          </span>
          <span className="font-serif text-2xl font-bold text-emerald-950 mt-1 block">
            {metrics.in_production}
          </span>
          <span className="text-[10px] text-emerald-700 block">Printing &amp; assembly</span>
        </button>

        <button
          type="button"
          onClick={() => setSelectedFilter("delivery")}
          className="p-4 rounded-2xl bg-white border border-stone-200 text-left hover:border-stone-300 transition-all cursor-pointer col-span-2 sm:col-span-1"
        >
          <span className="text-[10px] font-bold text-[#8C4B31] uppercase tracking-wider block">
            5. Finished &amp; Delivery
          </span>
          <span className="font-serif text-2xl font-bold text-stone-900 mt-1 block">
            {metrics.delivery}
          </span>
          <span className="text-[10px] text-stone-500 block">Ready / Delivered</span>
        </button>
      </div>

      {/* Search & Filter Bar */}
      <div className="bg-white p-4 sm:p-5 rounded-3xl border border-stone-200/90 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              placeholder="Search by customer name, brand, title, phone, email, or #ID..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 rounded-2xl border border-stone-300 text-xs bg-[#FAF7F2] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#8C4B31]/30 font-medium"
            />
          </div>

          <div className="flex items-center gap-2 text-xs">
            <Link
              href="/admin/bank-accounts"
              className="px-3 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 border border-stone-200 text-stone-700 font-bold flex items-center gap-1.5"
            >
              <Building2 size={13} className="text-[#1E3B2E]" />
              <span>{bankAccounts.length} Active Company Accounts</span>
            </Link>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-stone-100 pt-3">
          {FILTER_PILLS.map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setSelectedFilter(pill.id)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                selectedFilter === pill.id
                  ? "bg-[#1E3B2E] text-white shadow-xs"
                  : "bg-[#FAF7F2] text-stone-700 hover:bg-stone-200/70 border border-stone-300/80"
              }`}
            >
              <span>{pill.label}</span>
              <span
                className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                  selectedFilter === pill.id
                    ? "bg-white/20 text-white"
                    : pill.urgent
                    ? "bg-amber-400 text-stone-950"
                    : "bg-stone-200 text-stone-700"
                }`}
              >
                {pill.count}
              </span>
            </button>
          ))}
        </div>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-center gap-2 font-semibold">
          <AlertCircle size={16} className="shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Design Cards List */}
      {loading ? (
        <div className="bg-white rounded-3xl border border-stone-200 p-16 text-center text-stone-400 text-xs">
          <div className="w-8 h-8 border-2 border-[#1E3B2E] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          Loading custom design requests...
        </div>
      ) : errorMsg ? <button className="btn-secondary" onClick={loadDesigns}>Retry design desk</button> : filteredDesigns.length === 0 ? (
        <div className="bg-white rounded-3xl border border-stone-200 p-16 text-center text-stone-500 space-y-2">
          <Inbox size={36} className="mx-auto text-stone-300 mb-1" />
          <h3 className="font-serif text-lg font-bold text-stone-800">No Matching Designs</h3>
          <p className="text-xs text-stone-400 max-w-md mx-auto">
            Try switching filter tabs or clearing your search query.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {filteredDesigns.map((design) => {
            const specsObj = parseDesignSpecs(design);
            const bucket = getWorkflowBucket(design, specsObj);
            const isPaymentSubmitted = Boolean(specsObj.payment_submitted);
            const isPaymentVerified = Boolean(specsObj.payment_verified);
            const isPaymentRejected = Boolean(specsObj.payment_rejected);
            const paymentProofUrl = paymentProofUrls[specsObj.payment_proof_url];
            const currentStage =
              specsObj.production_stage || (isPaymentVerified ? "printing_and_cutting" : "quote_accepted");
            const blueprintOpen = expandedBlueprints[design.id] ?? true;
            const issues:FieldErrors={...(quoteAttempt[design.id]?quoteFieldErrors(quoteDraft(design.id),bankAccounts.map(b=>b.id)):{}),...localIssues[design.id]};
            const inputProps=(key:string)=>({...fieldProps(controlId(design.id,key),issues[key]),name:key});
            const feedback=(key:string)=><FieldFeedback id={controlId(design.id,key)} message={issues[key]}/>;
            const ledger=design.settlement ? settlementSummary(design.settlement,specsObj.balance_receipt?.status) : null;

            const bucketBadgeMap: Record<WorkflowBucket, { label: string; cls: string }> = {
              all: { label: "Submitted", cls: "bg-stone-100 text-stone-800 border-stone-200" },
              needs_review: {
                label: "1. Review Design & Quote",
                cls: "bg-amber-100 text-amber-900 border-amber-300",
              },
              awaiting_payment: {
                label: isPaymentRejected
                  ? "Payment Rejected • Re-upload Needed"
                  : design.status === "accepted"
                  ? "Quote Accepted • Awaiting Screenshot"
                  : "2. 'We Can Do It!' Sent • Awaiting Payment",
                cls: isPaymentRejected
                  ? "bg-red-100 text-red-900 border-red-300"
                  : "bg-purple-100 text-purple-900 border-purple-300",
              },
              verify_payment: {
                label: "3. Verify Payment Screenshot",
                cls: "bg-blue-100 text-blue-900 border-blue-300 font-bold",
              },
              in_production: {
                label: "4. Payment Approved • In Production",
                cls: "bg-emerald-100 text-emerald-900 border-emerald-300 font-bold",
              },
              delivery: {
                label:
                  currentStage === "delivered"
                    ? "6. Delivered & Complete"
                    : specsObj.delivery_preference
                    ? "5b. Delivery Scheduled — Dispatch"
                    : "5. Production Finished • Ready for Delivery",
                cls: "bg-[#1E3B2E] text-white border-[#1E3B2E] font-bold",
              },
              declined: {
                label: "Declined / Closed",
                cls: "bg-stone-200 text-stone-700 border-stone-300",
              },
            };

            const badge = bucketBadgeMap[bucket];

            return (
              <div
                key={design.id}
                id={`design-${design.id}`}
                onChangeCapture={e=>{const field=(e.target as HTMLInputElement).name;if(field && localIssues[design.id]?.[field])setLocalIssues(p=>{const updated={...p[design.id]};delete updated[field];return {...p,[design.id]:updated};});}}
                className={`bg-white rounded-3xl border shadow-xs transition-all overflow-hidden ${
                  focusedDesignId === design.id
                    ? "border-[#8C4B31] ring-2 ring-[#8C4B31]/25"
                    : "border-stone-200/90"
                }`}
              >
                {/* Urgent Top Action Strip */}
                {bucket === "needs_review" && (
                  <div className="bg-amber-50 border-b border-amber-200 px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950 font-semibold">
                    <span className="flex items-center gap-1.5">
                      <Sparkles size={14} className="text-[#8C4B31]" />
                      <span>
                        <strong>Step 1 — Factory review:</strong> Check the structure, quantity and artwork. Accept with a price and lead time, or return the design with a reason.
                      </span>
                    </span>
                  </div>
                )}

                {bucket === "verify_payment" && (
                  <div className="bg-blue-50 border-b border-blue-200 px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-blue-950 font-semibold">
                    <span className="flex items-center gap-1.5">
                      <QrCode size={14} className="text-blue-700" />
                      <span>
                        <strong>{isAm ? "ደረጃ 3 — የክፍያ ደረሰኝ ደርሷል:" : "Step 3 — Payment Screenshot Received:"}</strong>{" "}
                        {isAm
                          ? "ከታች ያለውን ደረሰኝ ያረጋግጡ።"
                          : "Inspect the customer's bank receipt below to approve or reject."}
                      </span>
                    </span>
                  </div>
                )}

                {bucket === "delivery" && specsObj.delivery_preference && currentStage !== "delivered" && (
                  <div className="bg-emerald-50 border-b border-emerald-200 px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-950 font-semibold">
                    <span className="flex items-center gap-1.5">
                      <Truck size={14} className="text-emerald-700" />
                      <span>
                        <strong>{isAm ? "ደንበኛው የመረጠው የማድረስ መንገድ:" : "Customer Selected Delivery:"}</strong>{" "}
                        {specsObj.delivery_preference.option === "pickup"
                          ? `Factory pickup · ${specsObj.delivery_preference.address || "Confirm collection point"}`
                          : `Direct Delivery to ${specsObj.delivery_preference.address}`}
                      </span>
                    </span>
                  </div>
                )}

                <div className="min-w-0 space-y-6 p-3 min-[400px]:p-5 sm:p-7">
                  {/* Card Header: Title, Customer Contact, Volume & Price */}
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 border-b border-stone-100 pb-5">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-stone-500 bg-stone-100 px-2.5 py-0.5 rounded-full border border-stone-200">
                          #{design.id.substring(0, 8)}
                        </span>
                        {(() => {
                          const pt: ProductType = (design as any).product_type || specsObj.product_type || "paper_bag";
                          const label = PRODUCT_TYPE_LABELS[pt] || PRODUCT_TYPE_LABELS.paper_bag;
                          return (
                            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#FAF7F2] text-[#1E3B2E] border border-[#d9d2c7]">
                              {isAm ? label.am : label.en}
                              {pt === "corrugated_box" && specsObj.flute_grade ? ` • ${specsObj.flute_grade} Flute` : ""}
                              {pt === "safety_box" && specsObj.capacity ? ` • ${specsObj.capacity}` : ""}
                            </span>
                          );
                        })()}
                        <span className={`px-3 py-0.5 rounded-full text-[11px] border ${badge.cls}`}>
                          {badge.label}
                        </span>
                        {design.linked_order_id && (
                          <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold">
                            Order Linked
                          </span>
                        )}
                      </div>

                      <h2 className="font-serif text-2xl sm:text-3xl font-bold text-stone-900 leading-tight">
                        {design.title || "Custom Paper Packaging Commission"}
                      </h2>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-stone-600 pt-0.5">
                        <span className="inline-flex items-center gap-1 font-bold text-stone-900">
                          <User size={13} className="text-[#1E3B2E]" />
                          <span>{specsObj.customerName || design.profiles?.full_name || "Customer"}</span>
                        </span>
                        {specsObj.companyBrand && (
                          <span className="inline-flex items-center gap-1 font-bold text-[#8C4B31]">
                            <Building2 size={13} />
                            <span>{specsObj.companyBrand}</span>
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1">
                          <Phone size={13} className="text-stone-400" />
                          <span className="font-mono text-stone-800">
                            {specsObj.contactPhone || design.profiles?.phone || "No phone"}
                          </span>
                        </span>
                        <span className="text-stone-400 font-mono">{design.profiles?.email}</span>
                        <span className="inline-flex items-center gap-1 text-stone-500">
                          <MapPin size={13} className="text-stone-400" />
                          <span>{specsObj.deliveryAddress || "Addis Ababa Plant Collection"}</span>
                        </span>
                      </div>
                    </div>

                    <div className="text-left md:text-right bg-[#FAF7F2] md:bg-transparent p-4 md:p-0 rounded-2xl border md:border-0 border-stone-200/80 shrink-0 space-y-1">
                      <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">
                        Quantity &amp; Price
                      </span>
                      <span className="font-serif text-xl font-bold text-[#8C4B31] block">
                        {design.quantity || "Custom"}
                      </span>
                      {design.quoted_price ? (
                        <div>
                          <span className="text-[10px] text-stone-400 block uppercase font-bold">
                            Official Quote
                          </span>
                          <span className="font-mono font-bold text-stone-900 text-lg">
                            {Number(design.quoted_price).toLocaleString()} ETB
                          </span>
                        </div>
                      ) : specsObj.totalPriceEstimate ? (
                        <div>
                          <span className="text-[10px] text-stone-400 block uppercase font-bold">
                            Client Auto-Estimate
                          </span>
                          <span className="font-mono font-bold text-stone-700 text-sm">
                            ~{Number(specsObj.totalPriceEstimate).toLocaleString()} ETB
                          </span>
                        </div>
                      ) : (
                        <span className="text-[11px] font-bold text-amber-700 bg-amber-100 px-2.5 py-0.5 rounded-full inline-block">
                          Needs Quote
                        </span>
                      )}
                      <span className="text-[10px] text-stone-400 block font-mono">
                        {new Date(design.created_at).toLocaleDateString()}
                      </span>
                    </div>
                  </div>

                  {/* SECTION 1: Complete Bag Design Blueprint, Every Part & Images */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-stone-800 flex items-center gap-1.5">
                        <FileText size={14} className="text-[#1E3B2E]" />
                        <span>Submitted structure, specifications &amp; artwork</span>
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedBlueprints((prev) => ({
                            ...prev,
                            [design.id]: !blueprintOpen,
                          }))
                        }
                        className="px-3 py-1 rounded-full bg-stone-100 hover:bg-stone-200 text-xs font-bold text-stone-700 flex items-center gap-1 cursor-pointer"
                      >
                        {blueprintOpen ? (
                          <>
                            <ChevronUp size={13} />
                            <span>Collapse Design Details</span>
                          </>
                        ) : (
                          <>
                            <ChevronDown size={13} />
                            <span>Show packaging design &amp; images</span>
                          </>
                        )}
                      </button>
                    </div>

                    {blueprintOpen && <BagDesignBlueprint design={design} />}
                  </div>

                  {/* SECTION 2: Step 2 Feasibility & Quote Desk (Always visible for new/reviewing/quoted) */}
                  {(design.status === "new" || design.status === "reviewing" || design.status === "quoted") && (
                    <div className="p-5 rounded-2xl bg-[#FAF7F2] border-2 border-stone-200 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <DollarSign size={16} className="text-[#8C4B31]" />
                          <h3 className="text-xs font-bold uppercase tracking-wider text-stone-900">
                            Feasibility Decision &amp; Payment Request (&ldquo;We Can Do It!&rdquo;)
                          </h3>
                        </div>

                        {specsObj.totalPriceEstimate && (
                          <button
                            type="button"
                            onClick={() => {
                              const est = Number(specsObj.totalPriceEstimate);
                              setQuotePrices((prev) => ({
                                ...prev,
                                [design.id]: String(est),
                              }));
                              if (!depositAmounts[design.id]) {
                                setDepositAmounts((prev) => ({
                                  ...prev,
                                  [design.id]: String(Math.round(est * 0.5)),
                                }));
                              }
                              if (!expectedProdTimes[design.id]) {
                                setExpectedProdTimes((prev) => ({
                                  ...prev,
                                  [design.id]: design.urgency || "7-10 business days",
                                }));
                              }
                            }}
                            className="text-[11px] font-bold px-3 py-1 rounded-full bg-amber-100 hover:bg-amber-200 text-amber-950 cursor-pointer"
                          >
                            {isAm ? "የደንበኛውን ግምት ተጠቀም" : "Use Client Estimate"} ({Number(specsObj.totalPriceEstimate).toLocaleString()} ETB)
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label htmlFor={controlId(design.id,'quoted_price')} className="text-[11px] font-bold uppercase tracking-wider text-stone-700 block mb-1">
                            {isAm ? "ጠቅላላ የዋጋ ግምት (ETB) *" : "Confirmed Price to Pay (ETB) *"}
                          </label>
                          <div className="relative">
                            <input
                              type="number"
                              placeholder="e.g. 45000"
                              {...inputProps('quoted_price')} min="0.01" step="0.01" inputMode="decimal" required
                              value={quotePrices[design.id] ?? ""}
                              onChange={(e) =>
                                setQuotePrices({ ...quotePrices, [design.id]: e.target.value })
                              }
                              className="w-full p-2.5 text-xs bg-white border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#8C4B31]/30 font-mono font-bold text-stone-900"
                            />
                            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-stone-400">
                              ETB
                            </span>
                          </div>{feedback('quoted_price')}
                        </div>

                        <div>
                          <label htmlFor={controlId(design.id,'deposit_amount')} className="text-[11px] font-bold uppercase tracking-wider text-stone-700 block mb-1">
                            {isAm ? "የቅድመ ክፍያ መጠን (ETB) *" : "Required Deposit Amount (ETB) *"}
                          </label>
                          <div className="relative">
                            <input
                              type="number"
                              placeholder="e.g. 22500"
                              {...inputProps('deposit_amount')} min="0.01" step="0.01" inputMode="decimal" required
                              value={depositAmounts[design.id] ?? ""}
                              onChange={(e) =>
                                setDepositAmounts({ ...depositAmounts, [design.id]: e.target.value })
                              }
                              className="w-full p-2.5 text-xs bg-white border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#8C4B31]/30 font-mono font-bold text-stone-900"
                            />
                            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-stone-400">
                              ETB
                            </span>
                          </div>{feedback('deposit_amount')}
                        </div>

                        <div>
                          <label htmlFor={controlId(design.id,'expected_production_time')} className="text-[11px] font-bold uppercase tracking-wider text-stone-700 block mb-1">
                            {isAm ? "የሚጠበቀው የማምረቻ ጊዜ *" : "Expected Production Time *"}
                          </label>
                          <input
                            type="text"
                            placeholder={isAm ? "ለምሳሌ 7-10 የስራ ቀናት" : "e.g. 7-10 business days"}
                            value={expectedProdTimes[design.id] ?? ""}
                            {...inputProps('expected_production_time')} required maxLength={120}
                            onChange={(e) =>
                              setExpectedProdTimes({ ...expectedProdTimes, [design.id]: e.target.value })
                            }
                            className="w-full p-2.5 text-xs bg-white border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#8C4B31]/30 font-medium text-stone-900"
                          />{feedback('expected_production_time')}
                        </div>

                        <div>
                          <label htmlFor={controlId(design.id,'bank_account_id')} className="text-[11px] font-bold uppercase tracking-wider text-stone-700 block mb-1">
                            {isAm ? "ዋና የባንክ አካውንት:" : `Primary Payment Account (${bankAccounts.length} Active):`}
                          </label>
                          <select
                            value={selectedBankAccounts[design.id] || ""}
                            {...inputProps('bank_account_id')} required
                            onChange={(e) =>
                              setSelectedBankAccounts({
                                ...selectedBankAccounts,
                                [design.id]: e.target.value,
                              })
                            }
                            className="w-full p-2.5 text-xs bg-white border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#8C4B31]/30 font-semibold text-stone-900"
                          >
                            <option value="">Choose the primary company account</option>
                            {bankAccounts.map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.bank_name} — {b.account_number}
                              </option>
                            ))}
                            </select>{feedback('bank_account_id')}
                            {!bankAccounts.length && <Link className="text-xs underline" href="/admin/bank-accounts">Configure an active company bank account to send a quote.</Link>}
                        </div>
                      </div>

                      <div className="grid min-w-0 gap-3 sm:grid-cols-2"><div><label htmlFor={controlId(design.id,'location')} className="text-xs font-bold">Starting factory / station *</label><input {...inputProps('location')} required maxLength={200} className="form-input" placeholder="Which facility will handle this job?" value={stageLocations[design.id] || ""} onChange={e=>setStageLocations(p=>({...p,[design.id]:e.target.value}))}/>{feedback('location')}</div><div><label htmlFor={controlId(design.id,'expected_date')} className="text-xs font-bold">Target completion date *</label><input {...inputProps('expected_date')} required className="form-input" type="date" value={stageExpectedDates[design.id] || ""} onChange={e=>setStageExpectedDates(p=>({...p,[design.id]:e.target.value}))}/>{feedback('expected_date')}</div></div>
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                          <label htmlFor={controlId(design.id,'admin_reply')} className="text-[11px] font-bold uppercase tracking-wider text-stone-700">
                            Reply Message to Customer (Included in Notification):
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              const priceVal = quotePrices[design.id];
                              const amountIssues=quoteFieldErrors(quoteDraft(design.id));
                              if(amountIssues.quoted_price || amountIssues.deposit_amount) {report(design.id,Object.fromEntries(Object.entries(amountIssues).filter(([k])=>k==='quoted_price'||k==='deposit_amount')));return;}
                              const autoText = `We can do it! We checked every part of your design (${
                                design.dimensions || "custom size"
                              }). Total: ${Number(priceVal).toLocaleString()} ETB. Deposit due: ${Number(depositAmounts[design.id]).toLocaleString()} ETB. Use the active company accounts shown on your design and upload your receipt for verification.`;
                              setAdminReplies({ ...adminReplies, [design.id]: autoText });
                            }}
                            className="text-[10px] font-bold text-[#8C4B31] hover:underline cursor-pointer flex items-center gap-1"
                          >
                            <Sparkles size={12} />
                            <span>Auto-Fill &ldquo;We Can Do It! + Accounts&rdquo; Message</span>
                          </button>
                        </div>
                        <textarea
                          rows={2}
                          {...inputProps('admin_reply')} maxLength={2000}
                          placeholder="Add a note about the quote and deposit, or explain why a revision is needed."
                          value={adminReplies[design.id] ?? ""}
                          onChange={(e) =>
                            setAdminReplies({ ...adminReplies, [design.id]: e.target.value })
                          }
                          className="w-full p-3 text-xs bg-white border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#8C4B31]/30 font-medium"
                        />{feedback('admin_reply')}
                      </div>
                      {issues.quoteAction && <p role="alert" className="text-sm text-red-800">{issues.quoteAction}</p>}
                      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#d9d2c7]">
                        <button
                          type="button"
                          onClick={() => handleAcceptAndQuote(design.id)}
                          disabled={actionLoadingId === design.id}
                          className="px-5 py-2.5 rounded-xl bg-[#8C4B31] hover:bg-[#1E3B2E] disabled:opacity-40 text-white text-xs font-bold transition-all shadow-sm flex items-center gap-2 cursor-pointer"
                        >
                          <CheckCircle2 size={15} />
                          <span>
                            {isAm ? "ተቀበል እና ዋጋ ላክ" : "Accept & Send Quote"}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDeclineDesign(design.id)}
                          disabled={actionLoadingId === design.id}
                          className="px-4 py-2.5 rounded-xl bg-white hover:bg-red-50 border border-red-200 text-red-700 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                        >
                          <Ban size={14} />
                          <span>{isAm ? "ውድቅ አድርግ (ምክንያት ያስፈልጋል)" : "Cannot Manufacture (Decline)"}</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* SECTION 3: Step 3 Payment Screenshot Verification (Visible once customer accepts or submits payment) */}
                  {(design.status === "accepted" || isPaymentSubmitted || isPaymentRejected) && (
                    <div
                      className={`p-5 rounded-2xl border space-y-4 ${
                        isPaymentSubmitted && !isPaymentVerified
                          ? "bg-blue-50/70 border-blue-300"
                          : isPaymentRejected
                          ? "bg-red-50/60 border-red-300"
                          : isPaymentVerified
                          ? "bg-emerald-50/50 border-emerald-200"
                          : "bg-stone-50 border-stone-200"
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <Building2 size={16} className="text-[#8C4B31]" />
                            <h3 className="text-xs font-bold uppercase tracking-wider text-stone-900">
                              Customer Payment Screenshot &amp; Approval
                            </h3>
                            <span
                              className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${
                                isPaymentVerified
                                  ? "bg-emerald-700 text-white"
                                  : isPaymentSubmitted
                                  ? "bg-blue-600 text-white"
                                  : isPaymentRejected
                                  ? "bg-red-600 text-white"
                                  : "bg-stone-200 text-stone-700"
                              }`}
                            >
                              {isPaymentVerified
                                ? "Approved — Production Started"
                                : isPaymentSubmitted
                                ? "Screenshot Uploaded — Review Required"
                                : isPaymentRejected
                                ? "Rejected — Waiting Customer Re-upload"
                                : "Waiting for Customer Payment Screenshot"}
                            </span>
                          </div>

                          <p className="text-xs text-stone-600 flex flex-wrap items-center gap-2">
                            <span>
                              <strong>{isAm ? "የሚጠበቅ ክፍያ:" : "Expected Amount:"}</strong>{" "}
                              <span className="font-mono font-bold text-[#1E3B2E] bg-white px-2 py-0.5 rounded border border-emerald-200">
                                {specsObj.deposit_amount
                                  ? `${Number(specsObj.deposit_amount).toLocaleString()} ETB ${isAm ? "ቅድመ ክፍያ" : "Deposit"} (Total ${Number(design.quoted_price || 0).toLocaleString()} ETB)`
                                  : `${Number(design.quoted_price || 0).toLocaleString()} ETB`}
                              </span>
                            </span>
                            <span>
                              <strong>{isAm ? "የግብይት መለያ:" : "Ref:"}</strong>{" "}
                              <span className="font-mono bg-white px-2 py-0.5 rounded border border-stone-200">
                                {specsObj.qr_code_ref || specsObj.payment_ref || "No reference entered"}
                              </span>
                            </span>
                            {specsObj.payment_submitted_at && (
                              <span>
                                • {isAm ? "የተላከበት:" : "Submitted:"} {new Date(specsObj.payment_submitted_at).toLocaleString()}
                              </span>
                            )}
                          </p>
                        </div>

                        {isPaymentSubmitted && !isPaymentVerified && (
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleVerifyPayment(design.id)}
                              disabled={actionLoadingId === design.id}
                              className="px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-sm flex items-center gap-1.5 cursor-pointer"
                            >
                              <CheckCircle2 size={15} />
                              <span>Approve Payment &amp; Start Production</span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                setShowRejectBox((prev) => ({
                                  ...prev,
                                  [design.id]: !prev[design.id],
                                }))
                              }
                              className="px-3.5 py-2.5 rounded-xl bg-white hover:bg-red-50 border border-red-200 text-red-700 text-xs font-bold cursor-pointer"
                            >
                              Reject Screenshot
                            </button>
                          </div>
                        )}
                      </div>

                      {issues.receiptAction && <p role="alert" className="text-sm text-red-800">{issues.receiptAction}</p>}
                      {showRejectBox[design.id] && (
                        <div className="p-3 bg-white rounded-xl border border-red-200 flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                          <div className="min-w-0 flex-1"><label htmlFor={controlId(design.id,'rejectReason')} className="block text-xs font-semibold">Rejection reason</label><input
                            {...inputProps('rejectReason')} type="text"
                            placeholder="e.g. Amount mismatch or unreadable receipt"
                            value={rejectReasons[design.id] ?? ""}
                            onChange={(e) =>
                              setRejectReasons((prev) => ({ ...prev, [design.id]: e.target.value }))
                            }
                            className="form-input text-xs"
                          />{feedback('rejectReason')}</div>
                          <button
                            type="button"
                            onClick={() => handleRejectPayment(design.id)}
                            disabled={actionLoadingId === design.id}
                            className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
                          >
                            Confirm Reject &amp; Notify Customer
                          </button>
                        </div>
                      )}

                      {/* Auto-displayed Payment Screenshot Preview */}
                      {paymentProofUrl ? (
                        <div className="p-3 bg-stone-900 rounded-2xl border border-stone-800 space-y-2">
                          <div className="flex items-center justify-between text-[11px] text-stone-300">
                            <span className="font-bold">Customer Uploaded Payment Screenshot</span>
                            <a
                              href={sanitizeHref(paymentProofUrl, "#")}
                              target="_blank"
                              rel="noreferrer"
                              className="text-emerald-400 hover:underline font-bold"
                            >
                              Open Full Size
                            </a>
                          </div>
                          <div className="max-h-80 overflow-hidden flex items-center justify-center bg-black/60 rounded-xl p-2">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                             {!String(specsObj.payment_proof_url).toLowerCase().endsWith(".pdf") ? <img
                               src={sanitizeHref(paymentProofUrl, "")}
                              alt="Customer Payment Screenshot"
                              className="max-h-72 w-auto object-contain rounded-lg"
                             /> : <a className="text-white underline" target="_blank" rel="noreferrer" href={paymentProofUrl}>Open PDF receipt</a>}
                          </div>
                        </div>
                      ) : specsObj.payment_proof_url && !specsObj.payment_proof_url.startsWith("qr-ref://") ? (
                        <button
                          type="button"
                          onClick={() => loadPaymentProofUrl(design.id, specsObj.payment_proof_url)}
                          className="px-3.5 py-2 rounded-xl bg-white border border-stone-300 text-xs font-bold text-stone-800 inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Eye size={13} />
                          <span>Load Payment Screenshot</span>
                        </button>
                      ) : null}
                    </div>
                  )}

                  {/* SECTION 4: Step 4 & 5 Live Production & Delivery Management */}
                  {design.settlement && <DesignSettlement id={design.id} settlement={design.settlement} receipt={specsObj.balance_receipt} banks={bankAccounts} atDelivery={currentStage==='ready_for_delivery' || currentStage==='delivered'} requestedAt={specsObj.delivery_balance_request?.requested_at} admin refresh={loadDesigns}/>}
                  {isPaymentVerified && (() => {
                    const nextStage = getNextProductionStage(currentStage);
                    const nextStageMeta = PRODUCTION_PIPELINE.find((s) => s.id === nextStage);
                    const defaultCorrectTarget =
                      PRODUCTION_PIPELINE.find((s) => s.id !== currentStage)?.id || "plate_engraving";

                    return (
                      <div className="p-4 sm:p-5 bg-white rounded-2xl border-2 border-[#1E3B2E]/20 shadow-xs space-y-5">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-3">
                          <div className="flex items-center gap-2">
                            <Layers size={16} className="text-[#1E3B2E]" />
                            <h3 className="text-xs font-bold text-stone-900 uppercase tracking-wider">
                              {isAm ? "የምርት ሂደት እና የማድረስ ቁጥጥር" : "Factory Production Timeline & Delivery Control"}
                            </h3>
                          </div>
                          <span className="text-[11px] font-bold text-[#1E3B2E] bg-emerald-50 border border-emerald-200 px-3 py-0.5 rounded-full">
                            {isAm ? "ደረጃ:" : "Stage:"} {currentStage.replace(/_/g, " ")}
                          </span>
                        </div>

                        <ProductionTimeline
                          currentStage={currentStage}
                          stageHistory={Array.isArray(specsObj.stage_history) ? specsObj.stage_history : []}
                          currentLocation={specsObj.current_location}
                          expectedDate={specsObj.expected_date}
                        />

                        {nextStage && (
                          <div className="p-4 rounded-2xl bg-[#FAF7F2] border border-stone-200 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <div className="text-xs font-bold text-[#1E3B2E] uppercase tracking-wider">
                                  {isAm ? "ቀጣይ እርምጃ" : `Next Step: ${nextStageMeta?.en || nextStage}`}
                                </div>
                                {nextStage === "delivered" && !specsObj.delivery_preference && (
                                  <p className="text-xs text-amber-800 font-semibold mt-0.5">
                                    Waiting for customer to choose Pickup or Delivery first.
                                  </p>
                                )}
                                {nextStage === "delivered" && specsObj.delivery_preference && (
                                  <p className="text-xs text-emerald-800 font-semibold mt-0.5">
                                    Customer is ready ({specsObj.delivery_preference.option === "pickup" ? "Factory Pickup" : "Direct Delivery"}). Click below once handed over.
                                  </p>
                                )}
                              </div>
                            </div>
                            {nextStage==='ready_for_delivery' && ledger && <p className="text-xs text-[#284735] bg-white px-3 py-2 rounded-xl border border-stone-200">{ledger.state==='due' ? `Marking ready will notify the customer of the remaining ${etb(ledger.due!)}.` : ledger.state==='paid' ? 'Paid in full. Only a delivery notice will be sent.' : ledger.state==='review' ? 'The final receipt is already under review.' : 'Reconcile the payment record before requesting money.'}</p>}
                            {issues.stageAction && <p role="alert" className="text-xs font-semibold text-red-800">{issues.stageAction}</p>}

                            <div className="flex flex-col sm:flex-row sm:items-end gap-3 text-xs">
                              <div className="flex-1">
                                <label htmlFor={controlId(design.id,'dispatchLocation')} className="block text-[10px] font-bold text-stone-600 uppercase mb-1">
                                  {nextStage === "ready_for_delivery" ? "Pickup / dispatch location *" : isAm ? "ቦታ / ክፍል" : "Current location / station (optional)"}
                                </label>
                                <input
                                  type="text"
                                  placeholder="e.g. Bole Factory Gate / Addis Ababa Plant"
                                  {...inputProps('dispatchLocation')}
                                  value={stageLocations[design.id] ?? ""}
                                  onChange={(e) =>
                                    setStageLocations((prev) => ({ ...prev, [design.id]: e.target.value }))
                                  }
                                  className="w-full p-2.5 rounded-xl border border-stone-300 bg-white text-xs"
                                />{feedback('dispatchLocation')}
                              </div>

                              <button
                                type="button"
                                onClick={() => handleAdvanceStage(design.id, nextStage)}
                                disabled={actionLoadingId === design.id || (nextStage === "delivered" && !specsObj.delivery_preference)}
                                className="px-5 py-2.5 rounded-xl bg-[#1E3B2E] hover:bg-[#8C4B31] text-white text-xs font-bold transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 shrink-0"
                              >
                                <ArrowRight size={14} />
                                <span>
                                  {isAm
                                    ? `ወደ ${nextStageMeta?.am || nextStage} ቀይር`
                                    : `Advance to ${nextStageMeta?.en || nextStage}`}
                                </span>
                              </button>
                            </div>

                            <details className="pt-1">
                              <summary className="text-[11px] font-semibold text-stone-600 hover:text-stone-900 cursor-pointer select-none">
                                More options (expected date, note, or fix stage)
                              </summary>
                              <div className="mt-3 space-y-3 pt-3 border-t border-stone-200/70">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                                  <div>
                                    <label className="block text-[10px] font-bold text-stone-600 uppercase mb-1">
                                      {isAm ? "የሚጠበቅ ቀን (አማራጭ)" : "Expected Date (Optional)"}
                                    </label>
                                    <input
                                      type="date"
                                      value={stageExpectedDates[design.id] ?? ""}
                                      onChange={(e) =>
                                        setStageExpectedDates((prev) => ({ ...prev, [design.id]: e.target.value }))
                                      }
                                      className="w-full p-2.5 rounded-xl border border-stone-300 bg-white text-xs"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-bold text-stone-600 uppercase mb-1">
                                      {isAm ? "ማስታወሻ (አማራጭ)" : "Note (Optional)"}
                                    </label>
                                    <input
                                      type="text"
                                      placeholder="e.g. Ink calibration completed"
                                      value={stageNotes[design.id] ?? ""}
                                      onChange={(e) =>
                                        setStageNotes((prev) => ({ ...prev, [design.id]: e.target.value }))
                                      }
                                      className="w-full p-2.5 rounded-xl border border-stone-300 bg-white text-xs"
                                    />
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setShowCorrectBox((prev) => ({ ...prev, [design.id]: !prev[design.id] }))
                                    }
                                    className="px-3.5 py-2 rounded-xl bg-white hover:bg-amber-50 border border-stone-300 text-stone-700 text-xs font-bold cursor-pointer"
                                  >
                                    {isAm ? "የተሳሳተ ደረጃ አርም" : "Correct Mistaken Stage"}
                                  </button>
                                  <button
                                    type="button"
                                    className="btn-secondary text-xs"
                                    disabled={actionLoadingId===design.id || ![stageLocations[design.id],stageExpectedDates[design.id],stageNotes[design.id]].some(v=>v?.trim())}
                                    onClick={()=>handleAdvanceStage(design.id,currentStage,true)}
                                  >
                                    Update station / ETA only
                                  </button>
                                </div>
                              </div>
                            </details>
                          </div>
                        )}

                        {!nextStage && (
                          <div className="flex justify-end">
                            <button
                              type="button"
                              onClick={() =>
                                setShowCorrectBox((prev) => ({ ...prev, [design.id]: !prev[design.id] }))
                              }
                              className="px-3.5 py-2 rounded-xl bg-white hover:bg-amber-50 border border-stone-300 text-stone-700 text-xs font-bold cursor-pointer"
                            >
                              {isAm ? "የተሳሳተ ደረጃ አርም" : "Correct Mistaken Stage"}
                            </button>
                          </div>
                        )}

                        {showCorrectBox[design.id] && (
                          <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 space-y-3 text-xs">
                            <div className="font-bold text-amber-950">
                              {isAm ? "የተሳሳተ ደረጃን በምክንያት ያርሙ (በታሪክ ይቀመጣል)" : "Correct Mistaken Stage (Reason Required & Kept in History)"}
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <select
                                value={correctTargets[design.id] || defaultCorrectTarget}
                                onChange={(e) =>
                                  setCorrectTargets((prev) => ({ ...prev, [design.id]: e.target.value }))
                                }
                                className="p-2.5 rounded-xl border border-amber-300 bg-white text-xs font-semibold"
                              >
                                {PRODUCTION_PIPELINE.filter((s) => s.id !== currentStage).map((s) => (
                                  <option key={s.id} value={s.id}>
                                    {isAm ? s.am : s.en}
                                  </option>
                                ))}
                              </select>
                              <div className="min-w-0"><label htmlFor={controlId(design.id,'correction')} className="text-xs font-semibold">Correction reason</label><input
                                {...inputProps('correction')} type="text"
                                placeholder={isAm ? "የማረሚያ ምክንያት *" : "Reason for correction *"}
                                value={correctReasons[design.id] ?? ""}
                                onChange={(e) =>
                                  setCorrectReasons((prev) => ({ ...prev, [design.id]: e.target.value }))
                                }
                                className="form-input text-xs"
                              />{feedback('correction')}</div>
                            </div>
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => handleCorrectStage(design.id, defaultCorrectTarget)}
                                disabled={actionLoadingId === design.id}
                                className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-bold cursor-pointer"
                              >
                                {isAm ? "እርማት አስቀምጥ እና ደንበኛውን አሳውቅ" : "Save Correction & Notify Customer"}
                              </button>
                            </div>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-stone-100">
                          {specsObj.delivery_preference ? (
                            <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 text-xs text-emerald-950 flex flex-wrap items-center gap-2">
                              <Truck size={14} className="text-emerald-700 shrink-0" />
                              <span>
                                {isAm ? "የደንበኛ የማድረስ ምርጫ:" : "Customer Delivery Choice:"}{" "}
                                <strong>
                                  {specsObj.delivery_preference.option === "pickup"
                                    ? `Factory pickup · ${specsObj.delivery_preference.address || "Confirm collection point"}`
                                    : `Direct Delivery to ${specsObj.delivery_preference.address}`}
                                </strong>{" "}
                                ({specsObj.delivery_preference.phone || specsObj.contactPhone || "No phone"})
                              </span>
                            </div>
                          ) : currentStage === "ready_for_delivery" ? (
                            <span className="text-xs font-semibold text-amber-800 bg-amber-50 px-3 py-1.5 rounded-xl border border-amber-200">
                              {isAm ? "ደንበኛው የመረከቢያ መንገድ እስኪመርጥ በመጠበቅ ላይ..." : "Waiting for customer to select Pickup vs Direct Delivery..."}
                            </span>
                          ) : <span />}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function AdminDesignsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center p-12 text-xs text-stone-500">
          Loading Design Submissions Desk...
        </div>
      }
    >
      <AdminDesignsContent />
    </Suspense>
  );
}
