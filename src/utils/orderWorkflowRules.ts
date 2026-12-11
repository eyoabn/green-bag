/**
 * Pure workflow state-machine rules and legacy record mapping for orders and custom designs.
 * Kept free of DB/framework imports so both server routes and unit tests can share one source of truth.
 */

export type OrderStatus =
  | "pending_payment"
  | "pending_verification"
  | "approved"
  | "in_production"
  | "ready"
  | "completed"
  | "delivered"
  | "rejected"
  | "cancelled";

export type DesignStatus = "new" | "reviewing" | "quoted" | "accepted" | "declined";

export type ProductionStage =
  | "quote_accepted"
  | "payment_submitted"
  | "payment_verified"
  | "plate_engraving"
  | "printing_and_cutting"
  | "assembly_and_qc"
  | "ready_for_delivery"
  | "delivered";

export interface StageHistoryEntry {
  stage: string;
  from_status: string | null;
  to_status: string;
  changed_by: string;
  changed_at: string;
  updated_at: string; // preserved for backward compatibility with existing UI readers
  note: string;
  location?: string;
  expected_date?: string;
  is_correction?: boolean;
}

export interface WorkflowValidationError {
  ok: false;
  status: 400 | 403 | 409;
  error: string;
  fields?: Record<string,string>;
}

export function quoteFieldErrors(values: Record<string,unknown>, activeAccounts?: readonly string[]) {
  const issues:Record<string,string> = {};
  const price=Number(values.quoted_price), deposit=Number(values.deposit_amount);
  for(const [key,label,amount] of [['quoted_price','total quote',price],['deposit_amount','deposit',deposit]] as const) {
    const raw=values[key];
    if ((typeof raw!=='number' && typeof raw!=='string') || !String(raw).trim() || !Number.isFinite(amount) || amount < .01) issues[key]=`Enter a ${label} of at least 0.01 ETB.`;
    else if (amount>100_000_000) issues[key]='Enter no more than 100,000,000 ETB.';
    else if (Math.abs(amount*100-Math.round(amount*100))>.00001) issues[key]='Use at most two decimal places.';
  }
  if(!issues.quoted_price && !issues.deposit_amount && deposit>price) issues.deposit_amount=`The deposit cannot exceed the total quote of ${price.toLocaleString('en-US')} ETB.`;
  if(typeof values.expected_production_time!=='string' || !values.expected_production_time.trim()) issues.expected_production_time='Enter a lead time, for example 7 working days.';
  if(typeof values.bank_account_id!=='string' || !values.bank_account_id || (activeAccounts && !activeAccounts.includes(values.bank_account_id))) issues.bank_account_id='Choose an active company payment account.';
  if(typeof values.location!=='string' || !values.location.trim()) issues.location='Enter the starting factory or station.';
  const date=values.expected_date;
  if(typeof date!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10)!==date) issues.expected_date='Choose a valid target completion date.';
  return issues;
}

export interface WorkflowValidationSuccess<T = Record<string, unknown>> {
  ok: true;
  data: T;
}

export type WorkflowValidationResult<T = Record<string, unknown>> =
  | WorkflowValidationError
  | WorkflowValidationSuccess<T>;

export const ORDER_VALID_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending_payment: ["pending_verification", "cancelled"],
  pending_verification: ["approved", "rejected", "cancelled"],
  rejected: ["pending_verification", "cancelled"],
  approved: ["in_production", "cancelled"],
  in_production: ["ready", "cancelled"],
  ready: ["completed", "delivered"],
  completed: [],
  delivered: [],
  cancelled: [],
};

export const DESIGN_PRODUCTION_STAGES: ProductionStage[] = [
  "quote_accepted",
  "payment_submitted",
  "payment_verified",
  "plate_engraving",
  "printing_and_cutting",
  "assembly_and_qc",
  "ready_for_delivery",
  "delivered",
];

export const PIPELINE_STAGES: ProductionStage[] = [
  "plate_engraving",
  "printing_and_cutting",
  "assembly_and_qc",
  "ready_for_delivery",
  "delivered",
];

export const ADMIN_ADVANCEABLE_STAGES: ProductionStage[] = [
  "payment_verified",
  ...PIPELINE_STAGES,
];

export function getNextProductionStage(currentStage: string): ProductionStage | null {
  if (
    currentStage === "payment_verified" ||
    currentStage === "quote_accepted" ||
    currentStage === "payment_submitted"
  ) {
    return "plate_engraving";
  }
  const idx = PIPELINE_STAGES.indexOf(currentStage as ProductionStage);
  if (idx >= 0 && idx < PIPELINE_STAGES.length - 1) {
    return PIPELINE_STAGES[idx + 1];
  }
  return null;
}

export const STAGE_TO_ORDER_STATUS: Record<string, OrderStatus> = {
  payment_verified: "approved",
  plate_engraving: "in_production",
  printing_and_cutting: "in_production",
  assembly_and_qc: "in_production",
  ready_for_delivery: "ready",
  delivered: "delivered",
};

export const STAGE_DEFAULT_NOTES: Record<string, string> = {
  payment_verified: "Deposit screenshot verified. Pre-press files sent to flexographic platemaker.",
  plate_engraving: "The factory is preparing tooling and print files for the approved structure.",
  printing_and_cutting:
    "Production started: High-speed flexographic printing and rotary die-cutting underway.",
  assembly_and_qc: "The batch is being assembled and inspected against the approved specification.",
  ready_for_delivery:
    "Production finished! Packaging bundled and ready. Please choose pickup or delivery.",
  delivered: "Consignment successfully delivered and completed.",
};

export function parseSpecsJson(raw: unknown): Record<string, any> {
  if (!raw) return {};
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return typeof raw === "object" && !Array.isArray(raw) ? { ...(raw as Record<string, any>) } : {};
}

export interface LegacyMappedDesignState {
  status: DesignStatus;
  specs: Record<string, any>;
  paymentSubmitted: boolean;
  paymentVerified: boolean;
  paymentRejected: boolean;
  productionStage: string;
  workflowStage: string;
  stageHistory: StageHistoryEntry[];
}

/**
 * Safely maps any existing/legacy design row (and optional linked order status)
 * into normalized workflow flags without mutating stored data.
 */
export function mapLegacyDesignState(
  design: {
    status?: string | null;
    specs_json?: unknown;
    created_at?: string | null;
    submitted_by?: string | null;
  },
  linkedOrderStatus?: string | null
): LegacyMappedDesignState {
  const specs = parseSpecsJson(design.specs_json);
  const rawStatus = String(design.status || "new").toLowerCase();
  const status: DesignStatus = (
    ["new", "reviewing", "quoted", "accepted", "declined"].includes(rawStatus) ? rawStatus : "new"
  ) as DesignStatus;

  const orderStatus = linkedOrderStatus ? String(linkedOrderStatus).toLowerCase() : null;

  const orderImpliesVerified =
    orderStatus === "approved" ||
    orderStatus === "in_production" ||
    orderStatus === "ready" ||
    orderStatus === "completed" ||
    orderStatus === "delivered";

  const paymentVerified = Boolean(specs.payment_verified) || orderImpliesVerified;
  const paymentRejected = !paymentVerified && (Boolean(specs.payment_rejected) || orderStatus === "rejected");
  const paymentSubmitted =
    !paymentRejected && (Boolean(specs.payment_submitted) || orderStatus === "pending_verification" || paymentVerified);

  let productionStage = typeof specs.production_stage === "string" ? specs.production_stage : "";
  if (!productionStage) {
    if (orderStatus === "delivered" || orderStatus === "completed") {
      productionStage = "delivered";
    } else if (orderStatus === "ready") {
      productionStage = "ready_for_delivery";
    } else if (orderStatus === "in_production") {
      productionStage = "printing_and_cutting";
    } else if (orderStatus === "approved") {
      productionStage = "payment_verified";
    } else if (orderStatus === "pending_verification" || paymentSubmitted) {
      productionStage = "payment_submitted";
    } else if (status === "accepted") {
      productionStage = "quote_accepted";
    } else {
      productionStage = status;
    }
  }

  let workflowStage = typeof specs.workflow_stage === "string" ? specs.workflow_stage : "";
  if (!workflowStage) {
    if (productionStage === "delivered") workflowStage = "delivered";
    else if (productionStage === "ready_for_delivery") workflowStage = "finished";
    else if (paymentVerified) workflowStage = "in_production";
    else if (paymentRejected) workflowStage = "payment_rejected";
    else if (paymentSubmitted) workflowStage = "payment_submitted";
    else workflowStage = status;
  }

  const rawHistory = Array.isArray(specs.stage_history) ? specs.stage_history : [];
  const stageHistory: StageHistoryEntry[] = rawHistory.map((item: any) => ({
    stage: String(item?.stage || item?.to_status || ""),
    from_status: item?.from_status ?? null,
    to_status: String(item?.to_status || item?.stage || ""),
    changed_by: String(item?.changed_by || design.submitted_by || "system"),
    changed_at: String(item?.changed_at || item?.updated_at || design.created_at || new Date().toISOString()),
    updated_at: String(item?.updated_at || item?.changed_at || design.created_at || new Date().toISOString()),
    note: String(item?.note || ""),
    ...(item?.location ? { location: String(item.location) } : {}),
    ...(item?.expected_date ? { expected_date: String(item.expected_date) } : {}),
    ...(item?.is_correction ? { is_correction: true } : {}),
  }));

  return {
    status,
    specs,
    paymentSubmitted,
    paymentVerified,
    paymentRejected,
    productionStage,
    workflowStage,
    stageHistory,
  };
}

export function buildStageHistoryEntry(params: {
  stage: string;
  fromStatus: string | null;
  toStatus: string;
  changedBy: string;
  note?: string;
  changedAt?: string;
  location?: string;
  expectedDate?: string;
  isCorrection?: boolean;
}): StageHistoryEntry {
  const ts = params.changedAt || new Date().toISOString();
  return {
    stage: params.stage,
    from_status: params.fromStatus,
    to_status: params.toStatus,
    changed_by: params.changedBy,
    changed_at: ts,
    updated_at: ts,
    note: params.note || "",
    ...(params.location ? { location: params.location } : {}),
    ...(params.expectedDate ? { expected_date: params.expectedDate } : {}),
    ...(params.isCorrection ? { is_correction: true } : {}),
  };
}

/**
 * Validates an order status transition by role, state machine, and business rules.
 */
export function validateOrderTransition(params: {
  fromStatus: string;
  toStatus: string;
  role: string;
  action?: string;
  rejectionReason?: string | null;
  paymentProofPath?: string | null;
}): WorkflowValidationResult<{ toStatus: OrderStatus; rejectionReason: string | null }> {
  const from = params.fromStatus as OrderStatus;
  const to = params.toStatus as OrderStatus;
  const role = params.role;

  if (!["customer", "admin"].includes(role)) {
    return { ok: false, status: 403, error: "Unauthorized role for order updates." };
  }

  if (from === to && params.action !== "upload_proof") {
    return { ok: false, status: 409, error: `Order is already in '${to}' status.` };
  }

  if (role === "customer") {
    if (params.action === "cancel") {
      if (!["pending_payment", "pending_verification"].includes(from)) {
        return { ok: false, status: 400, error: "Orders already processed cannot be cancelled." };
      }
      return { ok: true, data: { toStatus: "cancelled", rejectionReason: null } };
    }

    if (params.action === "upload_proof") {
      if (!["pending_payment", "pending_verification", "rejected"].includes(from)) {
        return {
          ok: false,
          status: 400,
          error: "Receipt cannot be uploaded for an already approved or cancelled order.",
        };
      }
      if (!params.paymentProofPath || !String(params.paymentProofPath).trim()) {
        return { ok: false, status: 400, error: "A valid payment proof path is required." };
      }
      return { ok: true, data: { toStatus: "pending_verification", rejectionReason: null } };
    }

    return {
      ok: false,
      status: 403,
      error: "Forbidden: Customers cannot approve payments or modify manufacturing status.",
    };
  }

  // Admin transitions
  const allowedNext = ORDER_VALID_TRANSITIONS[from] || [];
  if (!allowedNext.includes(to)) {
    return {
      ok: false,
      status: 400,
      error: `Invalid status transition: cannot change order from '${from}' to '${to}'.`,
    };
  }

  if (to === "in_production" && from !== "approved") {
    return {
      ok: false,
      status: 400,
      error: "Production cannot start without an admin-approved payment.",
    };
  }

  if (to === "rejected" || params.action === "reject") {
    const cleanReason = typeof params.rejectionReason === "string" ? params.rejectionReason.trim() : "";
    if (!cleanReason) {
      return { ok: false, status: 400, error: "Rejection reason is required." };
    }
    return { ok: true, data: { toStatus: "rejected", rejectionReason: cleanReason.slice(0, 500) } };
  }

  return { ok: true, data: { toStatus: to, rejectionReason: null } };
}

/**
 * Validates a custom design workflow action by role, current design/order state,
 * payment verification gate, and required reasons.
 */
export function validateDesignTransition(params: {
  design: {
    status?: string | null;
    quoted_price?: number | string | null;
    specs_json?: unknown;
    linked_order_id?: string | null;
  };
  linkedOrderStatus?: string | null;
  action: string;
  role: string;
  payload?: Record<string, any>;
}): WorkflowValidationResult<{ mapped: LegacyMappedDesignState; cleanReason?: string; targetStage?: ProductionStage }> {
  const { action, role, payload = {} } = params;
  const mapped = mapLegacyDesignState(params.design, params.linkedOrderStatus);
  const quotedPrice = Number(params.design.quoted_price);

  if (action !== 'accept_and_quote' && payload.expected_date && (typeof payload.expected_date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(payload.expected_date) || !Number.isFinite(Date.parse(payload.expected_date)) || new Date(payload.expected_date).toISOString().slice(0,10) !== payload.expected_date)) return {ok:false,status:400,error:"Enter a valid expected date (YYYY-MM-DD).",fields:{expected_date:'Choose a valid date.'}};

  if (role === "admin") {
    if (action === "update_tracking") {
      if (!mapped.paymentVerified || mapped.status!=="accepted" || mapped.productionStage==="delivered") return {ok:false,status:409,error:"Only an active production run can receive a station update."};
      if (![payload.location,payload.note,payload.expected_date].some(v=>typeof v==="string"&&v.trim())) return {ok:false,status:400,error:"Enter a station, expected date, or progress note."};
      return {ok:true,data:{mapped}};
    }
    if (action === "verify_balance" || action === "reject_balance") {
      if (!mapped.paymentVerified || mapped.specs.balance_receipt?.status !== "pending") return {ok:false,status:409,error:"No balance receipt is awaiting review."};
      const reason = String(payload.reason || "").trim();
      if (action === "reject_balance" && !reason) return {ok:false,status:400,error:"Enter the reason for rejecting the receipt."};
      return {ok:true,data:{mapped,cleanReason:reason.slice(0,500)}};
    }
    if (action === "accept_and_quote") {
      if (!["new", "reviewing", "quoted"].includes(mapped.status)) {
        return {
          ok: false,
          status: 409,
          error: `Cannot quote design when status is '${mapped.status}'.`,
        };
      }
      const fields=quoteFieldErrors(payload);
      if (Object.keys(fields).length) return {ok:false,status:400,error:Object.values(fields)[0],fields};
      return { ok: true, data: { mapped } };
    }

    if (action === "decline_design") {
      if (!["new", "reviewing", "quoted"].includes(mapped.status)) {
        return {
          ok: false,
          status: 409,
          error: `Cannot decline design when status is '${mapped.status}'.`,
        };
      }
      const reason = String(payload.admin_reply ?? payload.reason ?? "").trim();
      if (!reason) {
        return { ok: false, status: 400, error: "A reason is required to decline a design." };
      }
      return { ok: true, data: { mapped, cleanReason: reason.slice(0, 2000) } };
    }

    if (action === "verify_payment") {
      if (mapped.status !== "accepted") {
        return {
          ok: false,
          status: 400,
          error: "Customer must accept the quote before payment can be verified.",
        };
      }
      if (mapped.paymentVerified) {
        return { ok: false, status: 409, error: "Payment has already been verified." };
      }
      if (!mapped.paymentSubmitted) {
        return { ok: false, status: 400, error: "No payment screenshot has been submitted yet." };
      }
      return { ok: true, data: { mapped } };
    }

    if (action === "reject_payment") {
      if (mapped.status !== "accepted") {
        return { ok: false, status: 400, error: "Design quote has not been accepted yet." };
      }
      if (mapped.paymentVerified) {
        return { ok: false, status: 409, error: "Payment has already been verified and cannot be rejected." };
      }
      if (!mapped.paymentSubmitted) {
        return { ok: false, status: 400, error: "No pending payment screenshot to reject." };
      }
      const reason = String(payload.reason ?? "").trim();
      if (!reason) {
        return { ok: false, status: 400, error: "A rejection reason is required." };
      }
      return { ok: true, data: { mapped, cleanReason: reason.slice(0, 1000) } };
    }

    if (action === "advance_stage") {
      if (mapped.status !== "accepted" || !mapped.paymentVerified) {
        return {
          ok: false,
          status: 400,
          error: "Production cannot start without an admin-approved payment.",
        };
      }
      const targetStage = String(payload.stage || "") as ProductionStage;
      if (!PIPELINE_STAGES.includes(targetStage)) {
        return { ok: false, status: 400, error: `Invalid production stage: ${targetStage}` };
      }
      if (mapped.productionStage === targetStage) {
        return { ok: false, status: 409, error: `Design is already at stage '${targetStage}'.` };
      }
      if (targetStage === "delivered" && !mapped.specs.delivery_preference) return {ok:false,status:409,error:"The customer must choose pickup or delivery before closing the job."};
      if (mapped.productionStage === "delivered") {
        return { ok: false, status: 409, error: "Delivered designs cannot be moved to another stage." };
      }
      const expectedNext = getNextProductionStage(mapped.productionStage);
      if (expectedNext && targetStage !== expectedNext) {
        return {
          ok: false,
          status: 400,
          error: `Stages must advance one step at a time. Next stage is '${expectedNext}'.`,
        };
      }
      return { ok: true, data: { mapped, targetStage } };
    }

    if (action === "correct_stage") {
      if (mapped.status !== "accepted" || !mapped.paymentVerified) {
        return {
          ok: false,
          status: 400,
          error: "Production stages can only be corrected after payment approval.",
        };
      }
      const targetStage = String(payload.stage || "") as ProductionStage;
      if (!PIPELINE_STAGES.includes(targetStage)) {
        return { ok: false, status: 400, error: `Invalid production stage: ${targetStage}` };
      }
      if (mapped.productionStage === targetStage) {
        return { ok: false, status: 409, error: `Design is already at stage '${targetStage}'.` };
      }
      const reason = String(payload.reason ?? "").trim();
      if (!reason) {
        return {
          ok: false,
          status: 400,
          error: "A reason is required to correct a mistaken stage.",
        };
      }
      return { ok: true, data: { mapped, targetStage, cleanReason: reason.slice(0, 1000) } };
    }

    if (action === "mark_finished") {
      if (mapped.status !== "accepted" || !mapped.paymentVerified) {
        return {
          ok: false,
          status: 400,
          error: "Production cannot be finished without an admin-approved payment.",
        };
      }
      if (mapped.productionStage === "ready_for_delivery" || mapped.productionStage === "delivered") {
        return { ok: false, status: 409, error: "Production is already marked finished." };
      }
      const expectedNext = getNextProductionStage(mapped.productionStage);
      if (expectedNext && expectedNext !== "ready_for_delivery") {
        return {
          ok: false,
          status: 400,
          error: `Stages must advance one step at a time. Next stage is '${expectedNext}'.`,
        };
      }
      return { ok: true, data: { mapped, targetStage: "ready_for_delivery" } };
    }

    if (action === "convert" || action === "create_order") {
      if (!Number.isFinite(quotedPrice) || quotedPrice <= 0) {
        return { ok: false, status: 400, error: "Cannot create order without a valid quoted price." };
      }
      if (params.design.linked_order_id) {
        return { ok: false, status: 409, error: "An order has already been created for this design." };
      }
      if (mapped.status !== "accepted") {
        return { ok: false, status: 400, error: `Cannot create order from status '${mapped.status}'.` };
      }
      return { ok: true, data: { mapped } };
    }

    if (action === "admin_note_update") {
      if (payload.quoted_price !== undefined || (payload.status !== undefined && !(payload.status === "reviewing" && ["new","reviewing"].includes(mapped.status)))) return {ok:false,status:400,error:"Use the design review decision to issue a quote or decline a request."};
      if (payload.status !== undefined) {
        const validStatuses = ["new", "reviewing", "quoted", "accepted", "declined"];
        if (!validStatuses.includes(payload.status)) {
          return {
            ok: false,
            status: 400,
            error: `Invalid status. Must be one of: ${validStatuses.join(", ")}`,
          };
        }
        // Prevent skipping payment/acceptance via raw status override
        if (payload.status === "accepted" && mapped.status !== "accepted") {
          return {
            ok: false,
            status: 403,
            error: "Admins cannot force 'accepted' status; customer must accept the quote.",
          };
        }
        if (payload.status === "declined") {
          const reason = String(payload.admin_reply ?? payload.reason ?? "").trim();
          if (!reason) {
            return { ok: false, status: 400, error: "A reason is required to decline a design." };
          }
        }
      }
      return { ok: true, data: { mapped } };
    }

    return { ok: false, status: 400, error: `Unsupported admin design action: ${action}` };
  }

  if (role === "customer") {
    if (action === "submit_balance") {
      if (!mapped.paymentVerified || mapped.specs.balance_receipt?.status === "pending" || mapped.specs.balance_receipt?.status === "verified") return {ok:false,status:409,error:"A balance receipt cannot be submitted in this state."};
      return {ok:true,data:{mapped}};
    }
    if (["submit_payment","accept_and_submit_payment"].includes(action) && mapped.paymentSubmitted && !mapped.paymentRejected) return {ok:false,status:409,error:"A receipt has already been submitted for this order."};
    if (
      [
        "accept_and_quote",
        "decline_design",
        "verify_payment",
        "reject_payment",
        "advance_stage",
        "correct_stage",
        "mark_finished",
        "convert",
        "create_order",
      ].includes(
        action
      )
    ) {
      return { ok: false, status: 403, error: "Forbidden: Only administrators can perform this action." };
    }

    if (action === "resubmit") {
      if (mapped.status !== "declined") {
        return { ok: false, status: 409, error: "Only declined designs can be resubmitted." };
      }
      return { ok: true, data: { mapped } };
    }

    if (action === "accept") {
      if (mapped.status !== "quoted") {
        return {
          ok: false,
          status: mapped.status === "accepted" ? 409 : 400,
          error: `Cannot accept quote when status is "${mapped.status}".`,
        };
      }
      if (!Number.isFinite(quotedPrice) || quotedPrice <= 0) {
        return { ok: false, status: 400, error: "Design does not have a valid quoted price." };
      }
      return { ok: true, data: { mapped } };
    }

    if (action === "decline") {
      if (mapped.status !== "quoted") {
        return {
          ok: false,
          status: mapped.status === "declined" ? 409 : 400,
          error: `Cannot decline quote when status is "${mapped.status}".`,
        };
      }
      return { ok: true, data: { mapped } };
    }

    if (action === "accept_and_submit_payment") {
      if (!["quoted", "accepted"].includes(mapped.status)) {
        return { ok: false, status: 400, error: "A quotation must be issued before submitting payment." };
      }
      if (mapped.paymentVerified) {
        return { ok: false, status: 409, error: "Payment for this design has already been verified." };
      }
      if (
        params.linkedOrderStatus &&
        !["pending_payment", "pending_verification", "rejected"].includes(params.linkedOrderStatus)
      ) {
        return {
          ok: false,
          status: 409,
          error: "Payment proof can no longer be submitted for this order's current status.",
        };
      }
      return { ok: true, data: { mapped } };
    }

    if (action === "submit_payment") {
      if (mapped.status !== "accepted") {
        return { ok: false, status: 400, error: "You must accept a quotation before submitting payment proof." };
      }
      if (mapped.paymentVerified) {
        return { ok: false, status: 409, error: "Payment for this design has already been verified." };
      }
      if (
        params.linkedOrderStatus &&
        !["pending_payment", "pending_verification", "rejected"].includes(params.linkedOrderStatus)
      ) {
        return {
          ok: false,
          status: 409,
          error: "Payment proof can no longer be submitted for this order's current status.",
        };
      }
      return { ok: true, data: { mapped } };
    }

    if (action === "confirm_delivery") {
      if (mapped.status !== "accepted" || !mapped.paymentVerified) {
        return { ok: false, status: 400, error: "Delivery option requires verified payment and finished production." };
      }
      if (mapped.productionStage !== "ready_for_delivery" && mapped.workflowStage !== "finished") {
        return { ok: false, status: 400, error: "Delivery option can only be selected once production is finished." };
      }
      if (mapped.specs.delivery_preference) {
        return { ok: false, status: 409, error: "Delivery preference has already been confirmed." };
      }
      return { ok: true, data: { mapped } };
    }

    return {
      ok: false,
      status: 403,
      error: "Customers can accept, decline quotes, resubmit declined designs, submit payment proofs, or choose delivery options.",
    };
  }

  return { ok: false, status: 403, error: "Unauthorized role for design updates." };
}

/**
 * Validates that a custom design payment submission includes BOTH an uploaded
 * screenshot file path (not a raw qr-ref:// string) and a non-empty transaction reference.
 */
export function validateDesignPaymentPayload(payload: Record<string, any> = {}): WorkflowValidationResult<{
  proofPath: string;
  paymentRef: string;
}> {
  const proofPath = typeof payload.payment_proof_url === "string" ? payload.payment_proof_url.trim() : "";
  if (!proofPath || proofPath.startsWith("qr-ref://")) {
    return {
      ok: false,
      status: 400,
      error: "A payment screenshot file is required.",
    };
  }
  const paymentRef = String(payload.payment_ref ?? payload.qr_code_ref ?? "").trim();
  if (!paymentRef) {
    return {
      ok: false,
      status: 400,
      error: "A bank or Telebirr transaction reference is required.",
    };
  }
  return {
    ok: true,
    data: {
      proofPath,
      paymentRef: paymentRef.slice(0, 120),
    },
  };
}
