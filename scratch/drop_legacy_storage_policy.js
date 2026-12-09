const { createClient } = require('../scripts/db-config');
async function main() {
  const c=createClient();await c.connect();
  try {
    await c.query('BEGIN');
    await c.query('DROP POLICY IF EXISTS "Public Access" ON storage.objects');
    await c.query('DROP POLICY IF EXISTS "Authenticated and public uploads" ON storage.objects');
    await c.query('COMMIT');
    console.log('Legacy policies removed.');
  } catch(err) { await c.query('ROLLBACK');throw err; } finally { await c.end(); }
}
main().catch(console.error);
