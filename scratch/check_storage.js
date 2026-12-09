const { createClient } = require('../scripts/db-config');
async function main() {
  const c=createClient();await c.connect();
  try {
    console.log('Buckets:',(await c.query('SELECT id,name,public FROM storage.buckets')).rows);
    console.log('Policies:',(await c.query("SELECT polname,polcmd,pg_get_expr(polqual,polrelid) AS qual FROM pg_policy WHERE polrelid='storage.objects'::regclass")).rows);
  } finally { await c.end(); }
}
main().catch(console.error);
