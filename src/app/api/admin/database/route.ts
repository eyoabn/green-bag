import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/utils/roles";
import { pool } from "@/utils/db";

const TABLE_METADATA = [
  { name: "profiles", label: "User Profiles & Accounts" },
  { name: "products", label: "Packaging Catalog & Showcases" },
  { name: "orders", label: "Commercial Orders & Inquiries" },
  { name: "product_payments", label: "Verified Product Settlements" },
  { name: "password_reset_requests", label: "Account Recovery Requests" },
  { name: "order_items", label: "Order Line Items & Snapshots" },
  { name: "class_sessions", label: "Craft Academy Workshops" },
  { name: "enrollments", label: "Student Registrations" },
  { name: "bank_accounts", label: "Settlement Accounts (CBE, Awash)" },
  { name: "designs", label: "Custom Dieline Projects" },
  { name: "notifications", label: "Realtime Alerts & Dispatch" },
  { name: "audit_log", label: "Immutable Operations Ledger" },
  { name: "settings", label: "Factory & CMS Configurations" },
] as const;

const BUCKET_LABELS: Record<string, string> = {
  "product-images": "Product Showcase Photography",
  "payment-proofs": "Customer Bank Transfer Receipts",
  "designs": "CAD Dielines & Vector Artwork",
  "avatars": "User Profile Photos",
};

export async function GET(_request: NextRequest) {
  const startTime = Date.now();
  try {
    await requireRole(["admin"]);

    const {rows:relations} = await pool.query(`SELECT c.relname,c.relrowsecurity FROM pg_catalog.pg_class c
      JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p') AND c.relname=ANY($1::text[])`, [TABLE_METADATA.map(t => t.name)]);
    const rls = new Map<string,boolean>(relations.map(r => [r.relname, r.relrowsecurity]));
    const unionSql = TABLE_METADATA.filter(t => rls.has(t.name)).map(
      (t) => `SELECT '${t.name}' AS table_name, COUNT(*)::int AS cnt FROM public.${t.name}`
    ).join(" UNION ALL ");

    const [countsRes, dbMetaRes, bucketsRes, auditRes] = await Promise.all([
      unionSql ? pool.query(unionSql) : {rows:[]},
      pool.query(`
        SELECT pg_size_pretty(pg_database_size(current_database())) AS db_size,
               split_part(version(), ',', 1) AS pg_version
      `),
      pool.query(`
        SELECT b.id, b.name, b.public AS is_public, COUNT(o.id)::int AS file_count
        FROM storage.buckets b
        LEFT JOIN storage.objects o ON o.bucket_id = b.id
        GROUP BY b.id, b.name, b.public
        ORDER BY b.id ASC
      `),
      rls.has('audit_log') && rls.has('profiles') ? pool.query(`
        SELECT a.id, a.action, a.entity, a.entity_id, a.created_at, a.metadata,
               p.full_name AS actor_name, p.email AS actor_email
        FROM public.audit_log a
        LEFT JOIN public.profiles p ON p.id = a.actor_id
        ORDER BY a.created_at DESC
        LIMIT 15
      `) : {rows:[]},
    ]);

    const countsMap = new Map<string, number>(
      countsRes.rows.map((r: any) => [r.table_name, Number(r.cnt ?? 0)])
    );

    const tableStats = TABLE_METADATA.map((t) => ({
      table: t.name,
      label: t.label,
      count: countsMap.get(t.name) ?? null,
      rlsEnabled: rls.get(t.name) ?? false,
      status: !rls.has(t.name) ? "MISSING" : rls.get(t.name) ? "HEALTHY" : "RLS OFF",
    }));

    const dbSize = dbMetaRes.rows[0]?.db_size || "N/A";
    const pgVersion = dbMetaRes.rows[0]?.pg_version || "PostgreSQL";

    const storageBuckets = bucketsRes.rows.map((b: any) => ({
      id: b.id,
      name: BUCKET_LABELS[b.id] || b.name || b.id,
      isPublic: Boolean(b.is_public),
      fileCount: Number(b.file_count ?? 0),
    }));

    const latencyMs = Date.now() - startTime;
    const totalRows = tableStats.reduce((acc, curr) => acc + (curr.count ?? 0), 0);
    const healthy = tableStats.filter(t=>t.status === 'HEALTHY').length;

    return NextResponse.json({
      success: true,
      health: {
        status: healthy === TABLE_METADATA.length ? "OPERATIONAL" : "NEEDS ATTENTION",
        latencyMs,
        dbSize,
        version: pgVersion,
        totalTables: tableStats.length,
        totalRows,
        rlsEnforced: `${Math.round(100 * healthy / TABLE_METADATA.length)}%`,
      },
      tableStats,
      storageBuckets,
      recentEvents: auditRes.rows || [],
    });
  } catch (err: any) {
    console.error("Database inspection error:", err);
    const status = err.status || 500;
    return NextResponse.json(
      { error: status < 500 ? err.message || "Failed to inspect database state" : "Failed to inspect database state" },
      { status }
    );
  }
}
