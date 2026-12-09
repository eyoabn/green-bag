// Upgrade an existing Greenwork/Supabase installation, separately from demo seeding.
const fs = require('node:fs');
const path = require('node:path');
const {createClient} = require('./db-config');
const files = ['20261208000000_phase1_design_resubmit_rls.sql','20261208000001_phase3_payment_reference_unique.sql','20261208000002_phase6_product_types.sql','20261209000000_product_settlements.sql'];
async function main() {
  const c=createClient();await c.connect();
  try {
    if (process.argv.includes('--apply')) {
      await c.query('BEGIN');
      await c.query("SELECT pg_advisory_xact_lock(hashtext('greenwork-product-release'))");
      await c.query(`CREATE TABLE IF NOT EXISTS public.product_release_versions(version text PRIMARY KEY,applied_at timestamptz NOT NULL DEFAULT now()); ALTER TABLE public.product_release_versions ENABLE ROW LEVEL SECURITY; REVOKE ALL ON public.product_release_versions FROM PUBLIC,anon,authenticated`);
      for(const name of files){
        const applied=await c.query('SELECT 1 FROM public.product_release_versions WHERE version=$1',[name]);
        if(applied.rowCount) continue;
        await c.query(fs.readFileSync(path.join(__dirname,'../supabase/migrations',name),'utf8'));
        await c.query('INSERT INTO public.product_release_versions(version) VALUES($1)',[name]);
        console.log('Applied',name);
      }
      await c.query('COMMIT');
    }
    const {rows}=await c.query(`SELECT required AS item, EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name=split_part(required,'.',1) AND column_name=split_part(required,'.',2)) AS ready FROM unnest(ARRAY['designs.product_type','orders.payment_reference','products.product_type','products.client','product_payments.verified_at']) AS required`);
    console.table(rows);
    if(rows.some(r=>!r.ready)) process.exitCode=1;
  } catch(e){await c.query('ROLLBACK').catch(()=>{});throw e;}finally{await c.end();}
}
main().catch(e=>{console.error('Product release:',e.code || '',e.message);process.exitCode=1;});
