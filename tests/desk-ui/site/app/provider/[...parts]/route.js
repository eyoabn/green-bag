// Loopback-only identity/mail fixture for the genuine SSR client, app route handlers and proxy.
// No live credentials, email delivery, or production routes use this service.
import { randomUUID } from 'node:crypto';
const db = globalThis.__deskIdentityFixture ??= { accounts:new Map(),sessions:new Map(),mail:new Map() };
function account(email,password,role='customer',confirmed=false,metadata={}) {
  const user={id:randomUUID(),email,role:'authenticated',aud:'authenticated',user_metadata:metadata,app_metadata:{provider:'email'},created_at:new Date().toISOString()};
  const record={user,password,role,confirmed}; db.accounts.set(email,record);return record;
}
for (const role of ['admin','teacher','inactive','missing']) if (!db.accounts.has(`${role}@fixture.test`)) account(`${role}@fixture.test`,'Desk-test-1234',role,true);
const fail=(status,code,msg)=>Response.json({code,error_code:code,msg,message:msg},{status});
async function handle(req,{params}) {
  const url=new URL(req.url);
  if(!['127.0.0.1','localhost'].includes(url.hostname)) return new Response(null,{status:404});
  const path=(await params).parts.join('/'), token=req.headers.get('authorization')?.replace(/^Bearer /,''), record=db.sessions.get(token);
  const body=req.method==='POST'?await req.json().catch(()=>({})):{};
  if(path==='auth/v1/signup') {
    if (!db.accounts.has(body.email)) {
      const a=account(body.email,body.password,'customer',false,body.data);
      const code=randomUUID(); db.mail.set(body.email,{code, redirect:url.searchParams.get('redirect_to'),id:a.user.id});
    }
    return Response.json(db.accounts.get(body.email).user);
  }
  if(path==='inbox') {const m=db.mail.get(url.searchParams.get('email'));return m?Response.json({link:`${process.env.NEXT_PUBLIC_SITE_URL}/provider/verify?code=${m.code}`}):new Response(null,{status:404});}
  if(path==='verify') {
    for(const [email,m] of db.mail) if (m.code===url.searchParams.get('code')) {db.accounts.get(email).confirmed=true;db.mail.delete(email);return Response.redirect(m.redirect || `${url.origin}/login`,303);}
    return fail(400,'expired','Expired fixture mail');
  }
  if(path==='auth/v1/token') {
    const a=db.accounts.get(body.email);
    if(!a || a.password!==body.password)return fail(400,'invalid_credentials','Invalid login credentials');
    if(!a.confirmed)return fail(400,'email_not_confirmed','Email not confirmed');
    const access=randomUUID();db.sessions.set(access,a);
    return Response.json({access_token:access,refresh_token:randomUUID(),token_type:'bearer',expires_in:3600,user:a.user});
  }
  if(path==='auth/v1/logout'){db.sessions.delete(token);return new Response(null,{status:204});}
  if(!record) return fail(401,'session_not_found','No fixture session');
  if(path==='auth/v1/user')return Response.json(record.user);
  if(path==='rest/v1/profiles') {
    const p={id:record.user.id,full_name:record.user.user_metadata.full_name || record.role,phone:'',avatar_url:'',role:record.role,is_active:record.role!=='inactive'};
    const rows=record.role==='missing' || (url.searchParams.has('id') && url.searchParams.get('id')!==`eq.${p.id}`) ? [] : [p];
    return Response.json(req.headers.get('accept')?.includes('vnd.pgrst.object') ? rows[0] || null : rows);
  }
  return new Response(null,{status:404});
}
export const GET=handle, POST=handle;
