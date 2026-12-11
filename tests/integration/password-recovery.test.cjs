// Run the real handlers and SQL against disposable PostgreSQL, with a fixture mail/Auth provider.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { compileFunction } = require('node:vm');
const { PGlite } = require('@electric-sql/pglite');
const ts = require('typescript');

test('recipient-bound recovery', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const query = (sql, args = []) => db.query(sql, args);
  const admin = { id: randomUUID(), email: 'admin@example.test' };
  const buyer = { id: randomUUID(), email: 'buyer@example.test' };
  const pool = { query, connect: async () => ({ query, release() {} }) };
  const modules = new Map(Object.entries({
    '@/utils/db': { pool }, 'next/server': { NextResponse: Response },
    '@/utils/roles': { requireRole: async () => admin, AuthError: class extends Error {} },
    '@/utils/rateLimit': { checkRateLimit: async () => ({ allowed: true }) },
    '@/utils/notifications': { notifyAdmins: async () => {} }, '@/utils/audit': { logAuditEvent: async () => {} },
  }));
  function load(id) {
    if (modules.has(id)) return modules.get(id);
    if (!id.startsWith('@/')) return require(id);
    const file = resolve('src', id.slice(2) + '.ts');
    const js = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
    const out = {}; modules.set(id, out); compileFunction(js, ['require', 'exports'], { filename: file })(load, out);
    return out;
  }
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE SCHEMA auth;
    CREATE TABLE auth.users(id uuid PRIMARY KEY, email text); CREATE TABLE public.profiles(id uuid PRIMARY KEY, email text, full_name text, is_active boolean DEFAULT true);
    CREATE FUNCTION uuid_generate_v4() RETURNS uuid LANGUAGE sql AS 'SELECT gen_random_uuid()';
    CREATE FUNCTION is_admin() RETURNS boolean LANGUAGE sql AS 'SELECT false';`);
  for (const file of ['20261202000001_password_reset_requests.sql', '20261211000000_password_recovery_flows.sql']) {
    await db.exec(readFileSync(resolve('supabase/migrations', file), 'utf8'));
  }
  for (const account of [admin, buyer]) {
    await query('INSERT INTO auth.users VALUES ($1,$2)', [account.id, account.email]);
    await query('INSERT INTO profiles(id,email) VALUES ($1,$2)', [account.id, account.email]);
  }
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://auth.example.test';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'fixture-public-key';
  process.env.NEXT_PUBLIC_SITE_URL = 'https://shop.example.test';
  const inbox = [], updates = [];
  let rejectMail = false, wrongIdentity = false;
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const dest = new URL(url), body = JSON.parse(init.body);
    assert.equal(dest.origin, process.env.NEXT_PUBLIC_SUPABASE_URL);
    assert.equal(init.headers.Cookie, undefined);
    if (dest.pathname.endsWith('/recover')) {
      if (rejectMail) return new Response(null, { status: 429 });
      assert.equal(body.email, buyer.email);
      const link = new URL(dest.searchParams.get('redirect_to'));
      assert.equal(link.origin, process.env.NEXT_PUBLIC_SITE_URL);
      assert.equal(link.pathname, '/reset-password');
      inbox.push({ flow: link.searchParams.get('flow'), code: randomUUID(), challenge: body.code_challenge });
      return Response.json({});
    }
    if (dest.pathname.endsWith('/token')) {
      const item = inbox.find(i => !i.used && i.code === body.auth_code && i.challenge === createHash('sha256').update(body.code_verifier).digest('base64url'));
      if (!item) return new Response(null, { status: 400 });
      item.used = true;
      return Response.json({ access_token: 'fixture-recipient-token', user: wrongIdentity ? admin : buyer });
    }
    assert.equal(dest.pathname, '/auth/v1/user');
    assert.equal(init.headers.Authorization, 'Bearer fixture-recipient-token');
    if (body.password === 'AlreadyUsed') return Response.json({ code: 'same_password' }, { status: 422 });
    updates.push(buyer.id);
    return Response.json(buyer);
  });
  const forgot = load('@/app/api/auth/forgot-password/route').POST;
  const send = load('@/app/api/admin/password-resets/route').POST;
  const reset = load('@/app/api/auth/reset-password/route').POST;
  const request = body => new Request('https://shop.example.test', { method: 'POST', headers: { cookie: 'sb-session=fixture-admin' }, body: JSON.stringify(body) });
  const submit = (item, password = 'DifferentPassword') => reset(request({ flow: item.flow, code: item.code, password }));
  await t.test('request and dispatch resolve one mailbox; failures stay pending and no link goes to the admin', async () => {
    const unknown = await forgot(request({ email: 'unknown@example.test' }));
    const known = await forgot(request({ email: '  BUYER@example.test  ' }));
    assert.deepEqual(await known.json(), await unknown.json());
    const { rows: [row] } = await query('SELECT * FROM password_reset_requests');
    assert.equal(row.user_id, buyer.id);
    const selected = { requestId: row.id };
    assert.equal((await send(request({ ...selected, email: admin.email }))).status, 400);
    rejectMail = true;
    assert.equal((await send(request(selected))).status, 429);
    assert.equal((await query('SELECT status FROM password_reset_requests')).rows[0].status, 'pending');
    rejectMail = false;
    const accepted = await send(request(selected));
    assert.deepEqual(await accepted.json(), { success: true, email: buyer.email });
    assert.equal((await send(request(selected))).status, 409);
    assert.equal(inbox.length, 1);
  });
  await t.test('only the emailed code can update the recipient, even when the browser has an admin cookie', async () => {
    assert.equal((await reset(request({ password: 'DifferentPassword' }))).status, 401);
    const link = inbox.at(-1);
    assert.equal((await submit({ ...link, code: 'incorrect' })).status, 401);
    assert.equal((await submit(link, 'AlreadyUsed')).status, 422);
    assert.equal((await submit({ ...link, code: 'incorrect' })).status, 401);
    const ok = await submit(link);
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.has('set-cookie'), false);
    assert.equal((await submit(link)).status, 401);
    assert.deepEqual(updates, [buyer.id]);
  });
  await t.test('reissued, expired, inactive and wrong-identity exchanges cannot change a password', async () => {
    const issue = async () => { assert.equal((await send(request({ userId: buyer.id }))).status, 200); return inbox.at(-1); };
    const old = await issue(), current = await issue();
    assert.equal((await submit(old)).status, 401);
    await query('UPDATE profiles SET is_active=false WHERE id=$1', [buyer.id]);
    assert.equal((await submit(current)).status, 401);
    await query('UPDATE profiles SET is_active=true WHERE id=$1', [buyer.id]);
    await query("UPDATE private.password_recovery_flows SET expires_at=now()-interval '1 second'");
    assert.equal((await submit(current)).status, 401);
    wrongIdentity = true;
    assert.equal((await submit(await issue())).status, 401);
    assert.deepEqual(updates, [buyer.id]);
  });
});
