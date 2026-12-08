import { pool } from "@/utils/db";
import { isValidUUID, isValidStoragePathForUser } from "@/utils/validation";
import {
  buildStageHistoryEntry,
  mapLegacyDesignState,
  STAGE_DEFAULT_NOTES,
  STAGE_TO_ORDER_STATUS,
  validateDesignPaymentPayload,
  validateDesignTransition,
  validateOrderTransition,
  type OrderStatus,
} from "@/utils/orderWorkflowRules";

export * from "@/utils/orderWorkflowRules";

export class WorkflowError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export interface PendingNotification {
  target: "user" | "admins";
  userId?: string;
  title: string;
  body: string;
  link: string;
}

export interface OrderTransitionResult {
  order: any;
  syncedDesignId: string | null;
  fromStatus: string;
  toStatus: OrderStatus;
  rejectionReason: string | null;
  notifications: PendingNotification[];
}

export interface DesignTransitionResult {
  design: any;
  order: any | null;
  notifications: PendingNotification[];
  auditMetadata: Record<string, any>;
}

async function generateOrderNumber(client: any): Promise<string> {
  try {
    const { rows } = await client.query("SELECT nextval('order_number_seq') as seq");
    return `ARN-${new Date().getFullYear()}-${String(rows[0]?.seq).padStart(4, "0")}`;
  } catch {
    return `ARN-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}`;
  }
}

export async function isProofPathReused(
  client: any,
  proofPath: string,
  options: { excludeOrderId?: string | null; excludeDesignId?: string | null } = {}
): Promise<boolean> {
  const { excludeOrderId = null, excludeDesignId = null } = options;
  const res = await client.query(
    `
    SELECT 1 FROM public.orders
      WHERE payment_proof_path = $1 AND ($2::uuid IS NULL OR id <> $2::uuid)
    UNION ALL
    SELECT 1 FROM public.enrollments
      WHERE payment_proof_path = $1
    UNION ALL
    SELECT 1 FROM public.designs
      WHERE specs_json->>'payment_proof_url' = $1 AND ($3::uuid IS NULL OR id <> $3::uuid)
    LIMIT 1
    `,
    [proofPath, excludeOrderId, excludeDesignId]
  );
  return res.rows.length > 0;
}

export async function isBankReferenceUsed(
  client: any,
  bankAccountId: string | null,
  paymentRef: string,
  options: { excludeOrderId?: string | null; excludeDesignId?: string | null } = {}
): Promise<boolean> {
  if (!bankAccountId || !paymentRef.trim()) return false;
  const { excludeOrderId = null, excludeDesignId = null } = options;
  const normalizedRef = paymentRef.trim().toLowerCase();

  const res = await client.query(
    `
    SELECT 1 FROM public.orders
      WHERE bank_account_id = $1::uuid
        AND payment_reference IS NOT NULL
        AND lower(btrim(payment_reference)) = $2
        AND status::text <> 'cancelled'
        AND ($3::uuid IS NULL OR id <> $3::uuid)
    UNION ALL
    SELECT 1 FROM public.designs
      WHERE specs_json->>'bank_account_id' = $1::text
        AND lower(btrim(COALESCE(NULLIF(specs_json->>'payment_ref', ''), NULLIF(specs_json->>'qr_code_ref', '')))) = $2
        AND ($4::uuid IS NULL OR id <> $4::uuid)
    LIMIT 1
    `,
    [bankAccountId, normalizedRef, excludeOrderId, excludeDesignId]
  );
  return res.rows.length > 0;
}

/**
 * Single transactional executor for all Order status transitions.
 * Uses SELECT ... FOR UPDATE to prevent double-clicks / concurrent tab races,
 * records order_status_history, and keeps any linked design's specs_json in sync.
 */
export async function executeOrderTransition(params: {
  orderId: string;
  actorId: string;
  actorRole: string;
  actorName?: string;
  action?: string;
  status?: string;
  rejectionReason?: string | null;
  paymentProofPath?: string | null;
  note?: string | null;
}): Promise<OrderTransitionResult> {
  const { orderId, actorId, actorRole, actorName, action, status, rejectionReason, paymentProofPath, note } = params;
  const cleanNote = typeof note === "string" ? note.trim().slice(0, 500) : "";

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const orderRes = await client.query(
      "SELECT * FROM public.orders WHERE id = $1 FOR UPDATE",
      [orderId]
    );
    const order = orderRes.rows[0];
    if (!order) {
      throw new WorkflowError(404, "Order not found.");
    }

    if (actorRole === "customer" && order.buyer_id !== actorId) {
      throw new WorkflowError(403, "Forbidden: You do not own this order.");
    }

    const oldStatus = String(order.status);
    let targetStatus = status || "";
    if (action === "approve") targetStatus = "approved";
    else if (action === "reject") targetStatus = "rejected";
    else if (action === "cancel") targetStatus = "cancelled";
    else if (action === "upload_proof") targetStatus = "pending_verification";

    if (!targetStatus) {
      throw new WorkflowError(400, "Target status or action is required.");
    }

    const validation = validateOrderTransition({
      fromStatus: oldStatus,
      toStatus: targetStatus,
      role: actorRole,
      action,
      rejectionReason,
      paymentProofPath,
    });
    if (!validation.ok) {
      throw new WorkflowError(validation.status, validation.error);
    }

    const resolvedTarget = validation.data.toStatus;
    const cleanRejectionReason = validation.data.rejectionReason;
    let cleanProofPath: string | null = null;

    if (action === "upload_proof") {
      cleanProofPath = String(paymentProofPath).trim();
      if (!isValidStoragePathForUser(cleanProofPath, actorId, actorRole)) {
        throw new WorkflowError(400, "A valid payment proof path is required.");
      }
      if (await isProofPathReused(client, cleanProofPath, { excludeOrderId: orderId })) {
        throw new WorkflowError(400, "Invalid or already-claimed payment proof path.");
      }
    }

    let updatedOrder: any;
    if (resolvedTarget === "cancelled") {
      const updateRes = await client.query(
        `UPDATE public.orders SET status = 'cancelled', updated_at = NOW() WHERE id = $1 RETURNING *`,
        [orderId]
      );
      updatedOrder = updateRes.rows[0];

      await client.query(
        `
        UPDATE public.products p
        SET stock_quantity = p.stock_quantity + oi.agg_qty,
            updated_at = NOW()
        FROM (
          SELECT product_id, SUM(quantity)::int AS agg_qty
          FROM public.order_items
          WHERE order_id = $1 AND product_id IS NOT NULL
          GROUP BY product_id
        ) oi
        WHERE p.id = oi.product_id
        `,
        [orderId]
      );
    } else if (action === "upload_proof") {
      const updateRes = await client.query(
        `
        UPDATE public.orders
        SET payment_proof_path = $2,
            status = 'pending_verification',
            rejection_reason = NULL,
            updated_at = NOW()
        WHERE id = $1
        RETURNING *
        `,
        [orderId, cleanProofPath]
      );
      updatedOrder = updateRes.rows[0];
    } else {
      const setClauses = [`status = $2`, `updated_at = NOW()`];
      const values: any[] = [orderId, resolvedTarget];
      let paramIdx = 3;

      if (action === "approve" || resolvedTarget === "approved") {
        setClauses.push(`verified_by = $${paramIdx++}`);
        values.push(actorId);
        setClauses.push(`verified_at = NOW()`);
        setClauses.push(`rejection_reason = NULL`);
      } else if (resolvedTarget === "rejected") {
        setClauses.push(`rejection_reason = $${paramIdx++}`);
        values.push(cleanRejectionReason);
        setClauses.push(`verified_by = $${paramIdx++}`);
        values.push(actorId);
        setClauses.push(`verified_at = NOW()`);
      }

      const updateRes = await client.query(
        `UPDATE public.orders SET ${setClauses.join(", ")} WHERE id = $1 RETURNING *`,
        values
      );
      updatedOrder = updateRes.rows[0];
    }

    const historyNote =
      cleanNote ||
      (action === "upload_proof"
        ? oldStatus === "rejected"
          ? "Customer re-uploaded payment verification receipt after rejection."
          : "Customer uploaded payment verification receipt."
        : resolvedTarget === "rejected"
        ? `Rejected: ${cleanRejectionReason}`
        : resolvedTarget === "cancelled"
        ? actorRole === "customer"
          ? "Cancelled by customer."
          : "Cancelled by administrator."
        : `Status updated to ${resolvedTarget}`);

    await client.query(
      `
      INSERT INTO public.order_status_history (order_id, from_status, to_status, changed_by, note)
      VALUES ($1, $2, $3, $4, $5)
      `,
      [orderId, oldStatus, resolvedTarget, actorId, historyNote]
    );

    // Sync any linked custom design row so /admin/payments, /admin/orders, and /admin/designs never diverge
    let syncedDesignId: string | null = null;
    const designRes = await client.query(
      "SELECT id, status, specs_json, submitted_by, created_at FROM public.designs WHERE linked_order_id = $1 FOR UPDATE",
      [orderId]
    );
    if (designRes.rows.length > 0) {
      const designRow = designRes.rows[0];
      syncedDesignId = designRow.id;
      const mapped = mapLegacyDesignState(designRow, oldStatus);
      const nextSpecs: Record<string, any> = { ...mapped.specs };
      let nextStage = mapped.productionStage;

      if (action === "upload_proof" && cleanProofPath) {
        nextSpecs.payment_submitted = true;
        nextSpecs.payment_rejected = false;
        nextSpecs.payment_rejection_reason = null;
        nextSpecs.payment_proof_url = cleanProofPath;
        nextSpecs.payment_submitted_at = new Date().toISOString();
        nextSpecs.production_stage = "payment_submitted";
        nextSpecs.workflow_stage = "payment_submitted";
        nextStage = "payment_submitted";
      } else if (resolvedTarget === "approved") {
        nextSpecs.payment_verified = true;
        nextSpecs.payment_rejected = false;
        nextSpecs.payment_rejection_reason = null;
        nextSpecs.payment_verified_at = new Date().toISOString();
        nextSpecs.production_stage = "payment_verified";
        nextSpecs.workflow_stage = "in_production";
        nextStage = "payment_verified";
      } else if (resolvedTarget === "rejected") {
        nextSpecs.payment_verified = false;
        nextSpecs.payment_submitted = false;
        nextSpecs.payment_rejected = true;
        nextSpecs.payment_rejection_reason = cleanRejectionReason;
        nextSpecs.production_stage = "quote_accepted";
        nextSpecs.workflow_stage = "payment_rejected";
        nextStage = "quote_accepted";
      } else if (resolvedTarget === "in_production") {
        nextSpecs.payment_verified = true;
        nextSpecs.payment_rejected = false;
        nextSpecs.production_stage = "printing_and_cutting";
        nextSpecs.workflow_stage = "in_production";
        nextStage = "printing_and_cutting";
      } else if (resolvedTarget === "ready") {
        nextSpecs.production_stage = "ready_for_delivery";
        nextSpecs.workflow_stage = "finished";
        nextSpecs.finished_at = nextSpecs.finished_at || new Date().toISOString();
        nextStage = "ready_for_delivery";
      } else if (resolvedTarget === "completed" || resolvedTarget === "delivered") {
        nextSpecs.production_stage = "delivered";
        nextSpecs.workflow_stage = "delivered";
        nextStage = "delivered";
      }

      nextSpecs.stage_history = [
        ...mapped.stageHistory,
        buildStageHistoryEntry({
          stage: nextStage,
          fromStatus: oldStatus,
          toStatus: resolvedTarget,
          changedBy: actorId,
          note: historyNote,
        }),
      ];

      await client.query(
        "UPDATE public.designs SET specs_json = $1, updated_at = NOW() WHERE id = $2",
        [JSON.stringify(nextSpecs), designRow.id]
      );
    }

    await client.query("COMMIT");

    const notifications: PendingNotification[] = [];
    if (action === "upload_proof") {
      notifications.push({
        target: "admins",
        title: `Payment Receipt Uploaded: ${order.order_number}`,
        body: `${actorName || "Customer"} submitted payment receipt for verification.`,
        link: `/admin/payments?order=${order.id}`,
      });
    } else if (actorRole === "admin") {
      notifications.push({
        target: "user",
        userId: order.buyer_id,
        title: `Order ${order.order_number} Update: ${resolvedTarget.toUpperCase()}`,
        body:
          resolvedTarget === "rejected"
            ? `Your payment proof was rejected. Reason: "${cleanRejectionReason}". Please re-upload your valid receipt.`
            : resolvedTarget === "approved"
            ? `Your payment of ${Number(order.total_price).toLocaleString()} ETB has been verified. Production will begin shortly!`
            : `Order status has progressed to ${resolvedTarget.replace("_", " ")}.`,
        link: `/dashboard/orders/${order.id}`,
      });
    }

    return {
      order: updatedOrder,
      syncedDesignId,
      fromStatus: oldStatus,
      toStatus: resolvedTarget,
      rejectionReason: cleanRejectionReason,
      notifications,
    };
  } catch (err: any) {
    await client.query("ROLLBACK").catch(() => {});
    if (err?.code === "23505") {
      throw new WorkflowError(409, "This transaction reference has already been used for this bank.");
    }
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Single transactional executor for all Custom Design workflow transitions.
 * Locks design (and linked order if present) with SELECT ... FOR UPDATE,
 * validates role & state machine, records stage_history + order_status_history,
 * and ensures production cannot start without an admin-approved payment.
 */
export async function executeDesignTransition(params: {
  designId: string;
  actorId: string;
  actorRole: string;
  actorName?: string;
  actorPhone?: string;
  actorEmail?: string;
  action: string;
  payload?: Record<string, any>;
}): Promise<DesignTransitionResult> {
  const { designId, actorId, actorRole, actorName, actorPhone, actorEmail, action, payload = {} } = params;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const lockRes = await client.query(
      `SELECT * FROM public.designs WHERE id = $1 FOR UPDATE`,
      [designId]
    );
    const existing = lockRes.rows[0];
    if (!existing) {
      throw new WorkflowError(404, "Design request not found.");
    }

    if (actorRole !== "admin" && existing.submitted_by !== actorId) {
      throw new WorkflowError(403, "Access denied.");
    }

    let linkedOrder: any = null;
    if (existing.linked_order_id) {
      const orderRes = await client.query(
        "SELECT * FROM public.orders WHERE id = $1 FOR UPDATE",
        [existing.linked_order_id]
      );
      linkedOrder = orderRes.rows[0] || null;
    }

    const validation = validateDesignTransition({
      design: existing,
      linkedOrderStatus: linkedOrder?.status || null,
      action,
      role: actorRole,
      payload,
    });
    if (!validation.ok) {
      throw new WorkflowError(validation.status, validation.error);
    }

    const { mapped, cleanReason, targetStage } = validation.data;
    const currentSpecs = mapped.specs;
    const nowIso = new Date().toISOString();
    const notifications: PendingNotification[] = [];
    const updates: Record<string, any> = { updated_at: nowIso };
    let createdOrder: any = null;
    let nextSpecs: Record<string, any> = { ...currentSpecs };

    const pushHistory = (
      stage: string,
      fromStatus: string | null,
      toStatus: string,
      note: string,
      extra?: { location?: string; expectedDate?: string; isCorrection?: boolean }
    ) => {
      nextSpecs.stage_history = [
        ...mapped.stageHistory,
        buildStageHistoryEntry({
          stage,
          fromStatus,
          toStatus,
          changedBy: actorId,
          note,
          changedAt: nowIso,
          location: extra?.location,
          expectedDate: extra?.expectedDate,
          isCorrection: extra?.isCorrection,
        }),
      ];
    };

    if (action === "accept_and_quote") {
      const p = Number(payload.quoted_price);
      const deposit = Number(payload.deposit_amount);
      const expectedProductionTime = String(payload.expected_production_time || "").trim().slice(0, 120);
      updates.status = "quoted";
      updates.quoted_price = p;
      const reply =
        payload.admin_reply !== undefined
          ? String(payload.admin_reply).trim().slice(0, 2000)
          : existing.admin_reply || "";
      if (payload.admin_reply !== undefined) {
        updates.admin_reply = reply;
      }

      const { rows: activeBanks } = await client.query(
        "SELECT id, bank_name, account_name, account_number, instructions FROM public.bank_accounts WHERE is_active = true ORDER BY bank_name ASC"
      );
      let designatedBank: any = null;
      if (payload.bank_account_id && isValidUUID(payload.bank_account_id)) {
        designatedBank = activeBanks.find((b: any) => b.id === payload.bank_account_id) || null;
      }
      if (!designatedBank && activeBanks.length > 0) {
        designatedBank = activeBanks[0];
      }

      nextSpecs = {
        ...nextSpecs,
        workflow_stage: "quoted",
        production_stage: "quoted",
        accepted_by_admin: true,
        accepted_by_admin_at: nowIso,
        deposit_amount: deposit,
        expected_production_time: expectedProductionTime,
        designated_bank: designatedBank,
        designated_bank_account_id: designatedBank?.id || null,
        available_banks: activeBanks,
      };
      pushHistory(
        "quoted",
        mapped.status,
        "quoted",
        `Admin accepted design and quoted ${p.toLocaleString()} ETB (Deposit: ${deposit.toLocaleString()} ETB, Lead time: ${expectedProductionTime}).${reply ? ` Note: ${reply}` : ""}`
      );
      updates.specs_json = JSON.stringify(nextSpecs);

      const accountSummary =
        activeBanks.length > 0
          ? activeBanks.map((b: any) => `${b.bank_name}: ${b.account_number} (${b.account_name})`).join(" | ")
          : designatedBank
          ? `${designatedBank.bank_name}: ${designatedBank.account_number}`
          : "official company accounts shown on your portal";

      notifications.push({
        target: "user",
        userId: existing.submitted_by,
        title: "Design Approved! Review Quote & Deposit Terms",
        body: `We can manufacture "${existing.title}"! Total: ${p.toLocaleString()} ETB • Deposit: ${deposit.toLocaleString()} ETB • Production Time: ${expectedProductionTime}. Accounts: ${accountSummary}.`,
        link: `/dashboard/designs?id=${designId}`,
      });
    } else if (action === "decline_design") {
      updates.status = "declined";
      updates.admin_reply = cleanReason;
      nextSpecs = {
        ...nextSpecs,
        workflow_stage: "declined",
        production_stage: "declined",
        declined_by_admin: true,
        declined_at: nowIso,
      };
      pushHistory("declined", mapped.status, "declined", `Admin declined design: ${cleanReason}`);
      updates.specs_json = JSON.stringify(nextSpecs);

      notifications.push({
        target: "user",
        userId: existing.submitted_by,
        title: "Custom Design Review Update",
        body: `Your custom design request "${existing.title}" could not be accepted. Reason: ${cleanReason}`,
        link: `/dashboard/designs?id=${designId}`,
      });
    } else if (action === "resubmit") {
      if (payload.title !== undefined && String(payload.title).trim()) {
        updates.title = String(payload.title).trim().slice(0, 200);
      }
      if (payload.description !== undefined) {
        updates.description = String(payload.description).slice(0, 4000);
      }
      if (payload.quantity !== undefined) {
        updates.quantity = String(payload.quantity).slice(0, 100);
      }
      if (payload.dimensions !== undefined) {
        updates.dimensions = String(payload.dimensions).slice(0, 200);
      }
      if (payload.gsm !== undefined) {
        const parsedGsm = Number(payload.gsm);
        if (!Number.isFinite(parsedGsm) || parsedGsm < 30 || parsedGsm > 1500) {
          throw new WorkflowError(400, "Invalid GSM paper weight value.");
        }
        updates.gsm = parsedGsm;
      }
      if (payload.handleType !== undefined) {
        updates.handle_type = String(payload.handleType).slice(0, 100);
      }
      if (payload.printFinish !== undefined) {
        updates.print_finish = String(payload.printFinish).slice(0, 100);
      }
      if (payload.urgency !== undefined) {
        updates.urgency = String(payload.urgency).slice(0, 100);
      }
      if (payload.filePath !== undefined) {
        const fp = String(payload.filePath).trim() || "spec-draft-pending-artwork";
        if (!isValidStoragePathForUser(fp, actorId, actorRole, { allowDraftSentinel: true })) {
          throw new WorkflowError(400, "Invalid design file path.");
        }
        updates.file_path = fp;
      }

      updates.status = "new";
      updates.quoted_price = null;
      updates.admin_reply = "";
      if (payload.specsJson && typeof payload.specsJson === "object" && !Array.isArray(payload.specsJson)) {
        const protectedKeys = new Set([
          "payment_verified",
          "payment_verified_at",
          "payment_rejected",
          "payment_rejection_reason",
          "accepted_by_admin",
          "accepted_by_admin_at",
          "deposit_amount",
          "expected_production_time",
          "designated_bank",
          "designated_bank_account_id",
          "available_banks",
          "production_stage",
          "workflow_stage",
          "stage_history",
          "finished_at",
          "payment_submitted",
          "payment_submitted_at",
        ]);
        for (const [k, v] of Object.entries(payload.specsJson)) {
          if (!protectedKeys.has(k)) {
            nextSpecs[k] = v;
          }
        }
      }
      nextSpecs = {
        ...nextSpecs,
        workflow_stage: "new",
        production_stage: "new",
        declined_by_admin: false,
        resubmitted_at: nowIso,
      };
      const note = payload.note ? String(payload.note).trim().slice(0, 500) : "Customer updated and resubmitted declined design.";
      pushHistory("new", "declined", "new", note);
      updates.specs_json = JSON.stringify(nextSpecs);

      notifications.push({
        target: "admins",
        title: "Declined Design Resubmitted",
        body: `Customer ${actorName || actorEmail || "Client"} updated and resubmitted "${updates.title || existing.title}" for review.`,
        link: `/admin/designs?id=${designId}`,
      });
    } else if (action === "accept") {
      updates.status = "accepted";
      nextSpecs = {
        ...nextSpecs,
        quote_accepted_at: nowIso,
        production_stage: "quote_accepted",
        workflow_stage: "quote_accepted",
      };
      pushHistory("quote_accepted", mapped.status, "accepted", "Customer accepted quoted price.");
      updates.specs_json = JSON.stringify(nextSpecs);

      if (!existing.linked_order_id) {
        const { rows: bankRows } = await client.query(
          "SELECT id FROM public.bank_accounts WHERE is_active = true LIMIT 1"
        );
        const bankId = bankRows[0]?.id || null;
        const orderNumber = await generateOrderNumber(client);
        const { rows: orderRows } = await client.query(
          `INSERT INTO public.orders (order_number, buyer_id, total_price, bank_account_id, delivery_address, phone, notes, status)
           VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending_payment')
           RETURNING *`,
          [
            orderNumber,
            actorId,
            Number(existing.quoted_price),
            bankId,
            currentSpecs.deliveryAddress || "Addis Ababa Plant Dispatch",
            currentSpecs.contactPhone || actorPhone || "0911000000",
            `Custom Design Commission: ${existing.title || "Custom Bag"} (Ref: #${existing.id.substring(0, 8)})`,
          ]
        );
        createdOrder = orderRows[0];
        updates.linked_order_id = createdOrder.id;

        await client.query(
          `INSERT INTO public.order_items (order_id, custom_design_id, product_id, quantity, unit_price_snapshot)
           VALUES ($1, $2, null, 1, $3)`,
          [createdOrder.id, existing.id, Number(existing.quoted_price)]
        );
        await client.query(
          `INSERT INTO public.order_status_history (order_id, from_status, to_status, changed_by, note)
           VALUES ($1, null, 'pending_payment', $2, 'Order auto-created upon client quote acceptance.')`,
          [createdOrder.id, actorId]
        );
      }

      notifications.push({
        target: "admins",
        title: "Custom Design Quote Accepted!",
        body: `Customer ${actorName || actorEmail} accepted the quotation of ${existing.quoted_price} ETB for design "${existing.title}".`,
        link: `/admin/designs?id=${designId}`,
      });
    } else if (action === "decline") {
      updates.status = "declined";
      nextSpecs = {
        ...nextSpecs,
        workflow_stage: "declined",
        production_stage: "declined",
      };
      pushHistory("declined", mapped.status, "declined", "Customer declined quoted price.");
      updates.specs_json = JSON.stringify(nextSpecs);

      notifications.push({
        target: "admins",
        title: "Custom Design Quote Declined",
        body: `Customer ${actorName || actorEmail} declined the quote for design "${existing.title}".`,
        link: `/admin/designs?id=${designId}`,
      });
    } else if (action === "accept_and_submit_payment" || action === "submit_payment") {
      const paymentCheck = validateDesignPaymentPayload(payload);
      if (!paymentCheck.ok) {
        throw new WorkflowError(paymentCheck.status, paymentCheck.error);
      }
      const { proofPath, paymentRef: refStr } = paymentCheck.data;

      if (!isValidStoragePathForUser(proofPath, actorId, actorRole, { allowQrRef: false })) {
        throw new WorkflowError(400, "Invalid payment screenshot path.");
      }
      if (await isProofPathReused(client, proofPath, { excludeDesignId: designId, excludeOrderId: existing.linked_order_id })) {
        throw new WorkflowError(400, "Invalid or already-claimed payment proof path.");
      }

      let bankAccountId: string | null = null;
      if (payload.bank_account_id) {
        if (!isValidUUID(payload.bank_account_id)) {
          throw new WorkflowError(400, "Invalid bank_account_id format.");
        }
        bankAccountId = payload.bank_account_id;
      } else if (currentSpecs.bank_account_id && isValidUUID(currentSpecs.bank_account_id)) {
        bankAccountId = currentSpecs.bank_account_id;
      } else if (currentSpecs.designated_bank_account_id && isValidUUID(currentSpecs.designated_bank_account_id)) {
        bankAccountId = currentSpecs.designated_bank_account_id;
      }

      let effectiveBankId = bankAccountId || linkedOrder?.bank_account_id || null;
      if (!effectiveBankId) {
        const { rows: bankRows } = await client.query(
          "SELECT id FROM public.bank_accounts WHERE is_active = true ORDER BY bank_name ASC LIMIT 1"
        );
        effectiveBankId = bankRows[0]?.id || null;
      }

      if (
        await isBankReferenceUsed(client, effectiveBankId, refStr, {
          excludeDesignId: designId,
          excludeOrderId: existing.linked_order_id,
        })
      ) {
        throw new WorkflowError(409, "This transaction reference has already been used for this bank.");
      }

      if (!linkedOrder && existing.quoted_price && Number(existing.quoted_price) > 0) {
        const orderNumber = await generateOrderNumber(client);
        const { rows: orderRows } = await client.query(
          `INSERT INTO public.orders (order_number, buyer_id, total_price, bank_account_id, delivery_address, phone, notes, payment_proof_path, payment_reference, status)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'pending_verification')
           RETURNING *`,
          [
            orderNumber,
            actorId,
            Number(existing.quoted_price),
            effectiveBankId,
            currentSpecs.deliveryAddress || "Addis Ababa Plant Dispatch",
            currentSpecs.contactPhone || actorPhone || "0911000000",
            `Custom Design Order: ${existing.title || "Custom Bag"} (Ref: #${existing.id.substring(0, 8)})`,
            proofPath,
            refStr,
          ]
        );
        createdOrder = orderRows[0];
        updates.linked_order_id = createdOrder.id;

        await client.query(
          `INSERT INTO public.order_items (order_id, custom_design_id, product_id, quantity, unit_price_snapshot)
           VALUES ($1, $2, null, 1, $3)`,
          [createdOrder.id, existing.id, Number(existing.quoted_price)]
        );
        await client.query(
          `INSERT INTO public.order_status_history (order_id, from_status, to_status, changed_by, note)
           VALUES ($1, null, 'pending_verification', $2, $3)`,
          [
            createdOrder.id,
            actorId,
            `Customer accepted quote & uploaded payment screenshot (Ref: ${refStr}).`,
          ]
        );
      } else if (linkedOrder) {
        const prevOrderStatus = String(linkedOrder.status);
        const { rows: updatedOrders } = await client.query(
          `UPDATE public.orders
           SET status = 'pending_verification',
               payment_proof_path = $1,
               payment_reference = $2,
               bank_account_id = COALESCE($3, bank_account_id),
               rejection_reason = NULL,
               updated_at = NOW()
           WHERE id = $4
           RETURNING *`,
          [proofPath, refStr, effectiveBankId, linkedOrder.id]
        );
        createdOrder = updatedOrders[0];
        await client.query(
          `INSERT INTO public.order_status_history (order_id, from_status, to_status, changed_by, note)
           VALUES ($1, $2, 'pending_verification', $3, $4)`,
          [
            linkedOrder.id,
            prevOrderStatus,
            actorId,
            prevOrderStatus === "rejected"
              ? `Customer re-uploaded payment screenshot after rejection (Ref: ${refStr}).`
              : `Customer uploaded payment screenshot (Ref: ${refStr}).`,
          ]
        );
      }

      updates.status = "accepted";
      nextSpecs = {
        ...nextSpecs,
        quote_accepted_at: currentSpecs.quote_accepted_at || nowIso,
        payment_submitted: true,
        payment_rejected: false,
        payment_rejection_reason: null,
        payment_proof_url: proofPath,
        payment_ref: refStr,
        qr_code_ref: refStr,
        bank_account_id: effectiveBankId,
        payment_submitted_at: nowIso,
        production_stage: "payment_submitted",
        workflow_stage: "payment_submitted",
      };
      pushHistory(
        "payment_submitted",
        mapped.productionStage,
        "payment_submitted",
        `Customer submitted payment proof${refStr ? ` (Ref: ${refStr})` : ""}.`
      );
      updates.specs_json = JSON.stringify(nextSpecs);

      notifications.push({
        target: "admins",
        title: "Payment Screenshot Submitted for Custom Design!",
        body: `Customer ${actorName || actorEmail} uploaded payment proof (${existing.quoted_price} ETB) for "${existing.title}". Verify to start production.`,
        link: `/admin/designs?id=${designId}`,
      });
    } else if (action === "verify_payment") {
      nextSpecs = {
        ...nextSpecs,
        payment_verified: true,
        payment_rejected: false,
        payment_rejection_reason: null,
        payment_verified_at: nowIso,
        production_stage: "plate_engraving",
        workflow_stage: "in_production",
        current_location: "Addis Ababa Plant",
      };
      pushHistory(
        "plate_engraving",
        mapped.productionStage,
        "plate_engraving",
        "Admin approved payment screenshot and started Plate Engraving.",
        { location: "Addis Ababa Plant" }
      );
      updates.specs_json = JSON.stringify(nextSpecs);

      if (linkedOrder) {
        const fromStatus = String(linkedOrder.status);
        const { rows: ordRows } = await client.query(
          "UPDATE public.orders SET status = 'in_production', verified_by = $2, verified_at = NOW(), rejection_reason = NULL, updated_at = NOW() WHERE id = $1 RETURNING *",
          [linkedOrder.id, actorId]
        );
        createdOrder = ordRows[0];
        await client.query(
          `INSERT INTO public.order_status_history (order_id, from_status, to_status, changed_by, note)
           VALUES ($1, $2, 'in_production', $3, 'Admin approved payment screenshot and started custom bag production.')`,
          [linkedOrder.id, fromStatus, actorId]
        );
      }

      notifications.push({
        target: "user",
        userId: existing.submitted_by,
        title: "Payment Approved — Production Started!",
        body: `Your payment screenshot for "${existing.title}" has been approved! Your custom packaging is now in active production at our Addis Ababa plant.`,
        link: `/dashboard/designs?id=${designId}`,
      });
    } else if (action === "reject_payment") {
      nextSpecs = {
        ...nextSpecs,
        payment_verified: false,
        payment_submitted: false,
        payment_rejected: true,
        payment_rejection_reason: cleanReason,
        production_stage: "quote_accepted",
        workflow_stage: "payment_rejected",
      };
      pushHistory(
        "payment_rejected",
        mapped.productionStage,
        "payment_rejected",
        `Admin rejected payment screenshot: ${cleanReason}`
      );
      updates.specs_json = JSON.stringify(nextSpecs);

      if (linkedOrder) {
        const fromStatus = String(linkedOrder.status);
        const { rows: ordRows } = await client.query(
          "UPDATE public.orders SET status = 'rejected', rejection_reason = $2, verified_by = $3, verified_at = NOW(), updated_at = NOW() WHERE id = $1 RETURNING *",
          [linkedOrder.id, cleanReason, actorId]
        );
        createdOrder = ordRows[0];
        await client.query(
          `INSERT INTO public.order_status_history (order_id, from_status, to_status, changed_by, note)
           VALUES ($1, $2, 'rejected', $3, $4)`,
          [linkedOrder.id, fromStatus, actorId, `Payment screenshot rejected: ${cleanReason}`]
        );
      }

      notifications.push({
        target: "user",
        userId: existing.submitted_by,
        title: "Payment Screenshot Needs Attention",
        body: `Your payment screenshot for "${existing.title}" could not be approved (${cleanReason}). Please open your design portal and upload a clear receipt.`,
        link: `/dashboard/designs?id=${designId}`,
      });
    } else if (action === "advance_stage" || action === "mark_finished" || action === "correct_stage") {
      const stage = targetStage!;
      const isCorrection = action === "correct_stage";
      const locationStr =
        typeof payload.location === "string" && payload.location.trim()
          ? payload.location.trim().slice(0, 200)
          : undefined;
      const expectedDateStr =
        typeof payload.expected_date === "string" && payload.expected_date.trim()
          ? payload.expected_date.trim().slice(0, 60)
          : undefined;
      const noteText = isCorrection
        ? `Correction: ${cleanReason}`
        : (typeof payload.note === "string" && payload.note.trim().slice(0, 500)) ||
          STAGE_DEFAULT_NOTES[stage] ||
          `Manufacturing stage updated to ${stage}.`;

      nextSpecs = {
        ...nextSpecs,
        production_stage: stage,
        workflow_stage:
          stage === "ready_for_delivery"
            ? "finished"
            : stage === "delivered"
            ? "delivered"
            : "in_production",
        last_stage_update: nowIso,
        ...(locationStr ? { current_location: locationStr } : {}),
        ...(expectedDateStr ? { expected_date: expectedDateStr } : {}),
        ...(stage === "ready_for_delivery" ? { finished_at: nowIso } : {}),
      };
      pushHistory(stage, mapped.productionStage, stage, noteText, {
        location: locationStr,
        expectedDate: expectedDateStr,
        isCorrection,
      });
      updates.specs_json = JSON.stringify(nextSpecs);

      const orderTargetStatus = STAGE_TO_ORDER_STATUS[stage];
      if (linkedOrder && orderTargetStatus && linkedOrder.status !== orderTargetStatus) {
        const fromStatus = String(linkedOrder.status);
        const { rows: ordRows } = await client.query(
          "UPDATE public.orders SET status = $2, updated_at = NOW() WHERE id = $1 RETURNING *",
          [linkedOrder.id, orderTargetStatus]
        );
        createdOrder = ordRows[0];
        await client.query(
          `INSERT INTO public.order_status_history (order_id, from_status, to_status, changed_by, note)
           VALUES ($1, $2, $3, $4, $5)`,
          [linkedOrder.id, fromStatus, orderTargetStatus, actorId, noteText]
        );
      }

      const detailParts = [noteText];
      if (locationStr) detailParts.push(`Location: ${locationStr}`);
      if (expectedDateStr) detailParts.push(`Expected Date: ${expectedDateStr}`);

      notifications.push({
        target: "user",
        userId: existing.submitted_by,
        title: isCorrection
          ? `Stage Corrected: ${existing.title || "Custom Run"}`
          : stage === "ready_for_delivery"
          ? "Production Finished! Choose Delivery Option"
          : stage === "delivered"
          ? "Custom Packaging Delivered!"
          : `Production Update: ${stage.replace(/_/g, " ")}`,
        body: detailParts.join(" • "),
        link: `/dashboard/designs?id=${designId}`,
      });
    } else if (action === "confirm_delivery") {
      const { delivery_option, delivery_address, delivery_phone, delivery_notes } = payload;
      if (!delivery_option || !["pickup", "direct_delivery"].includes(delivery_option)) {
        throw new WorkflowError(400, "Delivery option is required ('pickup' or 'direct_delivery').");
      }
      nextSpecs = {
        ...nextSpecs,
        delivery_preference: {
          option: delivery_option,
          address: String(delivery_address || currentSpecs.deliveryAddress || "Addis Ababa Plant Dispatch").slice(0, 500),
          phone: String(delivery_phone || currentSpecs.contactPhone || "").slice(0, 30),
          notes: String(delivery_notes || "").slice(0, 1000),
          confirmed_at: nowIso,
        },
        workflow_stage: "delivery_confirmed",
      };
      pushHistory(
        "delivery_confirmed",
        mapped.workflowStage,
        "delivery_confirmed",
        `Customer selected ${delivery_option === "pickup" ? "Factory Pickup" : "Direct Van Delivery"}.`
      );
      updates.specs_json = JSON.stringify(nextSpecs);

      notifications.push({
        target: "admins",
        title: "Client Selected Delivery Option",
        body: `Client for "${existing.title}" confirmed: ${
          delivery_option === "pickup"
            ? "Factory Pickup at Bole Showroom"
            : `Direct Van Delivery to ${String(delivery_address || currentSpecs.deliveryAddress || "").slice(0, 200)}`
        }.`,
        link: `/admin/designs?id=${designId}`,
      });
    } else if (action === "convert" || action === "create_order") {
      const { rows: bankRows } = await client.query(
        "SELECT id FROM public.bank_accounts WHERE is_active = true LIMIT 1"
      );
      const bankId = bankRows[0]?.id || null;
      const orderNumber = await generateOrderNumber(client);
      const quotedAmount = Number(existing.quoted_price);

      const { rows: orderRows } = await client.query(
        `INSERT INTO public.orders (order_number, buyer_id, total_price, bank_account_id, delivery_address, phone, notes, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending_payment')
         RETURNING *`,
        [
          orderNumber,
          existing.submitted_by,
          quotedAmount,
          bankId,
          currentSpecs.deliveryAddress || "Addis Ababa Plant Dispatch",
          currentSpecs.contactPhone || "0911000000",
          `Custom Design Commission: ${existing.title || "Custom Bag"} (Ref: #${existing.id.substring(0, 8)})`,
        ]
      );
      createdOrder = orderRows[0];
      updates.status = "accepted";
      updates.linked_order_id = createdOrder.id;

      await client.query(
        `INSERT INTO public.order_items (order_id, custom_design_id, product_id, quantity, unit_price_snapshot)
         VALUES ($1, $2, null, 1, $3)`,
        [createdOrder.id, existing.id, quotedAmount]
      );
      await client.query(
        `INSERT INTO public.order_status_history (order_id, from_status, to_status, changed_by, note)
         VALUES ($1, null, 'pending_payment', $2, 'Order created from approved custom packaging design.')`,
        [createdOrder.id, actorId]
      );

      pushHistory("quote_accepted", mapped.status, "accepted", `Order #${orderNumber} created by admin.`);
      updates.specs_json = JSON.stringify(nextSpecs);

      notifications.push({
        target: "user",
        userId: existing.submitted_by,
        title: "Order Created from Your Custom Design!",
        body: `Your custom packaging design "${existing.title}" has been converted to Order #${orderNumber}. Please upload your payment receipt to begin manufacturing.`,
        link: `/dashboard/designs?id=${designId}`,
      });
    } else if (action === "admin_note_update") {
      if (payload.status !== undefined) updates.status = payload.status;
      if (payload.quoted_price !== undefined) {
        const p = Number(payload.quoted_price);
        if (!Number.isFinite(p) || p < 0 || p > 100000000) {
          throw new WorkflowError(400, "Quoted price must be a positive number.");
        }
        updates.quoted_price = p;
      }
      if (payload.admin_reply !== undefined) {
        updates.admin_reply = String(payload.admin_reply).trim().slice(0, 2000);
      }
      if (payload.description !== undefined) {
        updates.description = String(payload.description).slice(0, 4000);
      }
      if (updates.status || updates.admin_reply) {
        pushHistory(
          String(updates.status || mapped.status),
          mapped.status,
          String(updates.status || mapped.status),
          updates.admin_reply ? `Admin note: ${updates.admin_reply}` : "Admin updated design status."
        );
        updates.specs_json = JSON.stringify(nextSpecs);
      }
    }

    const setClauses: string[] = [];
    const values: any[] = [];
    let paramIdx = 1;
    for (const [k, v] of Object.entries(updates)) {
      setClauses.push(`${k} = $${paramIdx++}`);
      values.push(v);
    }
    values.push(designId);

    const { rows: updatedRows } = await client.query(
      `UPDATE public.designs SET ${setClauses.join(", ")} WHERE id = $${paramIdx} RETURNING *`,
      values
    );

    await client.query("COMMIT");

    return {
      design: updatedRows[0],
      order: createdOrder,
      notifications,
      auditMetadata: { action, ...updates, linked_order_id: updatedRows[0]?.linked_order_id },
    };
  } catch (err: any) {
    await client.query("ROLLBACK").catch(() => {});
    if (err?.code === "23505") {
      throw new WorkflowError(409, "This transaction reference has already been used for this bank.");
    }
    throw err;
  } finally {
    client.release();
  }
}
