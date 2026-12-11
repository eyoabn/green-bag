// Node 22.13+; use the app's actual read models in one read-only database transaction.
// No account impersonation, seed data, receipt contents or customer information in output.
const assert = require('node:assert/strict');
const { createClient } = require('./db-config');
const { readAdminOverview, readReceiptQueue } = require('../src/utils/operationsRead.ts');

async function main() {
  const db = createClient(); await db.connect();
  try {
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    await db.query("SET LOCAL statement_timeout='10s'");
    const overview = await readAdminOverview(db);
    const all = await readReceiptQueue(db, 'all', 1);
    assert.equal(overview.revenueOverTime.length, 7);
    assert.equal(overview.pendingPayments, all.total);
    assert.equal(overview.pendingOrderPayments, (await readReceiptQueue(db,'order',1)).total);
    assert.equal(overview.pendingEnrollmentPayments, (await readReceiptQueue(db,'enrollment',1)).total);
    console.log('OK Overview, seven-day revenue, all receipts, orders/balances and tuition counts agree.');
    for (const [label,sql] of Object.entries({
      'Order details & timeline': 'SELECT o.payment_reference,h.to_status,i.custom_design_id,b.instructions FROM public.orders o LEFT JOIN public.order_status_history h ON h.order_id=o.id LEFT JOIN public.order_items i ON i.order_id=o.id LEFT JOIN public.bank_accounts b ON b.id=o.bank_account_id',
      'Designs & verified balances': 'SELECT d.product_type,d.specs_json,p.amount FROM public.designs d LEFT JOIN public.product_payments p ON p.order_id=d.linked_order_id',
      'Products': 'SELECT product_type,specs_json,client,stock_quantity FROM public.products',
      'Class roster & attendance': "SELECT s.teacher_id,e.attended,e.tuition_amount FROM public.class_sessions s JOIN public.enrollments e ON e.session_id=s.id WHERE e.status::text IN ('approved','pending_verification','confirmed')",
      'Users, audit & reset queue': 'SELECT p.is_active,a.entity_id,r.handled_by FROM public.profiles p LEFT JOIN public.audit_log a ON a.actor_id=p.id LEFT JOIN public.password_reset_requests r ON r.user_id=p.id',
      'Settings & storage monitor': 'SELECT s.homepage_content,s.studio_config,b.public FROM public.settings s CROSS JOIN storage.buckets b',
    })) { await db.query(`${sql} LIMIT 0`); console.log(`OK ${label}`); }
    console.log(`${overview.unreconciledTuition} older tuition record(s) lack a verified amount or date; excluded from cleared revenue.`);
    await db.query('COMMIT');
  } finally { await db.end(); }
}
main().catch(e => { console.error('Operations read check failed:',e.code || e.message); process.exitCode=1; });
