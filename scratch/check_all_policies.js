const { createClient } = require('../scripts/db-config');
async function main() {
  const c = createClient();
  await c.connect();
  try {
    const {rows} = await c.query(`SELECT schemaname,tablename,policyname,permissive,cmd,qual,with_check FROM pg_policies WHERE schemaname IN ('public','storage') ORDER BY schemaname,tablename,policyname`);
    console.log('Total policies:',rows.length);
    for (const policy of rows) console.log(policy);
  } finally { await c.end(); }
}
main().catch(console.error);
