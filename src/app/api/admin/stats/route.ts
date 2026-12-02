import { NextResponse } from "next/server";
import { requireRole } from "@/utils/roles";
import { pool } from "@/utils/db";

export async function GET() {
  try {
    await requireRole(["admin"]);

    const [
      pendingRes,
      orderAggRes,
      enrollRevenueRes,
      dailyOrderRevRes,
      dailyEnrollRevRes,
      upcomingRes,
      newDesignsRes,
      newUsersRes,
      recentActivityRes,
      recentPendingOrdersRes,
    ] = await Promise.all([
      pool.query(`
        SELECT
          (SELECT COUNT(*)::int FROM public.orders WHERE status = 'pending_verification') AS pending_orders,
          (SELECT COUNT(*)::int FROM public.enrollments WHERE status = 'pending_verification') AS pending_enrollments
      `),
      pool.query(`
        SELECT status::text AS status, COUNT(*)::int AS cnt, COALESCE(SUM(total_price), 0)::numeric AS sum_total
        FROM public.orders
        GROUP BY status
      `),
      pool.query(`
        SELECT COALESCE(SUM(cs.price), 0)::numeric AS enrollment_revenue
        FROM public.enrollments e
        JOIN public.class_sessions cs ON cs.id = e.session_id
        WHERE e.status::text IN ('approved', 'confirmed', 'attended')
      `),
      pool.query(`
        SELECT to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day_key,
               COALESCE(SUM(total_price), 0)::numeric AS rev,
               COUNT(*)::int AS cnt
        FROM public.orders
        WHERE status IN ('approved', 'in_production', 'ready', 'completed')
          AND created_at >= (date_trunc('day', NOW() AT TIME ZONE 'UTC') - INTERVAL '6 days')
        GROUP BY 1
      `),
      pool.query(`
        SELECT to_char(e.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day_key,
               COALESCE(SUM(cs.price), 0)::numeric AS rev,
               COUNT(*)::int AS cnt
        FROM public.enrollments e
        JOIN public.class_sessions cs ON cs.id = e.session_id
        WHERE e.status::text IN ('approved', 'confirmed', 'attended')
          AND e.created_at >= (date_trunc('day', NOW() AT TIME ZONE 'UTC') - INTERVAL '6 days')
        GROUP BY 1
      `),
      pool.query(`
        SELECT cs.id, cs.title, cs.type, cs.starts_at, cs.ends_at, cs.status, cs.capacity,
               p.full_name AS teacher_name,
               COUNT(*) OVER()::int AS total_upcoming
        FROM public.class_sessions cs
        LEFT JOIN public.profiles p ON p.id = cs.teacher_id
        WHERE cs.status IN ('scheduled', 'live')
        ORDER BY cs.starts_at ASC
        LIMIT 5
      `),
      pool.query(`
        SELECT COUNT(*)::int AS cnt
        FROM public.designs
        WHERE status::text IN ('new', 'reviewing')
      `),
      pool.query(`
        SELECT COUNT(*)::int AS cnt
        FROM public.profiles
        WHERE created_at >= NOW() - INTERVAL '7 days'
      `),
      pool.query(`
        SELECT a.id, a.actor_id, a.action, a.entity, a.entity_id, a.metadata, a.created_at,
               CASE WHEN p.id IS NOT NULL
                 THEN json_build_object('full_name', p.full_name, 'email', p.email, 'role', p.role)
                 ELSE NULL
               END AS profiles
        FROM public.audit_log a
        LEFT JOIN public.profiles p ON p.id = a.actor_id
        ORDER BY a.created_at DESC
        LIMIT 8
      `),
      pool.query(`
        SELECT o.id, o.order_number, o.total_price, o.created_at,
               CASE WHEN p.id IS NOT NULL
                 THEN json_build_object('full_name', p.full_name, 'phone', p.phone)
                 ELSE NULL
               END AS profiles
        FROM public.orders o
        LEFT JOIN public.profiles p ON p.id = o.buyer_id
        WHERE o.status = 'pending_verification'
        ORDER BY o.created_at DESC
        LIMIT 5
      `),
    ]);

    const pendingOrderPayments = pendingRes.rows[0]?.pending_orders ?? 0;
    const pendingEnrollmentPayments = pendingRes.rows[0]?.pending_enrollments ?? 0;

    const ordersByStatus: Record<string, number> = {
      pending_payment: 0,
      pending_verification: 0,
      approved: 0,
      in_production: 0,
      ready: 0,
      completed: 0,
      rejected: 0,
      cancelled: 0,
    };

    let orderRevenue = 0;
    let totalOrders = 0;
    for (const row of orderAggRes.rows) {
      const st = row.status || "pending_payment";
      const cnt = Number(row.cnt || 0);
      ordersByStatus[st] = cnt;
      totalOrders += cnt;
      if (["approved", "in_production", "ready", "completed"].includes(st)) {
        orderRevenue += Number(row.sum_total || 0);
      }
    }

    const enrollmentRevenue = Number(enrollRevenueRes.rows[0]?.enrollment_revenue || 0);
    const totalRevenue = orderRevenue + enrollmentRevenue;

    // Build strict 7-day UTC timeline
    const revenueMap: Record<
      string,
      { orderRevenue: number; enrollmentRevenue: number; totalRevenue: number; orderCount: number; enrollmentCount: number }
    > = {};
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
      const key = d.toISOString().split("T")[0];
      revenueMap[key] = { orderRevenue: 0, enrollmentRevenue: 0, totalRevenue: 0, orderCount: 0, enrollmentCount: 0 };
    }

    for (const row of dailyOrderRevRes.rows) {
      const bucket = revenueMap[row.day_key];
      if (!bucket) continue;
      const amt = Number(row.rev || 0);
      bucket.orderRevenue += amt;
      bucket.totalRevenue += amt;
      bucket.orderCount += Number(row.cnt || 0);
    }

    for (const row of dailyEnrollRevRes.rows) {
      const bucket = revenueMap[row.day_key];
      if (!bucket) continue;
      const amt = Number(row.rev || 0);
      bucket.enrollmentRevenue += amt;
      bucket.totalRevenue += amt;
      bucket.enrollmentCount += Number(row.cnt || 0);
    }

    const revenueOverTime = Object.keys(revenueMap)
      .sort()
      .map((k) => {
        const dateObj = new Date(k + "T00:00:00Z");
        const formattedDate = dateObj.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
        return {
          date: formattedDate,
          rawDate: k,
          ...revenueMap[k],
        };
      });

    const upcomingSessionsCount = upcomingRes.rows[0]?.total_upcoming ?? 0;
    const upcomingSessionsList = upcomingRes.rows.map((s: any) => ({
      id: s.id,
      title: s.title,
      type: s.type,
      starts_at: s.starts_at,
      ends_at: s.ends_at,
      status: s.status,
      capacity: s.capacity,
      teacher_name: s.teacher_name || "Guild Artisan",
    }));

    return NextResponse.json({
      pendingPayments: pendingOrderPayments + pendingEnrollmentPayments,
      pendingOrderPayments,
      pendingEnrollmentPayments,
      ordersByStatus,
      totalOrders,
      upcomingSessionsCount,
      upcomingSessionsList,
      newDesignsCount: newDesignsRes.rows[0]?.cnt ?? 0,
      orderRevenue,
      enrollmentRevenue,
      totalRevenue,
      revenueOverTime,
      newUsersThisWeek: newUsersRes.rows[0]?.cnt ?? 0,
      recentActivity: recentActivityRes.rows || [],
      recentPendingOrders: recentPendingOrdersRes.rows || [],
    });
  } catch (err: any) {
    console.error("Dashboard stats error:", err);
    const status = err.status || 500;
    return NextResponse.json(
      { error: status < 500 ? err.message || "Failed to load dashboard statistics" : "Failed to load dashboard statistics" },
      { status }
    );
  }
}
