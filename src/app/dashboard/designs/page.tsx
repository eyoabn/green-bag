"use client";

import { useState, useEffect, useMemo, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import BagDesignBlueprint from "@/components/BagDesignBlueprint";
import DesignSettlement, { type Settlement } from "@/components/DesignSettlement";
import { FieldFeedback, fieldProps, focusField, type FieldErrors } from "@/components/FieldFeedback";
import { useDesignUpdates } from "@/components/useDesignUpdates";
import { ProductionTimeline } from "@/components/ProductionTimeline";
import { PRODUCT_TYPE_LABELS, type ProductType } from "@/utils/productTypes";
import { isValidUUID } from "@/utils/uuid";
import { uploadFileSafely } from "@/utils/fileUpload";
import { useLanguage } from "@/context/LanguageContext";
import {
  PenTool,
  Sparkles,
  Check,
  X,
  Clock,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  MessageSquare,
  FileText,
  Upload,
  Building2,
  Copy,
  Layers,
  Truck,
  ShieldCheck,
  CheckCircle,
  Eye,
  QrCode,
  MapPin,
  PackageCheck,
  ChevronDown,
  ChevronUp,
} from "lucide-react";

interface BankAccount {
  id: string;
  bank_name: string;
  account_name: string;
  account_number: string;
  instructions?: string;
}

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
}

const MANUFACTURING_STEPS = [
  { id: "dieline_approved", title: "1. Design Approved", desc: "Parts reviewed by engineering desk" },
  { id: "payment_verified", title: "2. Payment Approved", desc: "Screenshot verified by finance desk" },
  { id: "plate_engraving", title: "3. Platemaking", desc: "Laser plates & ink formulation" },
  { id: "printing_and_cutting", title: "4. Production", desc: "Printing, die-cutting & handles" },
  { id: "ready_for_delivery", title: "5. Finished & Delivery", desc: "QC passed; ready for pickup/van" },
];

function parseSpecs(design: DesignItem): Record<string, any> {
  try {
    if (!design.specs_json) return {};
    return typeof design.specs_json === "string"
      ? JSON.parse(design.specs_json)
      : design.specs_json;
  } catch {
    return {};
  }
}

function CustomerDesignsContent() {
  const { lang } = useLanguage();
  const isAm = lang === "am";
  const searchParams = useSearchParams();
  const focusedDesignId = searchParams?.get("id") || null;

  const [designs, setDesigns] = useState<DesignItem[]>([]);
  useDesignUpdates<DesignItem>(setDesigns,focusedDesignId,true);
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  // Payment screenshot + preview + transaction ref per design
  const [paymentFiles, setPaymentFiles] = useState<Record<string, File>>({});
  const [paymentPreviews, setPaymentPreviews] = useState<Record<string, string>>({});
  const [paymentRefs, setPaymentRefs] = useState<Record<string, string>>({});
  const [depositIssues,setDepositIssues]=useState<Record<string,FieldErrors>>({});
  const [selectedBanks, setSelectedBanks] = useState<Record<string, string>>({});
  const [copiedAccount, setCopiedAccount] = useState<string | null>(null);
  const [uploadingId, setUploadingId] = useState<string | null>(null);

  // Expandable blueprint toggle per design
  const [expandedBlueprints, setExpandedBlueprints] = useState<Record<string, boolean>>({});

  // Delivery options selection state per design
  const [deliverySelections, setDeliverySelections] = useState<
    Record<
      string,
      {
        option: "pickup" | "direct_delivery";
        address: string;
        phone: string;
        notes: string;
      }
    >
  >({});
  const [deliverySubmittingId, setDeliverySubmittingId] = useState<string | null>(null);
  const [deliveryIssues,setDeliveryIssues] = useState<Record<string,FieldErrors>>({});

  const showToast = (type: "success" | "error", text: string) => {
    setToastMsg({ type, text });
    setTimeout(() => setToastMsg(null), 5000);
  };

  const loadData = async () => {
    setLoading(designs.length===0);
    setErrorMsg(null);
    try {
      const [designsRes, banksRes] = await Promise.all([
        fetch(`/api/designs?scope=mine&focus=${encodeURIComponent(focusedDesignId || "")}`, { cache: "no-store" }),
        fetch("/api/bank-accounts", { cache: "no-store" }).catch(() => null),
      ]);

      const designsData = await designsRes.json();
      if (!designsRes.ok) throw new Error(designsData.error || "Failed to load custom designs.");
      const loadedDesigns: DesignItem[] = designsData.designs || [];
      setDesigns(loadedDesigns);

      const initialDelivery: Record<string, any> = {};
      const initialBlueprints: Record<string, boolean> = {};
      loadedDesigns.forEach((d) => {
        const specs = parseSpecs(d);
        initialDelivery[d.id] = {
          option: specs.delivery_preference?.option || "direct_delivery",
          address: specs.delivery_preference?.address || specs.deliveryAddress || "",
          phone: specs.delivery_preference?.phone || specs.contactPhone || "",
          notes: specs.delivery_preference?.notes || "",
        };
        if (d.status === "new" || d.status === "reviewing" || d.id === focusedDesignId) {
          initialBlueprints[d.id] = true;
        }
      });
      setDeliverySelections(prev=>({...initialDelivery,...prev}));
      setExpandedBlueprints((prev) => ({ ...initialBlueprints, ...prev }));

      if (banksRes && banksRes.ok) {
        const banksData = await banksRes.json();
        const accs = banksData.accounts || banksData.bankAccounts || [];
        setBankAccounts(accs);
      }
    } catch (err: any) {
      console.error("Load designs error:", err);
      setErrorMsg(err.message || "Failed to load designs");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [focusedDesignId]);

  const orderedDesigns = useMemo(() => {
    if (!focusedDesignId) return designs;
    return [...designs].sort((a, b) => {
      if (a.id === focusedDesignId) return -1;
      if (b.id === focusedDesignId) return 1;
      return 0;
    });
  }, [designs, focusedDesignId]);

  const handlePaymentFileSelect = (designId: string, f: File | null) => {
    if (!f) return;
    setPaymentFiles((prev) => ({ ...prev, [designId]: f }));
    if (f.type.startsWith("image/")) {
      const reader = new FileReader();
      reader.onload = () =>
        setPaymentPreviews((prev) => ({ ...prev, [designId]: reader.result as string }));
      reader.readAsDataURL(f);
    } else {
      setPaymentPreviews((prev) => {
        const next = { ...prev };
        delete next[designId];
        return next;
      });
    }
  };

  const handleRespondToQuote = async (id: string, action: "accept" | "decline") => {
    setActionLoadingId(id);
    try {
      const res = await fetch(`/api/designs/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, expectedUpdatedAt:designs.find(d=>d.id===id)?.updated_at }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Failed to ${action} quote.`);

      await loadData();
      showToast(
        "success",
        action === "accept"
          ? "Quote accepted! Now upload your payment screenshot below so our admin can start production."
          : "Quote declined."
      );
    } catch (err: any) {
      showToast("error", err.message || "Could not respond to quotation.");
    } finally {
      setActionLoadingId(null);
    }
  };

  const handlePaymentSubmit = async (design: DesignItem) => {
    const designId = design.id;
    const file = paymentFiles[designId];
    const refVal = (paymentRefs[designId] || "").trim();

    const bank=bankAccounts.find(b=>b.id===(selectedBanks[designId] || parseSpecs(design).designated_bank_account_id)) || (bankAccounts.length===1 ? bankAccounts[0] : undefined);
    const issues:FieldErrors={};if(!bank)issues.bank='Choose the active account you transferred to.';if(!file)issues.file='Attach your transfer screenshot or PDF.';if(!refVal)issues.ref='Enter the bank or Telebirr transaction reference.';
    setDepositIssues(p=>({...p,[designId]:issues}));
    if(Object.keys(issues).length){focusField(`deposit-${designId}-${Object.keys(issues)[0]}`);return;}

    setUploadingId(designId);
    try {
      const uploadRes = await uploadFileSafely(file!, "payment-proofs");
      const uploadedFilePath = uploadRes.filePath;

      const validBankId = bank!.id;

      // Single-step accept & submit when still in 'quoted' status, or regular submit_payment when 'accepted'
      const action = design.status === "quoted" ? "accept_and_submit_payment" : "submit_payment";

      const patchRes = await fetch(`/api/designs/${designId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          expectedUpdatedAt:design.updated_at,
          payment_proof_url: uploadedFilePath,
          payment_ref: refVal,
          qr_code_ref: refVal,
          bank_account_id: validBankId,
        }),
      });
      const patchData = await patchRes.json();
      if (!patchRes.ok) {
        throw new Error(patchData.error || "Failed to submit payment screenshot.");
      }

      await loadData();
      showToast(
        "success",
        "Payment screenshot sent! Admin has been notified to approve your payment and start production."
      );
    } catch (err: any) {
      setDepositIssues(p=>({...p,[designId]:{action:err.message || "Could not submit the deposit receipt."}}));
    } finally {
      setUploadingId(null);
    }
  };

  const handleConfirmDelivery = async (designId: string) => {
    const sel = deliverySelections[designId];
    const issues:FieldErrors={};
    if (!sel?.option) issues.option="Choose pickup or direct delivery.";
    if (sel?.option==='direct_delivery') {
      if ((sel.address||'').trim().length<5) issues.address="Enter a delivery address of at least five characters.";
      if ((sel.phone||'').trim().length<6) issues.phone="Enter the phone number of the person receiving the order.";
    }
    setDeliveryIssues(p=>({...p,[designId]:issues}));
    if(Object.keys(issues).length){focusField(`delivery-${designId}-${Object.keys(issues)[0]}`);return;}

    setDeliverySubmittingId(designId);
    try {
      const res = await fetch(`/api/designs/${designId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "confirm_delivery",
          delivery_option: sel.option,
          delivery_address: sel.address,
          delivery_phone: sel.phone,
          delivery_notes: sel.notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to confirm delivery option.");

      await loadData();
      showToast("success", "Delivery preference confirmed! Our dispatch team has been notified.");
    } catch (err: any) {
      setDeliveryIssues(p=>({...p,[designId]:{action:err.message || "Could not save the delivery preference. Please retry."}}));
    } finally {
      setDeliverySubmittingId(null);
    }
  };

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedAccount(id);
    setTimeout(() => setCopiedAccount(null), 2500);
  };

  const openSignedFile = async (path: string, bucket = "payment-proofs") => {
    if (path.startsWith("qr-ref://")) {
      showToast("success", `Payment Reference: ${path.replace("qr-ref://", "")}`);
      return;
    }
    try {
      const res = await fetch(`/api/storage/signed-url?bucket=${bucket}&path=${encodeURIComponent(path)}`);
      const data = await res.json();
      if (res.ok && data.signedUrl) {
        window.open(data.signedUrl, "_blank", "noopener,noreferrer");
      } else {
        showToast("error", data.error || "Could not get file link.");
      }
    } catch (err: any) {
      showToast("error", "Error opening file: " + err.message);
    }
  };

  const getStageStepIndex = (stage?: string) => {
    switch (stage) {
      case "payment_verified":
        return 1;
      case "plate_engraving":
        return 2;
      case "printing_and_cutting":
      case "assembly_and_qc":
        return 3;
      case "ready_for_delivery":
      case "delivered":
        return 4;
      default:
        return 0;
    }
  };

  return (
    <div className="min-h-screen w-full min-w-0 bg-[#F9F6F0] pt-6 pb-20 [overflow-wrap:anywhere]">
      <div className="max-w-6xl mx-auto px-2 sm:px-6 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#1E3B2E]/10 text-[#1E3B2E] text-xs font-bold uppercase mb-2">
              <PenTool size={13} />
              <span>Custom Packaging Pipeline</span>
            </div>
            <div className="inline-flex items-center gap-2 text-[#8C4B31] text-[11px] font-bold uppercase tracking-[0.18em] mb-1.5">
              <span className="w-6 h-px bg-[#8C4B31] inline-block" />
              <span>{isAm ? "የደንበኛ ዲዛይን እና ትዕዛዝ መከታተያ" : "Custom Packaging & Tracking"}</span>
            </div>
            <h1 className="font-serif text-3xl sm:text-4xl font-bold text-[#1E3B2E]">
              {isAm ? "የእኔ ብጁ ዲዛይኖች እና ትዕዛዞች" : "My Custom Designs & Orders"}
            </h1>
            <p className="text-xs text-[#746f67] mt-1">
              {isAm
                ? "የዋጋ ግምትን ይቀበሉ፣ የክፍያ ደረሰኝ ይላኩ እና የምርት ሂደቱን ይከታተሉ።"
                : "Review engineering quotes, transfer to company accounts, upload payment proofs, and track production."}
            </p>
          </div>

          <Link
            href="/design-submission"
            className="px-6 py-3 rounded-xl bg-[#8C4B31] hover:bg-[#1E3B2E] text-white text-xs font-bold transition-all shadow-sm inline-flex items-center gap-2 self-start sm:self-auto"
          >
            <PenTool size={14} />
            <span>{isAm ? "አዲስ ዲዛይን ይላኩ" : "Start New Quote"}</span>
          </Link>
        </div>

        {/* Inline Toast Banner */}
        {toastMsg && (
          <div
            className={`p-4 rounded-2xl border text-xs font-semibold flex items-center justify-between gap-3 shadow-sm ${
              toastMsg.type === "success"
                ? "bg-emerald-50 border-emerald-300 text-emerald-950"
                : "bg-red-50 border-red-300 text-red-900"
            }`}
          >
            <span className="flex items-center gap-2">
              {toastMsg.type === "success" ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
              <span>{toastMsg.text}</span>
            </span>
            <button onClick={() => setToastMsg(null)} className="opacity-60 hover:opacity-100 cursor-pointer">
              <X size={14} />
            </button>
          </div>
        )}

        {/* Clear 5-Step Guide */}
        <div className="bg-white p-5 rounded-3xl border border-stone-200 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-serif text-sm font-bold text-stone-900 flex items-center gap-2">
              <PackageCheck size={16} className="text-[#1E3B2E]" />
              <span>How Your Custom Order Works</span>
            </h3>
            <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider">
              5 Simple Steps
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 text-xs">
            {[
              { n: 1, title: "Design Submitted", desc: "Admin inspects every part of your bag & images." },
              { n: 2, title: '"We Can Do It!"', desc: "Admin confirms feasibility with price & accounts." },
              { n: 3, title: "Pay & Screenshot", desc: "Send payment to listed account & upload screenshot." },
              { n: 4, title: "Production Starts", desc: "Admin approves screenshot & manufactures batch." },
              { n: 5, title: "Balance & delivery", desc: "Settle any outstanding balance and choose pickup or delivery." },
            ].map((s) => (
              <div key={s.n} className="p-3 bg-[#FAF7F2] rounded-2xl border border-stone-200">
                <div className="flex items-center gap-1.5 text-[#1E3B2E] font-bold text-[11px] mb-1">
                  <span className="w-4 h-4 rounded-full bg-[#1E3B2E] text-white flex items-center justify-center text-[10px] shrink-0">
                    {s.n}
                  </span>
                  <span className="truncate">{s.title}</span>
                </div>
                <p className="text-[10px] text-stone-500 leading-snug">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>

        {errorMsg && (
          <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-center gap-2">
            <AlertCircle size={16} className="shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {loading ? (
          <div className="text-center text-stone-500 py-16 flex flex-col items-center justify-center">
            <Sparkles size={32} className="animate-spin text-[#1E3B2E] mb-3" />
            <p className="text-sm font-semibold text-stone-700">Loading your custom designs...</p>
          </div>
        ) : errorMsg ? <button className="btn-secondary" onClick={loadData}>Retry designs</button> : orderedDesigns.length === 0 ? (
          <div className="bg-white p-12 rounded-3xl border border-stone-200 text-center space-y-4 shadow-sm">
            <FileText size={44} className="mx-auto text-stone-400" />
            <h3 className="font-serif text-xl font-bold text-stone-900">No Custom Designs Submitted Yet</h3>
            <p className="text-xs text-stone-500 max-w-md mx-auto leading-relaxed">
              Design your custom eco-kraft bag step-by-step, upload your logo and reference picture, and get a formal quotation from our factory team.
            </p>
            <Link
              href="/design-submission"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#1E3B2E] hover:bg-[#8C4B31] text-white text-xs font-bold transition-colors"
            >
              <span>Open Custom Design Studio</span>
              <ArrowRight size={14} />
            </Link>
          </div>
        ) : (
          <div className="space-y-8">
            {orderedDesigns.map((design) => {
              const specsObj = parseSpecs(design);
              const isAccepted = design.status === "accepted";
              const isPaymentSubmitted = Boolean(specsObj.payment_submitted);
              const isPaymentVerified = Boolean(specsObj.payment_verified);
              const isPaymentRejected = Boolean(specsObj.payment_rejected);
              const isDelivered = specsObj.production_stage === "delivered" || specsObj.workflow_stage === "delivered";
              const isFinished =
                isDelivered ||
                specsObj.workflow_stage === "finished" ||
                specsObj.production_stage === "ready_for_delivery" ||
                specsObj.workflow_stage === "delivery_confirmed";
              const currentStage = specsObj.production_stage || (isAccepted ? "quote_accepted" : "new");
              const activeStepIdx = getStageStepIndex(currentStage);
              const deliveryPref = specsObj.delivery_preference;
              const deliveryField=(field:string)=>fieldProps(`delivery-${design.id}-${field}`,deliveryIssues[design.id]?.[field]);
              const deliveryHint=(field:string)=><FieldFeedback id={`delivery-${design.id}-${field}`} message={deliveryIssues[design.id]?.[field]}/>;
              const depositField=(field:string)=>({...fieldProps(`deposit-${design.id}-${field}`,depositIssues[design.id]?.[field]),onInput:()=>setDepositIssues(p=>({...p,[design.id]:{...p[design.id],[field]:undefined,action:undefined}}))});
              const depositHint=(field:string)=><FieldFeedback id={`deposit-${design.id}-${field}`} message={depositIssues[design.id]?.[field]}/>;
              const blueprintOpen = expandedBlueprints[design.id] ?? false;

              // Combine snapshot banks from quote with live company bank accounts
               const accountsToShow: BankAccount[] = bankAccounts;

              const sortedAccounts = [...accountsToShow].sort((a, b) => {
                if (specsObj.designated_bank_account_id === a.id) return -1;
                if (specsObj.designated_bank_account_id === b.id) return 1;
                return 0;
              });

              const showQuoteDecisionBox = design.status === "quoted";
              const showPaymentUploadBox =
                 (isAccepted || showQuoteDecisionBox) && (!isPaymentSubmitted || isPaymentRejected) && !isPaymentVerified;

              const previewImg = paymentPreviews[design.id];
              const selectedFile = paymentFiles[design.id];
              const enteredRef = paymentRefs[design.id] || "";

              return (
                <div
                  key={design.id}
                  id={`design-${design.id}`}
                  className={`bg-white p-4 sm:p-8 rounded-2xl sm:rounded-3xl border shadow-md space-y-6 overflow-hidden min-w-0 max-w-full ${
                    focusedDesignId === design.id ? "border-[#8C4B31] ring-2 ring-[#8C4B31]/20" : "border-stone-200"
                  }`}
                >
                  {/* Header */}
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-stone-100">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 mb-1">
                        <span className="font-mono text-xs font-bold text-stone-500">
                          Ref #{design.id.substring(0, 8)}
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
                        <span
                          className={`px-3 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                            design.status === "quoted"
                              ? "bg-purple-100 text-purple-900 font-extrabold"
                              : isPaymentVerified && isDelivered
                              ? "bg-[#1E3B2E] text-white"
                              : isPaymentVerified
                              ? "bg-emerald-100 text-emerald-900 font-bold"
                              : isPaymentRejected
                              ? "bg-red-100 text-red-900 font-bold"
                              : isPaymentSubmitted
                              ? "bg-blue-100 text-blue-900 font-bold"
                              : design.status === "declined"
                              ? "bg-red-100 text-red-800"
                              : "bg-amber-100 text-amber-800 font-bold"
                          }`}
                        >
                          {isDelivered
                            ? "Delivered"
                            : isFinished
                            ? "Production Finished"
                            : isPaymentVerified
                            ? "In Production"
                            : isPaymentRejected
                            ? "Payment Re-upload Needed"
                            : isPaymentSubmitted
                            ? isAm ? "ደረሰኝ በመረጋገጥ ላይ" : "Verifying Screenshot"
                            : design.status === "new" || design.status === "reviewing"
                            ? isAm ? "በግምገማ ላይ" : "Under review"
                            : design.status === "declined"
                            ? isAm ? "ውድቅ ተደርጓል" : "Declined"
                            : design.status}
                        </span>
                      </div>

                      <h2 className="font-serif text-2xl font-bold text-stone-900">
                        {design.title || specsObj.companyBrand || "Custom Paper Bag Design"}
                      </h2>
                      <span className="text-[11px] text-stone-400">
                        Submitted on {new Date(design.created_at).toLocaleDateString()}
                      </span>
                    </div>

                    <div className="text-left md:text-right">
                      {design.quoted_price ? (
                        <div>
                          <span className="text-[10px] text-stone-500 uppercase font-bold block">
                            Quoted Production Total
                          </span>
                          <span className="font-serif text-3xl font-bold text-[#8C4B31]">
                            {Number(design.quoted_price).toLocaleString()} ETB
                          </span>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-xs font-semibold">
                          <Clock size={13} className="text-amber-600" />
                          <span>{isAm ? "በግምገማ ላይ" : "Under review"}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Admin Feedback / Notification Message */}
                  {design.admin_reply && (
                    <div
                      className={`p-4 rounded-2xl border text-xs space-y-1 ${
                        design.status === "declined"
                          ? "bg-red-50/70 border-red-200 text-red-900"
                          : "bg-emerald-50/80 border-emerald-200 text-emerald-950"
                      }`}
                    >
                      <div className="flex items-center gap-1.5 font-bold">
                        <MessageSquare size={14} />
                        <span>{isAm ? "ከፋብሪካው የተላከ መልእክት:" : "Message from Admin / Factory Desk:"}</span>
                      </div>
                      <p className="leading-relaxed font-medium">&ldquo;{design.admin_reply}&rdquo;</p>
                      {design.status === "declined" && (
                        <div className="pt-2">
                          <Link
                            href={`/design-submission?resubmit=${design.id}`}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#8C4B31] hover:bg-[#1E3B2E] text-white text-xs font-bold transition-colors"
                          >
                            <PenTool size={13} />
                            <span>{isAm ? "ዲዛይኑን አስተካክለው እንደገና ይላኩ" : "Edit & Resubmit Without Retyping"}</span>
                            <ArrowRight size={13} />
                          </Link>
                        </div>
                      )}
                    </div>
                  )}

                  {design.status === "declined" && !design.admin_reply && (
                    <div className="p-4 rounded-2xl border bg-red-50/70 border-red-200 text-red-900 text-xs flex flex-wrap items-center justify-between gap-3">
                      <span>{isAm ? "ይህ ዲዛይን ውድቅ ተደርጓል። አስተካክለው እንደገና መላክ ይችላሉ።" : "This design was declined. You can edit your specs and resubmit."}</span>
                      <Link
                        href={`/design-submission?resubmit=${design.id}`}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#8C4B31] hover:bg-[#1E3B2E] text-white text-xs font-bold transition-colors"
                      >
                        <PenTool size={13} />
                        <span>{isAm ? "ዲዛይኑን አስተካክለው እንደገና ይላኩ" : "Edit & Resubmit Without Retyping"}</span>
                        <ArrowRight size={13} />
                      </Link>
                    </div>
                  )}

                  {/* Re-upload Notice if Payment Screenshot was Rejected */}
                  {isPaymentRejected && (
                    <div className="p-4 rounded-2xl bg-red-50 border-2 border-red-300 text-xs text-red-950 space-y-1">
                      <div className="flex items-center gap-1.5 font-bold text-red-800">
                        <AlertCircle size={16} />
                        <span>Payment Screenshot Needs Re-upload</span>
                      </div>
                      <p className="leading-relaxed">
                        {specsObj.payment_rejection_reason ||
                          "Admin requested a clearer transfer screenshot. Please upload your payment receipt below."}
                      </p>
                    </div>
                  )}

                  {/* STEP 2: QUOTE DECISION (One Clear Main Action: Accept Quote or Decline) */}
                  {showQuoteDecisionBox && (
                    <div className="p-4 sm:p-6 bg-[#FAF7F2] rounded-2xl border border-[#d9d2c7] space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="space-y-1.5">
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#1E3B2E] text-white text-[10px] font-bold uppercase tracking-wider">
                            <CheckCircle2 size={12} className="text-[#e0b382]" />
                            <span>{isAm ? "ዋጋ ቀርቧል" : "Quote Ready for Your Decision"}</span>
                          </span>
                          <h3 className="font-serif text-lg sm:text-xl font-bold text-[#1E3B2E]">
                            {isAm
                              ? `ጠቅላላ ዋጋ: ${Number(design.quoted_price || 0).toLocaleString()} ETB`
                              : `Quoted Total: ${Number(design.quoted_price || 0).toLocaleString()} ETB`}
                          </h3>
                          {(specsObj.deposit_amount || specsObj.expected_production_time) && (
                            <div className="flex flex-wrap gap-2">
                              {specsObj.deposit_amount && (
                                <span className="px-2.5 py-1 rounded-lg bg-white border border-[#d9d2c7] text-[11px] font-bold text-[#1E3B2E]">
                                  {isAm ? "ቅድመ ክፍያ:" : "Required Deposit:"} {Number(specsObj.deposit_amount).toLocaleString()} ETB
                                </span>
                              )}
                              {specsObj.expected_production_time && (
                                <span className="px-2.5 py-1 rounded-lg bg-white border border-[#d9d2c7] text-[11px] font-bold text-stone-800">
                                  {isAm ? "የማምረቻ ጊዜ:" : "Expected Production Time:"} {specsObj.expected_production_time}
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleRespondToQuote(design.id, "accept")}
                            disabled={actionLoadingId === design.id}
                            className="px-5 py-3 rounded-xl bg-[#8C4B31] hover:bg-[#1E3B2E] text-white text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer shadow-sm"
                          >
                            <Check size={14} />
                            <span>{isAm ? "ዋጋውን ተቀበል እና ክፍያ ቀጥል" : "Accept Quote"}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRespondToQuote(design.id, "decline")}
                            disabled={actionLoadingId === design.id}
                            className="px-4 py-3 rounded-xl bg-white hover:bg-red-50 text-stone-700 hover:text-red-700 text-xs font-bold border border-[#d9d2c7] transition-colors cursor-pointer"
                          >
                            {isAm ? "ውድቅ አድርግ" : "Decline"}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* STEP 3: ACCOUNTS + SCREENSHOT UPLOAD (Shown After Accepting Price) */}
                  {showPaymentUploadBox && (
                    <div className="p-4 sm:p-6 bg-[#FAF7F2] rounded-2xl border border-[#d9d2c7] space-y-5 shadow-xs overflow-hidden">
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                        <div className="space-y-1">
                          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#1E3B2E] text-white text-[10px] font-bold uppercase">
                            <CheckCircle2 size={12} className="text-[#e0b382]" />
                            <span>
                              {isAm ? "ደረጃ 3: ክፍያ ይፈጽሙ እና ደረሰኝ ይላኩ" : "Step 3: Send Payment & Upload Screenshot"}
                            </span>
                          </div>
                          <h3 className="font-serif text-lg sm:text-xl font-bold text-[#1E3B2E] pt-1">
                            {isAm
                              ? `የሚከፈል መጠን: ${
                                  specsObj.deposit_amount
                                    ? `${Number(specsObj.deposit_amount).toLocaleString()} ETB (ቅድመ ክፍያ)`
                                    : design.quoted_price
                                    ? `${Number(design.quoted_price).toLocaleString()} ETB`
                                    : ""
                                }`
                              : `Amount Due: ${
                                  specsObj.deposit_amount
                                    ? `${Number(specsObj.deposit_amount).toLocaleString()} ETB Deposit`
                                    : design.quoted_price
                                    ? `${Number(design.quoted_price).toLocaleString()} ETB`
                                    : "Quoted Amount"
                                }`}
                          </h3>
                          {(specsObj.deposit_amount || specsObj.expected_production_time) && (
                            <div className="flex flex-wrap gap-2 pt-1">
                              {specsObj.deposit_amount && (
                                <span className="px-2.5 py-1 rounded-lg bg-white border border-emerald-200 text-[11px] font-bold text-[#1E3B2E]">
                                  {isAm ? "ቅድመ ክፍያ:" : "Required Deposit:"} {Number(specsObj.deposit_amount).toLocaleString()} ETB
                                </span>
                              )}
                              {specsObj.expected_production_time && (
                                <span className="px-2.5 py-1 rounded-lg bg-white border border-stone-200 text-[11px] font-bold text-stone-800">
                                  {isAm ? "የማምረቻ ጊዜ:" : "Expected Production Time:"} {specsObj.expected_production_time}
                                </span>
                              )}
                            </div>
                          )}
                          <p className="text-xs text-[#746f67] max-w-2xl leading-relaxed">
                            {isAm
                              ? "1. ከታች ባሉት የኩባንያ አካውንቶች ክፍያ ይፈጽሙ። 2. የክፍያ ደረሰኝ ፎቶ እና የግብይት መለያ ቁጥር ያያይዙ። 3. አስተዳዳሪው አረጋግጦ ምርቱን እንዲጀምር ይላኩ!"
                              : "1. Transfer the amount due to one of the company accounts below. 2. Attach your transfer screenshot and transaction reference. 3. Submit so Admin can approve and start production!"}
                          </p>
                        </div>
                      </div>

                      {/* Official Company Accounts Grid */}
                      {sortedAccounts.length > 0 && (
                        <div className="space-y-2">
                          <label htmlFor={`deposit-${design.id}-bank`} className="text-xs font-bold">Payment account used</label>
                          <select {...depositField('bank')} className="form-input" value={selectedBanks[design.id] || sortedAccounts.find(b=>b.id===specsObj.designated_bank_account_id)?.id || (sortedAccounts.length===1?sortedAccounts[0].id:'')} onChange={e=>setSelectedBanks(p=>({...p,[design.id]:e.target.value}))}><option value="" disabled>Choose the account you paid</option>{sortedAccounts.map(b=><option key={b.id} value={b.id}>{b.bank_name} · {b.account_number}</option>)}</select>{depositHint('bank')}
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                            {sortedAccounts.map((b) => {
                              const isHighlighted =
                                selectedBanks[design.id] === b.id ||
                                (!selectedBanks[design.id] &&
                                  (specsObj.designated_bank_account_id === b.id ||
                                    specsObj.designated_bank?.account_number === b.account_number));

                              return (
                                <div
                                  key={b.id}
                                  className={`min-w-0 p-4 rounded-2xl border transition-all flex flex-col justify-between space-y-2 ${
                                    isHighlighted
                                      ? "bg-white border-emerald-600 ring-2 ring-emerald-500/20 shadow-xs"
                                      : "bg-white/80 border-stone-200 hover:border-stone-300"
                                  }`}
                                >
                                  <div>
                                    <div className="flex items-center justify-between gap-1">
                                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#1E3B2E] flex items-center gap-1">
                                        {b.bank_name.toLowerCase().includes("telebirr") ? (
                                          <QrCode size={13} className="text-[#8C4B31]" />
                                        ) : (
                                          <Building2 size={13} className="text-[#1E3B2E]" />
                                        )}
                                        <span className="truncate">{b.bank_name}</span>
                                      </span>
                                      {specsObj.designated_bank_account_id === b.id && (
                                        <span className="text-[9px] font-bold uppercase bg-emerald-700 text-white px-2 py-0.5 rounded-full shrink-0">
                                          Recommended
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-xs font-mono font-bold text-stone-900 mt-1.5 select-all break-all">
                                      {b.account_number}
                                    </p>
                                    <p className="text-[10px] text-stone-500 mt-0.5 truncate">
                                      {b.account_name}
                                    </p>
                                  </div>

                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      copyToClipboard(b.account_number, `${design.id}-${b.id}`);
                                    }}
                                    className="text-[11px] font-bold text-stone-700 hover:text-[#8C4B31] flex items-center gap-1 self-start px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 cursor-pointer"
                                  >
                                    {copiedAccount === `${design.id}-${b.id}` ? (
                                      <>
                                        <Check size={12} className="text-emerald-600" />
                                        <span className="text-emerald-700">Copied!</span>
                                      </>
                                    ) : (
                                      <>
                                        <Copy size={12} />
                                        <span>Copy Account</span>
                                      </>
                                    )}
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Payment Screenshot Upload Box */}
                      <div className="p-4 sm:p-5 bg-white rounded-2xl border border-stone-200 space-y-4">
                        {!bankAccounts.length && <p id={`deposit-${design.id}-bank`} tabIndex={-1} className="text-amber-900">No active company account is available. Contact the factory before transferring money.</p>}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div>
                            <label htmlFor={`deposit-${design.id}-file`} className="block text-xs font-bold text-stone-800 uppercase tracking-wider mb-1.5">
                              1. Payment Transfer Screenshot (JPG, PNG, WEBP, PDF) *
                            </label>
                            <label className="relative border-2 border-dashed border-stone-300 focus-within:border-[#1e3b2e] hover:border-[#1E3B2E] bg-[#FAF7F2] rounded-xl p-4 flex flex-col items-center justify-center cursor-pointer transition-colors text-center">
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp,application/pdf"
                                {...depositField('file')} className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                                onChange={(e) =>
                                  handlePaymentFileSelect(design.id, e.target.files?.[0] || null)
                                }
                              />
                              {previewImg ? (
                                <div className="flex items-center gap-3 w-full">
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src={previewImg}
                                    alt="Receipt preview"
                                    className="w-14 h-14 object-cover rounded-lg border border-stone-200 shrink-0"
                                  />
                                  <div className="text-left min-w-0 flex-1">
                                    <span className="block text-xs font-bold text-emerald-800 truncate">
                                      {selectedFile?.name}
                                    </span>
                                    <span className="text-[10px] text-stone-500">
                                      Screenshot ready • Click to change
                                    </span>
                                  </div>
                                </div>
                              ) : selectedFile ? (
                                <span className="text-xs font-bold text-emerald-800 flex items-center gap-1.5">
                                  <CheckCircle size={14} />
                                  <span className="truncate">{selectedFile.name}</span>
                                </span>
                              ) : (
                                <div className="space-y-1">
                                  <Upload size={22} className="mx-auto text-[#1E3B2E]" />
                                  <span className="block text-xs font-bold text-stone-800">
                                    Upload Transfer Screenshot
                                  </span>
                                  <span className="block text-[10px] text-stone-500">
                                    Tap to pick screenshot from phone or computer
                                  </span>
                                </div>
                              )}
                            </label>{depositHint('file')}
                          </div>

                          <div className="flex flex-col justify-between space-y-3">
                            <div>
                              <label htmlFor={`deposit-${design.id}-ref`} className="block text-xs font-bold text-stone-800 uppercase tracking-wider mb-1.5">
                                {isAm
                                  ? "2. የባንክ / ቴሌብር የግብይት መለያ ቁጥር *"
                                  : "2. Bank / Telebirr Transaction Ref *"}
                              </label>
                              <input
                                type="text"
                                required
                                placeholder="e.g. FT25123456 or Telebirr Transaction ID"
                                {...depositField('ref')} maxLength={120}
                                value={enteredRef}
                                onChange={(e) =>
                                  setPaymentRefs((prev) => ({
                                    ...prev,
                                    [design.id]: e.target.value,
                                  }))
                                }
                                className="w-full border border-stone-300 rounded-xl p-3 bg-[#FAF7F2] text-xs font-mono focus:outline-none focus:ring-2 focus:ring-[#8C4B31]/30"
                              />{depositHint('ref')}
                            </div>
                            {depositIssues[design.id]?.action && <p role="alert" className="text-sm text-red-800">{depositIssues[design.id].action}</p>}
                            <button
                              type="button"
                              disabled={uploadingId === design.id}
                              onClick={() => handlePaymentSubmit(design)}
                              className="w-full px-6 py-3 rounded-xl bg-[#1E3B2E] hover:bg-[#8C4B31] text-white text-xs font-bold transition-all shadow-sm flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                            >
                              <Upload size={14} className="shrink-0" />
                              <span>
                                {uploadingId === design.id
                                  ? isAm
                                    ? "በመላክ ላይ..."
                                    : "Uploading Screenshot..."
                                  : design.status === "quoted"
                                  ? isAm
                                    ? "ዋጋውን ተቀበል እና የክፍያ ደረሰኝ ላክ"
                                    : "Accept Quote & Send Payment Screenshot"
                                  : isAm
                                  ? "የክፍያ ደረሰኝ ላክ"
                                  : "Submit Payment Screenshot"}
                              </span>
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* STEP 3B: PAYMENT SUBMITTED, WAITING ADMIN APPROVAL */}
                  {isPaymentSubmitted && !isPaymentVerified && (
                    <div className="p-5 bg-amber-50 rounded-2xl border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
                      <div>
                        <div className="flex items-center gap-2 text-amber-950 font-bold">
                          <Clock size={16} className="text-amber-700" />
                          <span>Payment Screenshot Submitted — Waiting Admin Verification</span>
                        </div>
                        <p className="text-[11px] text-amber-800 mt-1">
                          Our admin team is verifying your transfer receipt
                          {specsObj.qr_code_ref ? ` (Ref: ${specsObj.qr_code_ref})` : ""}. Once approved, factory production starts immediately!
                        </p>
                      </div>

                      {specsObj.payment_proof_url && (
                        <button
                          type="button"
                          onClick={() => openSignedFile(specsObj.payment_proof_url, "payment-proofs")}
                          className="px-4 py-2 rounded-xl bg-white hover:bg-stone-100 border border-amber-300 text-stone-800 font-bold transition-colors flex items-center gap-1.5 shrink-0 cursor-pointer"
                        >
                          <Eye size={13} className="text-[#8C4B31]" />
                          <span>View Uploaded Screenshot</span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* STEP 4: PAYMENT APPROVED -> LIVE PRODUCTION PROGRESS */}
                  {design.settlement && <DesignSettlement id={design.id} settlement={design.settlement} receipt={specsObj.balance_receipt} banks={bankAccounts} preferredBank={specsObj.designated_bank_account_id} atDelivery={currentStage==='ready_for_delivery' || currentStage==='delivered'} requestedAt={specsObj.delivery_balance_request?.requested_at} refresh={loadData}/>}
                  {isPaymentVerified && (
                    <div className="space-y-4">
                      <div className="p-5 bg-gradient-to-r from-emerald-900 to-[#1E3B2E] rounded-3xl text-white shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="flex items-start gap-3">
                          <div className="w-10 h-10 rounded-2xl bg-white/10 flex items-center justify-center shrink-0">
                            <Sparkles size={22} className="text-amber-300" />
                          </div>
                          <div>
                            <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-700/80 text-amber-300 text-[10px] font-extrabold uppercase tracking-wider mb-1">
                              <ShieldCheck size={11} />
                              <span>Payment Approved</span>
                            </div>
                            <h3 className="font-serif text-lg font-bold">
                              {isDelivered
                                ? "Order Delivered & Completed!"
                                : isFinished
                                ? "Production Finished — Ready for Delivery!"
                                : "In Active Factory Production"}
                            </h3>
                            <p className="text-xs text-emerald-100 max-w-xl leading-relaxed mt-0.5">
                              {isDelivered
                                ? "Your custom packaging consignment has been delivered. Thank you for partnering with Arenguade!"
                                : isFinished
                                ? "Your packaging is finished and inspected. Choose your delivery method below."
                                : "The factory verified your receipt. Follow the latest station and expected date below."}
                            </p>
                          </div>
                        </div>

                        <div className="text-left sm:text-right shrink-0">
                          <span className="text-[10px] text-emerald-200 block uppercase font-bold">
                            Plant Facility
                          </span>
                          <span className="text-xs font-bold text-white flex items-center gap-1 sm:justify-end">
                            <MapPin size={12} className="text-amber-300" />
                            <span>{specsObj.current_location || "Awaiting station assignment"}</span>
                          </span>
                        </div>
                      </div>

                      <div className="p-4 sm:p-5 bg-white rounded-3xl border border-stone-200 shadow-xs space-y-4">
                        <div className="flex items-center justify-between border-b border-stone-100 pb-3">
                          <div className="flex items-center gap-2">
                            <Layers size={18} className="text-[#1E3B2E]" />
                            <h4 className="font-serif text-sm font-bold text-stone-900">
                              {isAm ? "የቀጥታ የምርት ሂደት" : "Live Manufacturing Timeline"}
                            </h4>
                          </div>
                        </div>

                        <ProductionTimeline
                          currentStage={currentStage}
                          stageHistory={Array.isArray(specsObj.stage_history) ? specsObj.stage_history : []}
                          currentLocation={specsObj.current_location}
                          expectedDate={specsObj.expected_date}
                        />
                      </div>
                    </div>
                  )}

                  {/* STEP 5: FINISHED & DELIVERY SELECTION */}
                  {isFinished && (
                    <div className="p-5 sm:p-6 bg-gradient-to-br from-[#FAF7F2] to-amber-50/40 rounded-3xl border-2 border-[#1E3B2E]/30 shadow-sm space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-stone-200/60 pb-3">
                        <div className="flex items-center gap-2">
                          <Truck size={20} className="text-emerald-700" />
                          <div>
                            <h4 className="font-serif text-base font-bold text-stone-900">
                              {isDelivered
                                ? "Order Delivered & Completed"
                                : specsObj.delivery_preference
                                ? "Delivery Confirmed — Ready for Handoff"
                                : "Step 5: Choose How to Receive Your Order"}
                            </h4>
                            <p className="text-[11px] text-stone-600">
                              Your packaging passed quality inspection. Select factory pickup or direct delivery.
                            </p>
                          </div>
                        </div>

                        {deliveryPref ? (
                          <span className="px-3 py-1 rounded-full bg-emerald-100 text-emerald-900 text-xs font-bold flex items-center gap-1 self-start sm:self-auto">
                            <Check size={12} />
                            <span>Delivery preference saved</span>
                          </span>
                        ) : (
                          <span className="px-3 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-bold self-start sm:self-auto">
                            Select Delivery Option
                          </span>
                        )}
                      </div>

                      {deliveryPref ? (
                        <div className="p-4 bg-white rounded-2xl border border-stone-200 space-y-2 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-stone-900 flex items-center gap-1.5">
                              {deliveryPref.option === "pickup" ? (
                                <>
                                  <Building2 size={14} className="text-[#8C4B31]" />
                                  <span>Factory pickup</span>
                                </>
                              ) : (
                                <>
                                  <Truck size={14} className="text-[#1E3B2E]" />
                                  <span>Direct Van Delivery</span>
                                </>
                              )}
                            </span>
                            <span className="text-[10px] text-stone-400">
                              Confirmed {new Date(deliveryPref.confirmed_at).toLocaleDateString()}
                            </span>
                          </div>

                          {deliveryPref.option === "pickup" ? (
                            <p className="text-[11px] text-stone-600">
                              <strong>Collection point:</strong> {specsObj.pickup_location || "Confirm the collection point with the factory"}. Reference #{design.id.substring(0, 8)}.
                            </p>
                          ) : (
                            <p className="text-[11px] text-stone-600">
                              <strong>Delivery Address:</strong> {deliveryPref.address} •{" "}
                              <strong>Phone:</strong> {deliveryPref.phone || "On file"}
                            </p>
                          )}
                        </div>
                      ) : (
                        <div className="space-y-4">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <button
                              type="button"
                              {...deliveryField('option')} aria-pressed={deliverySelections[design.id]?.option==='pickup'}
                              onClick={() =>
                                setDeliverySelections((prev) => ({
                                  ...prev,
                                  [design.id]: { ...(prev[design.id] || {}), option: "pickup" },
                                }))
                              }
                              className={`p-4 rounded-2xl border-2 text-left transition-all cursor-pointer ${
                                deliverySelections[design.id]?.option === "pickup"
                                  ? "bg-white border-[#1E3B2E] shadow-sm"
                                  : "bg-white/60 border-stone-200"
                              }`}
                            >
                              <span className="font-bold text-xs text-stone-900 flex items-center gap-1.5 mb-1">
                                <Building2 size={14} className="text-[#8C4B31]" />
                                <span>Factory pickup</span>
                              </span>
                              <p className="text-[11px] text-stone-500">
                                {specsObj.pickup_location || "Confirm the collection point with the factory."}
                              </p>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                setDeliverySelections((prev) => ({
                                  ...prev,
                                  [design.id]: {
                                    ...(prev[design.id] || {}),
                                    option: "direct_delivery",
                                  },
                                }))
                              }
                              className={`p-4 rounded-2xl border-2 text-left transition-all cursor-pointer ${
                                deliverySelections[design.id]?.option === "direct_delivery"
                                  ? "bg-white border-[#1E3B2E] shadow-sm"
                                  : "bg-white/60 border-stone-200"
                              }`}
                            >
                              <span className="font-bold text-xs text-stone-900 flex items-center gap-1.5 mb-1">
                                <Truck size={14} className="text-[#1E3B2E]" />
                                <span>Direct Van Delivery</span>
                              </span>
                              <p className="text-[11px] text-stone-500">
                                Dispatch directly to your shop, office, or warehouse.
                              </p>
                            </button>
                          </div>

                          {deliveryHint('option')}
                          {deliverySelections[design.id]?.option === "direct_delivery" && (
                            <div className="p-4 bg-white rounded-2xl border border-stone-200 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                              <div>
                                <label htmlFor={`delivery-${design.id}-address`} className="block text-[10px] font-bold text-stone-700 uppercase mb-1">
                                  Delivery Address *
                                </label>
                                <input
                                  type="text"
                                  placeholder="e.g. Bole Medhanialem, Addis Ababa"
                                  {...deliveryField('address')} maxLength={500} onInput={()=>setDeliveryIssues(p=>({...p,[design.id]:{...p[design.id],address:undefined}}))}
                                  value={deliverySelections[design.id]?.address || ""}
                                  onChange={(e) =>
                                    setDeliverySelections((prev) => ({
                                      ...prev,
                                      [design.id]: { ...prev[design.id], address: e.target.value },
                                    }))
                                  }
                                  className="w-full border border-stone-300 rounded-xl p-2.5 bg-[#FAF7F2] text-xs"
                                />{deliveryHint('address')}
                              </div>

                              <div>
                                <label htmlFor={`delivery-${design.id}-phone`} className="block text-[10px] font-bold text-stone-700 uppercase mb-1">
                                  Receiving Phone *
                                </label>
                                <input
                                  type="tel"
                                  placeholder="e.g. 0911234567"
                                  {...deliveryField('phone')} maxLength={30} onInput={()=>setDeliveryIssues(p=>({...p,[design.id]:{...p[design.id],phone:undefined}}))}
                                  value={deliverySelections[design.id]?.phone || ""}
                                  onChange={(e) =>
                                    setDeliverySelections((prev) => ({
                                      ...prev,
                                      [design.id]: { ...prev[design.id], phone: e.target.value },
                                    }))
                                  }
                                  className="w-full border border-stone-300 rounded-xl p-2.5 bg-[#FAF7F2] text-xs"
                                />{deliveryHint('phone')}
                              </div>

                              <div className="sm:col-span-2">
                                <label className="block text-[10px] font-bold text-stone-700 uppercase mb-1">
                                  Delivery Notes (Optional)
                                </label>
                                <input
                                  type="text"
                                  placeholder="e.g. Call 30 mins before arrival"
                                  value={deliverySelections[design.id]?.notes || ""}
                                  onChange={(e) =>
                                    setDeliverySelections((prev) => ({
                                      ...prev,
                                      [design.id]: { ...prev[design.id], notes: e.target.value },
                                    }))
                                  }
                                  className="w-full border border-stone-300 rounded-xl p-2 bg-[#FAF7F2] text-xs"
                                />
                              </div>
                            </div>
                          )}

                          {deliveryIssues[design.id]?.action && <p role="alert" className="text-xs text-red-800">{deliveryIssues[design.id].action}</p>}
                          <div className="flex justify-end">
                            <button
                              type="button"
                              disabled={deliverySubmittingId === design.id}
                              onClick={() => handleConfirmDelivery(design.id)}
                              className="px-6 py-2.5 rounded-full bg-[#1E3B2E] hover:bg-[#8C4B31] text-white text-xs font-bold transition-all shadow-sm flex items-center gap-2 cursor-pointer disabled:opacity-50"
                            >
                              <CheckCircle2 size={14} />
                              <span>
                                {deliverySubmittingId === design.id
                                  ? "Saving..."
                                  : "Confirm Delivery Preference"}
                              </span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Toggleable Complete Bag Blueprint & Parts */}
                  <div className="pt-2 border-t border-stone-100 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedBlueprints((prev) => ({
                            ...prev,
                            [design.id]: !blueprintOpen,
                          }))
                        }
                        className="px-3.5 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-xs font-bold text-stone-800 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        {blueprintOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                        <span>
                          {blueprintOpen
                            ? "Hide submitted packaging specification"
                            : "View Submitted Bag Visual, Logo & Every Part"}
                        </span>
                      </button>

                      {design.linked_order_id && (
                        <Link
                          href={`/dashboard/orders/${design.linked_order_id}`}
                          className="text-xs text-[#8C4B31] font-bold hover:underline inline-flex items-center gap-1"
                        >
                          <span>View Linked Order #{design.linked_order_id.substring(0, 8)}</span>
                          <ArrowRight size={12} />
                        </Link>
                      )}
                    </div>

                    {blueprintOpen && <BagDesignBlueprint design={design} compact />}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export default function CustomerDesignsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F9F6F0] flex items-center justify-center p-12 text-xs text-stone-500">
          Loading Custom Designs Portal...
        </div>
      }
    >
      <CustomerDesignsContent />
    </Suspense>
  );
}
