import type { Pool } from "pg";
type Reader = Pick<Pool, "query">;

export type ReceiptFilter = "all" | "order" | "enrollment";
export type QueueReceipt = {
  id: string; type: "order" | "enrollment"; balance: boolean; kind: "Stock order" | "Design deposit" | "Design balance" | "Workshop tuition";
  ref: string; details: string; amount: number | null; customerName: string; customerPhone: string | null;
  paymentProofPath: string | null; bankName: string; createdAt: string;
};
export type ReceiptPage = { items: QueueReceipt[]; orders: number; enrollments: number; total: number; page: number; pageSize: number };

// The dashboard counters and the work queue must refer to precisely the same records.
const pending = `SELECT id, 'order' AS source, coalesce(updated_at,created_at) AS received FROM public.orders WHERE status='pending_verification'
  UNION ALL SELECT id, 'balance', coalesce(updated_at,created_at) FROM public.designs WHERE specs_json->'balance_receipt'->>'status'='pending'
  UNION ALL SELECT id, 'enrollment', coalesce(updated_at,created_at) FROM public.enrollments WHERE status='pending_verification'`;
const counts = `SELECT count(*) FILTER (WHERE source <> 'enrollment')::int AS orders,
  count(*) FILTER (WHERE source = 'enrollment')::int AS enrollments FROM inbox`;

export async function readReceiptQueue(pool: Reader, filter: ReceiptFilter, page: number, pageSize = 25): Promise<ReceiptPage> {
  const { rows: [result] } = await pool.query(`WITH inbox AS MATERIALIZED (${pending}), counts AS (${counts}),
    totals AS (SELECT *, CASE $1::text WHEN 'order' THEN orders WHEN 'enrollment' THEN enrollments ELSE orders+enrollments END AS total FROM counts),
    bounds AS (SELECT *, least($2::int, greatest(1, ceil(total::numeric / $3::int)::int)) AS page FROM totals),
    batch AS (SELECT * FROM inbox WHERE $1='all' OR ($1='order' AND source<>'enrollment') OR source=$1
      ORDER BY received, source, id LIMIT $3 OFFSET (SELECT (page-1)::bigint*$3 FROM bounds)),
    details AS (SELECT b.id,b.source,b.received, o.order_number,o.total_price,o.payment_reference,
      coalesce(d.title,s.title) AS title, d.specs_json->'balance_receipt'->>'ref' AS balance_ref,
      CASE WHEN b.source='balance' THEN d.specs_json->'balance_receipt'->>'amount'
           WHEN b.source='enrollment' THEN e.tuition_amount::text
           WHEN d.id IS NOT NULL THEN d.specs_json->>'deposit_amount' ELSE o.total_price::text END AS amount,
      CASE WHEN b.source='balance' THEN 'Design balance' WHEN b.source='enrollment' THEN 'Workshop tuition'
           WHEN d.id IS NOT NULL THEN 'Design deposit' ELSE 'Stock order' END AS kind,
      coalesce(p.full_name,'Customer') AS name, coalesce(nullif(p.phone,''),o.phone) AS phone,
      nullif(CASE WHEN b.source='balance' THEN d.specs_json->'balance_receipt'->>'path'
           WHEN b.source='enrollment' THEN e.payment_proof_path ELSE o.payment_proof_path END,'') AS proof, bank.bank_name
      FROM batch b LEFT JOIN public.orders o ON b.source='order' AND o.id=b.id
      LEFT JOIN public.enrollments e ON b.source='enrollment' AND e.id=b.id
      LEFT JOIN public.class_sessions s ON s.id=e.session_id
      LEFT JOIN LATERAL (SELECT id,title,submitted_by,specs_json FROM public.designs
        WHERE (b.source='balance' AND id=b.id) OR (b.source='order' AND linked_order_id=o.id)
        ORDER BY created_at,id LIMIT 1) d ON true
      LEFT JOIN public.profiles p ON p.id=coalesce(o.buyer_id,e.student_id,d.submitted_by)
      LEFT JOIN public.bank_accounts bank ON (b.source='order' AND bank.id=o.bank_account_id)
        OR (b.source='balance' AND bank.id::text=d.specs_json->'balance_receipt'->>'bank_id'))
    SELECT bounds.*, coalesce((SELECT jsonb_agg(to_jsonb(details) ORDER BY received,source,id) FROM details),'[]'::jsonb) AS items FROM bounds`, [filter, page, pageSize]);

  type Row = { id: string; source: string; received: string; kind: QueueReceipt["kind"]; title?: string; amount?: string; order_number?: string; total_price?: string; payment_reference?: string; balance_ref?: string; name: string; phone: string | null; proof: string | null; bank_name?: string };
  const items: QueueReceipt[] = result.items.map((r: Row) => {
    const balance = r.source === "balance", enrollment = r.source === "enrollment";
    const amount = r.amount != null && r.amount.trim() ? Number(r.amount) : NaN;
    return { id: r.id, balance, type: enrollment ? "enrollment" : "order", kind: r.kind,
      ref: balance ? `Balance · ${r.title}` : enrollment ? `Workshop: ${r.title}` : `Order #${r.order_number || r.id.slice(0,8)}`,
      details: [r.kind === "Design deposit" ? `${r.title} · Order value ${Number(r.total_price).toLocaleString()} ETB` : r.kind,
        (balance ? r.balance_ref : r.payment_reference) && `Transfer ${balance ? r.balance_ref : r.payment_reference}`].filter(Boolean).join(" · "),
      amount: Number.isFinite(amount) && amount >= 0 ? amount : null, customerName: r.name, customerPhone: r.phone,
      paymentProofPath: r.proof, bankName: r.bank_name || (enrollment ? "Tuition settlement" : "Bank transfer"), createdAt: r.received };
  });
  return { items, orders: result.orders, enrollments: result.enrollments, total: result.total, page: result.page, pageSize };
}

/** All dashboard totals use one PostgreSQL snapshot, including the same inbox as Payments. */
export async function readAdminOverview(db: Reader) {
  const {rows:[r]} = await db.query(`WITH inbox AS (${pending}), counts AS (${counts}),
    pipeline AS (SELECT status::text AS stage,count(*)::int AS n FROM public.orders GROUP BY status),
    receipts AS (SELECT amount,verified_at,'product' AS kind FROM public.product_payments
      UNION ALL SELECT tuition_amount,verified_at,'tuition' FROM public.enrollments
      WHERE status::text IN ('approved','confirmed','attended') AND tuition_amount IS NOT NULL AND verified_at IS NOT NULL),
    daily AS (SELECT (verified_at AT TIME ZONE 'UTC')::date AS day,
      sum(amount) FILTER (WHERE kind='product') AS products,sum(amount) FILTER (WHERE kind='tuition') AS tuition,
      count(*) FILTER (WHERE kind='product') AS pc,count(*) FILTER (WHERE kind='tuition') AS tc FROM receipts
      WHERE verified_at >= (((now() AT TIME ZONE 'UTC')::date - 6)::timestamp AT TIME ZONE 'UTC') GROUP BY 1),
    calendar AS (SELECT (now() AT TIME ZONE 'UTC')::date - n AS day FROM generate_series(0,6) n),
    upcoming AS (SELECT s.id,s.title,s.type,s.starts_at,s.ends_at,s.status,s.capacity,coalesce(p.full_name,'Guild Artisan') AS teacher_name,
      count(*) OVER()::int AS total FROM public.class_sessions s LEFT JOIN public.profiles p ON p.id=s.teacher_id
      WHERE s.status='live' OR (s.status='scheduled' AND s.starts_at>=now()) ORDER BY s.starts_at,s.id LIMIT 5),
    activity AS (SELECT a.id,a.actor_id,a.action,a.entity,a.entity_id,a.metadata,a.created_at,
      CASE WHEN p.id IS NOT NULL THEN jsonb_build_object('full_name',p.full_name,'email',p.email,'role',p.role) END AS profiles
      FROM public.audit_log a LEFT JOIN public.profiles p ON p.id=a.actor_id ORDER BY a.created_at DESC,a.id DESC LIMIT 8),
    recent_orders AS (SELECT o.id,o.order_number,o.total_price,o.created_at,jsonb_build_object('full_name',p.full_name,'phone',p.phone) AS profiles
      FROM public.orders o LEFT JOIN public.profiles p ON p.id=o.buyer_id WHERE o.status='pending_verification' ORDER BY o.created_at DESC,o.id LIMIT 5)
    SELECT counts.*, (SELECT coalesce(sum(n),0)::int FROM pipeline) AS orders_total,
      (SELECT jsonb_object_agg(stage,n) FROM pipeline WHERE stage IS NOT NULL) AS pipeline,
      (SELECT coalesce(sum(amount),0) FROM receipts WHERE kind='product') AS product_cash,
      (SELECT coalesce(sum(amount),0) FROM receipts WHERE kind='tuition') AS tuition_cash,
      (SELECT count(*)::int FROM public.enrollments WHERE status::text IN ('approved','confirmed','attended') AND (tuition_amount IS NULL OR verified_at IS NULL)) AS unreconciled,
      (SELECT count(*)::int FROM public.designs WHERE status::text IN ('new','reviewing')) AS designs,
      (SELECT count(*)::int FROM public.profiles WHERE created_at>=now()-interval '7 days') AS new_users,
      (SELECT jsonb_agg(to_jsonb(upcoming) ORDER BY starts_at,id) FROM upcoming) AS sessions,
      (SELECT jsonb_agg(to_jsonb(activity) ORDER BY created_at DESC,id DESC) FROM activity) AS activity,
      (SELECT jsonb_agg(to_jsonb(recent_orders) ORDER BY created_at DESC,id) FROM recent_orders) AS recent_orders,
      (SELECT jsonb_agg(jsonb_build_object('rawDate',c.day,'date',to_char(c.day,'Mon FMDD'),
        'orderRevenue',coalesce(d.products,0),'enrollmentRevenue',coalesce(d.tuition,0),'totalRevenue',coalesce(d.products,0)+coalesce(d.tuition,0),
        'orderCount',coalesce(d.pc,0),'enrollmentCount',coalesce(d.tc,0)) ORDER BY c.day) FROM calendar c LEFT JOIN daily d USING(day)) AS chart
    FROM counts`);
  const orderRevenue = Number(r.product_cash), enrollmentRevenue = Number(r.tuition_cash);
  return { pendingPayments:r.orders+r.enrollments, pendingOrderPayments:r.orders, pendingEnrollmentPayments:r.enrollments,
    ordersByStatus:{ pending_payment:0,pending_verification:0,approved:0,in_production:0,ready:0,completed:0,delivered:0,rejected:0,cancelled:0,...r.pipeline }, totalOrders:r.orders_total,
    upcomingSessionsCount:r.sessions?.[0]?.total ?? 0, upcomingSessionsList:r.sessions || [], newDesignsCount:r.designs,
    orderRevenue,enrollmentRevenue,totalRevenue:orderRevenue+enrollmentRevenue,unreconciledTuition:r.unreconciled,
    revenueOverTime:r.chart,newUsersThisWeek:r.new_users,recentActivity:r.activity || [],recentPendingOrders:r.recent_orders || [] };
}
