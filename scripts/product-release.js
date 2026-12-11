// Upgrade the existing schema, independently of demo seeding. Default is read-only.
const fs = require('node:fs');
const path = require('node:path');
const { createClient } = require('./db-config');

const operations = process.argv.includes('--operations');
const files = [
  '20261208000000_phase1_design_resubmit_rls.sql', '20261208000001_phase3_payment_reference_unique.sql',
  '20261208000002_phase6_product_types.sql', '20261209000000_product_settlements.sql',
  ...(operations ? ['20261211000000_password_recovery_flows.sql', '20261211000001_enrollment_tuition.sql'] : []),
];
const required = ['public.designs.product_type', 'public.orders.payment_reference', 'public.products.product_type', 'public.products.client', 'public.product_payments.verified_at',
  ...(operations ? ['public.enrollments.tuition_amount', 'private.password_recovery_flows.verifier'] : [])];

async function main() {
  const apply = process.argv.includes('--apply'), dry = process.argv.includes('--dry-run');
  if (apply && dry) throw new Error('Choose either --apply or --dry-run.');
  const c = createClient(); await c.connect();
  try {
    await c.query(apply || dry ? 'BEGIN' : 'BEGIN READ ONLY');
    if (apply || dry) {
      await c.query("SET LOCAL lock_timeout = '5s'");
      await c.query("SET LOCAL statement_timeout = '45s'");
      await c.query("SELECT pg_advisory_xact_lock(hashtext('greenwork-product-release'))");
      await c.query('CREATE TABLE IF NOT EXISTS public.product_release_versions(version text PRIMARY KEY,applied_at timestamptz NOT NULL DEFAULT now()); ALTER TABLE public.product_release_versions ENABLE ROW LEVEL SECURITY; REVOKE ALL ON public.product_release_versions FROM PUBLIC,anon,authenticated');
      for (const name of files) {
        if ((await c.query('SELECT 1 FROM public.product_release_versions WHERE version=$1', [name])).rowCount) continue;
        await c.query(fs.readFileSync(path.join(__dirname, '../supabase/migrations', name), 'utf8'));
        await c.query('INSERT INTO public.product_release_versions(version) VALUES($1)', [name]);
        console.log('Validated', name);
      }
    }
    const { rows } = await c.query(`SELECT item, EXISTS(SELECT 1 FROM information_schema.columns
      WHERE table_schema=split_part(item,'.',1) AND table_name=split_part(item,'.',2) AND column_name=split_part(item,'.',3)) AS ready
      FROM unnest($1::text[]) item`, [required]);
    console.table(rows);
    if (rows.some(r => !r.ready)) throw new Error('Required schema is missing.');
    await c.query(dry ? 'ROLLBACK' : 'COMMIT');
    if (apply || dry) console.log(dry ? 'Rehearsal rolled back.' : 'Release committed.');
  } catch (error) { await c.query('ROLLBACK'); throw error; }
  finally { await c.end(); }
}
main().catch(e => { console.error('Database release:', e.code || '', e.message); process.exitCode = 1; });
