import { pool } from "@/utils/db";
import { designIntake } from "@/utils/designIntake";
import { persistMessages } from "@/utils/workflowMessages";
import { dispatchNotificationEmails } from "@/utils/email";
import { settlementSummary, etb } from "@/utils/settlement";
import type { PoolClient } from "pg";
import { isValidUUID, isValidStoragePathForUser } from "@/utils/validation";
import {
  buildStageHistoryEntry,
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
  fields?: Record<string,string>;
  constructor(status: number, message: string, fields?:Record<string,string>) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

export interface PendingNotification {
  target: "user" | "admins";
  userId?: string;
  title: string;
  body: string;
  link: string;
  orderNumber?: string;
  amount?: string | number;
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

export async function submitDesign(actorId: string, payload: Record<string, unknown>) {
  let brief;
  try { brief=designIntake(payload,actorId); } catch(e) { throw new WorkflowError(400,(e as Error).message); }
  const client=await pool.connect();
  try {
    await client.query("BEGIN");
    const stamp=buildStageHistoryEntry({stage:"new",fromStatus:null,toStatus:"new",changedBy:actorId,note:"Design submitted for factory review."});
    const {rows:[design]}=await client.query(`INSERT INTO public.designs(submitted_by,title,product_type,file_path,description,quantity,dimensions,gsm,handle_type,print_finish,urgency,specs_json,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'new') RETURNING *`,[actorId,brief.title,brief.product_type,brief.file_path,brief.description,brief.quantity,brief.dimensions,brief.gsm,brief.handle_type,brief.print_finish,brief.urgency,JSON.stringify({...brief.specs_json,stage_history:[stamp]})]);
    await persistMessages(client,[
      {target:"admins",title:"New design to review",body:`${brief.title} · ${brief.quantity}`,link:`/admin/designs?id=${design.id}`},
      {target:"user",userId:actorId,title:"Design request submitted",body:`Your brief "${brief.title}" (${brief.quantity}) has been received for factory review.`,link:`/dashboard/designs?id=${design.id}`},
    ]);
    await client.query("COMMIT");

    // Fire-and-forget: send dedicated emails to customer and admins
    void import("@/utils/emailTemplates").then(({ sendDesignSubmittedEmails }) =>
      sendDesignSubmittedEmails({
        userId: actorId,
        fullName: brief.title ? "" : "Customer", // name fetched inside sendDesignSubmittedEmails
        designTitle: String(brief.title || "Custom Design"),
        quantity: brief.quantity || "",
        designId: design.id,
      })
    );

    return design;
  } catch(e) {await client.query("ROLLBACK");throw e;} finally {client.release();}
}

async function generateOrderNumber(client: any): Promise<string> {
    const { rows } = await client.query("SELECT nextval('order_number_seq') as seq");
    return `ARN-${new Date().getFullYear()}-${String(rows[0]?.seq).padStart(4, "0")}`;
}

async function requireReceipt(client: PoolClient, path: string) {
  const r = await client.query("SELECT 1 FROM storage.objects WHERE bucket_id='payment-proofs' AND name=$1",[path]);
  if (!r.rowCount) throw new WorkflowError(400,"Attach an uploaded receipt before verifying this payment.");
}

async function orderSettlement(client: PoolClient, order: {id:string;total_price:string|number}, status?:string) {
  const {rows}=await client.query<{kind:string;amount:string}>("SELECT kind,amount FROM public.product_payments WHERE order_id=$1",[order.id]);
  return settlementSummary({total_price:order.total_price,product_payments:rows},status);
}

async function recordPayment(client: PoolClient, orderId: string, kind: string, amount: number, bankId: string, ref: string | null, path: string, actor: string) {
  await requireReceipt(client,path);
  await client.query(`INSERT INTO public.product_payments(order_id,kind,amount,bank_account_id,payment_reference,proof_path,verified_by) VALUES($1,$2,$3,$4,$5,$6,$7)`,[orderId,kind,amount,bankId,ref,path,actor]);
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
    UNION ALL SELECT 1 FROM public.designs WHERE specs_json->'balance_receipt'->>'path'=$1 AND specs_json->'balance_receipt'->>'status' <> 'rejected'
    UNION ALL SELECT 1 FROM public.product_payments WHERE proof_path=$1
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
    UNION ALL SELECT 1 FROM public.product_payments WHERE bank_account_id=$1::uuid AND lower(btrim(payment_reference))=$2
    UNION ALL SELECT 1 FROM public.designs WHERE specs_json->'balance_receipt'->>'bank_id'=$1::text AND lower(btrim(specs_json->'balance_receipt'->>'ref'))=$2 AND specs_json->'balance_receipt'->>'status' <> 'rejected'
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
  expectedProofPath?: string;
  note?: string | null;
}): Promise<OrderTransitionResult> {
  const { orderId, actorId, actorRole, actorName, action, status, rejectionReason, paymentProofPath, note } = params;
  const cleanNote = typeof note === "string" ? note.trim().slice(0, 500) : "";

  const linked = await pool.query("SELECT id,submitted_by FROM public.designs WHERE linked_order_id=$1", [orderId]);
  if (linked.rows.length) {
    const d = linked.rows[0];
    if (actorRole !== "admin" && d.submitted_by !== actorId) throw new WorkflowError(403,"Access denied.");
    const decision = action === "approve" || status === "approved" ? "verify_payment" : action === "reject" || status === "rejected" ? "reject_payment" : null;
    if (actorRole !== "admin" || !decision) throw new WorkflowError(409,"Open the linked design to submit a receipt or manage its production stages.");
    const result = await executeDesignTransition({designId:d.id,actorId,actorRole,actorName,action:decision,payload:{reason:rejectionReason,expectedProofPath:params.expectedProofPath}});
    return {order:result.order,syncedDesignId:d.id,fromStatus:"pending_verification",toStatus:result.order.status,rejectionReason:result.order.rejection_reason,notifications:[]};
  }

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
    if (params.expectedProofPath && order.payment_proof_path!==params.expectedProofPath) throw new WorkflowError(409,"Receipt changed. Refresh before deciding.");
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
      await requireReceipt(client,cleanProofPath);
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

    const notifications: PendingNotification[] = [];
    if (action === "upload_proof") {
      notifications.push({
        target: "admins",
        title: `Payment Receipt Uploaded: ${order.order_number}`,
        body: `${actorName || "Customer"} submitted payment receipt for verification.`,
        link: `/admin/payments?order=${order.id}`,
        orderNumber: order.order_number,
        amount: Number(order.total_price).toLocaleString(),
      });
      notifications.push({
        target: "user",
        userId: order.buyer_id,
        title: `Payment Receipt Received: ${order.order_number}`,
        body: "We received your payment receipt and will verify it shortly.",
        link: `/dashboard/orders/${order.id}`,
        orderNumber: order.order_number,
        amount: Number(order.total_price).toLocaleString(),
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
        orderNumber: order.order_number,
        amount: Number(order.total_price).toLocaleString(),
      });
      notifications.push({
        target: "admins",
        title: `Order ${order.order_number} Updated: ${resolvedTarget.toUpperCase()}`,
        body: `${actorName || "Admin"} updated order ${order.order_number} to ${resolvedTarget.replace("_", " ")}.`,
        link: `/admin/orders?id=${order.id}`,
        orderNumber: order.order_number,
        amount: Number(order.total_price).toLocaleString(),
      });
    }

    if (resolvedTarget === "approved") await recordPayment(client,orderId,"full",Number(order.total_price),order.bank_account_id,order.payment_reference || null,order.payment_proof_path,actorId);
    await persistMessages(client,notifications);
    await client.query("COMMIT");
    return {
      order: updatedOrder,
      syncedDesignId:null,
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
    if (payload.expectedUpdatedAt && new Date(payload.expectedUpdatedAt).getTime() !== new Date(existing.updated_at).getTime()) throw new WorkflowError(409,"The factory record changed. Refresh and review the latest details.");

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
      throw new WorkflowError(validation.status, validation.error, validation.fields);
    }

    const { mapped, cleanReason, targetStage } = validation.data;
    const currentSpecs = mapped.specs;
    if(payload.expectedProofPath && payload.expectedProofPath !== (action.endsWith("_balance") ? currentSpecs.balance_receipt?.path : linkedOrder?.payment_proof_path)) throw new WorkflowError(409,"Receipt changed. Refresh and review the current file.");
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
      if (!activeBanks.length) throw new WorkflowError(409,"No active company account.",{bank_account_id:"Add an active company payment account, then refresh the quote."});
      if (!isValidUUID(payload.bank_account_id)) throw new WorkflowError(400,"Invalid company account.",{bank_account_id:"Select an active company account."});
      const designatedBank = activeBanks.find(b=>b.id === payload.bank_account_id);
      if(!designatedBank) throw new WorkflowError(409,"The selected account is no longer active.",{bank_account_id:"This account is no longer active. Refresh the list and choose another."});

      nextSpecs = {
        ...nextSpecs,
        workflow_stage: "quoted",
        production_stage: "quoted",
        accepted_by_admin: true,
        accepted_by_admin_at: nowIso,
        deposit_amount: deposit,
        expected_production_time: expectedProductionTime,
        initial_station: String(payload.location || "Factory prepress").trim().slice(0,200),
        expected_date: payload.expected_date || null,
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

      notifications.push({
        target: "user",
        userId: existing.submitted_by,
        title: "Design Approved! Review Quote & Deposit Terms",
        body: `Approved: ${existing.title}. Total ${p.toLocaleString()} ETB; deposit ${deposit.toLocaleString()} ETB; lead time ${expectedProductionTime}. Open your design for the current bank details and receipt upload.`,
        link: `/dashboard/designs?id=${designId}`,
      });

      // Send a detailed quote email to the customer
      void import("@/utils/emailTemplates").then(({ sendDesignQuoteEmail }) =>
        sendDesignQuoteEmail({
          userId: existing.submitted_by,
          fullName: actorName || actorEmail || "Valued Customer",
          designTitle: existing.title || "Custom Design",
          quotedPrice: p,
          depositAmount: deposit,
          leadTime: expectedProductionTime,
          adminNote: reply || undefined,
          designId,
        })
      );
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
      let brief;
      try { brief=designIntake(payload,actorId); } catch(e) { throw new WorkflowError(400,(e as Error).message); }
      updates.status = "new";
      updates.quoted_price = null;
      updates.admin_reply = "";
      Object.assign(updates,brief);
      nextSpecs = {
        ...brief.specs_json,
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
          "SELECT id FROM public.bank_accounts WHERE is_active = true ORDER BY (id=$1::uuid) DESC,bank_name LIMIT 1",[currentSpecs.designated_bank_account_id || null]
        );
        const bankId = bankRows[0]?.id || null;
        if(!bankId) throw new WorkflowError(409,"No active payment account. Please contact the factory.");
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
      await requireReceipt(client,proofPath);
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
      if(!effectiveBankId || !(await client.query("SELECT id FROM public.bank_accounts WHERE id=$1 AND is_active FOR SHARE",[effectiveBankId])).rowCount) throw new WorkflowError(409,"Select an active company payment account.");
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))",[`${effectiveBankId}:${refStr.trim().toLowerCase()}`]);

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
        body: `Receipt for ${currentSpecs.deposit_amount || existing.quoted_price} ETB submitted for "${existing.title}". Verify to start production.`,
        link: `/admin/designs?id=${designId}`,
      });
    } else if (action === "verify_payment") {
      if(!linkedOrder || linkedOrder.status !== "pending_verification" || !linkedOrder.payment_proof_path) throw new WorkflowError(409,"No order receipt is awaiting verification.");
      const amount = Number(currentSpecs.deposit_amount || existing.quoted_price);
      await recordPayment(client,linkedOrder.id,"deposit",amount,linkedOrder.bank_account_id,linkedOrder.payment_reference,linkedOrder.payment_proof_path,actorId);
      const station=String(currentSpecs.initial_station || "Factory prepress");
      nextSpecs = {
        ...nextSpecs,
        payment_verified: true,
        payment_rejected: false,
        payment_rejection_reason: null,
        payment_verified_at: nowIso,
        production_stage: "plate_engraving",
        workflow_stage: "in_production",
        current_location: station,
      };
      pushHistory(
        "plate_engraving",
        mapped.productionStage,
        "plate_engraving",
        `Factory verified ${amount.toLocaleString()} ETB and released the job to production.`,
        { location: station, expectedDate: currentSpecs.expected_date }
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
        body: `${amount.toLocaleString()} ETB verified for "${existing.title}". Production started at ${station}.`,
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
    } else if (["submit_balance","verify_balance","reject_balance"].includes(action)) {
      if(!linkedOrder) throw new WorkflowError(409,"No linked order.");
      const {due:remaining}=await orderSettlement(client,linkedOrder);
      if(remaining === null || remaining <= 0) throw new WorkflowError(409,"No recorded deposit with an outstanding balance. Contact the factory for reconciliation.");
      if(action === "submit_balance") {
        const check=validateDesignPaymentPayload(payload);
        if(!check.ok) throw new WorkflowError(check.status,check.error);
        const {proofPath,paymentRef}=check.data;
        await client.query("SELECT pg_advisory_xact_lock(hashtext($1))",[`${payload.bank_account_id}:${paymentRef.trim().toLowerCase()}`]);
        if(!isValidStoragePathForUser(proofPath,actorId,"customer")) throw new WorkflowError(400,"Invalid receipt path.");
        await requireReceipt(client,proofPath);
        const bank=await client.query("SELECT id FROM public.bank_accounts WHERE id=$1 AND is_active",[isValidUUID(payload.bank_account_id) ? payload.bank_account_id : null]);
        if(!bank.rowCount) throw new WorkflowError(400,"Select an active bank.");
        if(await isProofPathReused(client,proofPath) || await isBankReferenceUsed(client,payload.bank_account_id,paymentRef)) throw new WorkflowError(409,"Receipt or reference is already in use.");
        nextSpecs.balance_receipt={status:"pending",amount:remaining,bank_id:payload.bank_account_id,ref:paymentRef,path:proofPath,submitted_at:nowIso};
      } else {
        const receipt=nextSpecs.balance_receipt;
        if(action === "verify_balance") {
          if (Number(receipt.amount) !== remaining) throw new WorkflowError(409,"The recorded balance changed. Return this receipt for review before crediting it.");
          await recordPayment(client,linkedOrder.id,"balance",remaining,receipt.bank_id,receipt.ref,receipt.path,actorId);
        }
        nextSpecs.balance_receipt={...receipt,status:action === "verify_balance" ? "verified" : "rejected",reason:cleanReason || null,reviewed_at:nowIso};
      }
      const title = action === "submit_balance" ? "Balance receipt awaiting review" : action === "verify_balance" ? "Balance payment verified" : "Balance receipt rejected";
      const detail=`${existing.title}: ${remaining.toLocaleString()} ETB. ${cleanReason || ""}`;
      pushHistory(action,mapped.productionStage,action,detail);
      updates.specs_json=JSON.stringify(nextSpecs);
      notifications.push({target:action === "submit_balance" ? "admins" : "user",userId:existing.submitted_by,title,body:detail,link:`/${action === "submit_balance" ? "admin" : "dashboard"}/designs?id=${designId}`});
    } else if (action === "update_tracking") {
      const location=String(payload.location || currentSpecs.current_location || "").trim().slice(0,200);
      const expectedDate=payload.expected_date || currentSpecs.expected_date;
      const note=String(payload.note || "Factory updated the station or expected date.").trim().slice(0,500);
      nextSpecs={...nextSpecs,current_location:location,expected_date:expectedDate,last_stage_update:nowIso};
      pushHistory(mapped.productionStage,mapped.productionStage,mapped.productionStage,note,{location,expectedDate});
      updates.specs_json=JSON.stringify(nextSpecs);
      notifications.push({target:"user",userId:existing.submitted_by,title:`Factory update: ${existing.title}`,body:[note,location,expectedDate].filter(Boolean).join(" · "),link:`/dashboard/designs?id=${designId}`});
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
      if (stage === "ready_for_delivery" && !locationStr) throw new WorkflowError(400,"Enter the pickup or dispatch location before marking the batch ready.");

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
        ...(stage === "ready_for_delivery" ? { finished_at: nowIso, pickup_location: locationStr } : {}),
      };
      let balanceNote = "", requestBalance = false;
      if (stage === "ready_for_delivery" && linkedOrder) {
        const ledger = await orderSettlement(client,linkedOrder,currentSpecs.balance_receipt?.status);
        if (ledger.state === "due" && ledger.due !== null && !currentSpecs.delivery_balance_request) {
          requestBalance = true;
          nextSpecs.delivery_balance_request = {amount:ledger.due,requested_at:nowIso,order_id:linkedOrder.id};
          balanceNote = `Remaining balance: ${etb(ledger.due)} for order ${linkedOrder.order_number}. Please submit your final transfer receipt. If already transferred, use that receipt.`;
        } else if (ledger.state === "review") balanceNote = "Your balance receipt is under review. No further transfer is requested.";
        else if (ledger.state === "paid") balanceNote = "Paid in full. No further payment is due.";
      }
      const stageNote = [noteText,balanceNote].filter(Boolean).join(" ");
      pushHistory(stage, mapped.productionStage, stage, stageNote, {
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
          [linkedOrder.id, fromStatus, orderTargetStatus, actorId, stageNote]
        );
      }

      const detailParts = [stageNote];
      if (locationStr) detailParts.push(`Location: ${locationStr}`);
      if (expectedDateStr) detailParts.push(`Expected Date: ${expectedDateStr}`);

      notifications.push({
        target: "user",
        userId: existing.submitted_by,
        title: requestBalance ? "Ready for delivery — final balance requested" : isCorrection
          ? `Stage Corrected: ${existing.title || "Custom Run"}`
          : stage === "ready_for_delivery"
          ? "Production Finished! Choose Delivery Option"
          : stage === "delivered"
          ? "Custom Packaging Delivered!"
          : `Production Update: ${stage.replace(/_/g, " ")}`,
        body: detailParts.join(" • "),
        link: `/dashboard/designs?id=${designId}${requestBalance ? `#settlement-${designId}` : ""}`,
      });
    } else if (action === "confirm_delivery") {
      const { delivery_option, delivery_address, delivery_phone, delivery_notes } = payload;
      if (!delivery_option || !["pickup", "direct_delivery"].includes(delivery_option)) {
        throw new WorkflowError(400, "Delivery option is required ('pickup' or 'direct_delivery').");
      }
      const address = delivery_option === "pickup" ? String(currentSpecs.pickup_location || currentSpecs.current_location || "Factory pickup · confirm collection point") : String(delivery_address || currentSpecs.deliveryAddress || "").trim();
      const phone = String(delivery_phone || currentSpecs.contactPhone || "").trim().slice(0,30);
      if (delivery_option === "direct_delivery" && (address.length<5 || phone.length<6)) throw new WorkflowError(400,"Enter a delivery address and receiving phone number.");
      nextSpecs = {
        ...nextSpecs,
        delivery_preference: {
          option: delivery_option,
          address: address.slice(0,500),
          phone,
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
            ? `Factory pickup at ${address}`
            : `Direct Van Delivery to ${String(delivery_address || currentSpecs.deliveryAddress || "").slice(0, 200)}`
        }.`,
        link: `/admin/designs?id=${designId}`,
      });
      if(linkedOrder) await client.query("UPDATE public.orders SET delivery_address=$2,phone=$3,updated_at=now() WHERE id=$1",[linkedOrder.id,address.slice(0,500),phone]);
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

    await persistMessages(client,notifications);
    await client.query("COMMIT");

    // Also mirror email updates to the opposite party (admin <-> customer) without altering in-app notification counts
    const mirrorEmails: PendingNotification[] = [];
    for (const n of notifications) {
      if (n.target === "user" && n.link.startsWith("/dashboard/designs")) {
        mirrorEmails.push({
          target: "admins",
          title: `[Admin Copy] ${n.title}`,
          body: n.body,
          link: `/admin/designs?id=${designId}`,
        });
      } else if (n.target === "admins" && n.link.startsWith("/admin/designs") && existing.submitted_by) {
        mirrorEmails.push({
          target: "user",
          userId: existing.submitted_by,
          title: n.title,
          body: n.body,
          link: `/dashboard/designs?id=${designId}`,
        });
      }
    }
    if (mirrorEmails.length > 0) {
      void dispatchNotificationEmails(mirrorEmails);
    }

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
