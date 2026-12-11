// Real PostgreSQL queries and application transitions, in memory. Never loads the project's .env.
const assert = require('node:assert/strict');
const {AsyncLocalStorage} = require('node:async_hooks');
const { randomUUID } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { compileFunction } = require('node:vm');
const { PGlite } = require('@electric-sql/pglite');
const ts = require('typescript');

async function createFactory() {
  const db = new PGlite();
  const admin=randomUUID(), buyer=randomUUID(), bank=randomUUID();
  const query=async(sql,args=[])=>{const r=await db.query(sql,args);return {...r,rowCount:/^\s*SELECT/i.test(sql)?r.rows.length:r.affectedRows};};
  const pool={query,connect:async()=>({query,release(){}})};
  const actor={id:admin,role:'admin',full_name:'Factory owner'}, person={id:buyer,role:'customer',full_name:'Fixture buyer'},session=new AsyncLocalStorage();
  class AuthError extends Error { constructor(message,status){super(message);this.status=status;} }
  const who=()=>session.getStore() || actor;
  const storage={from:bucket=>({upload:async(path,bytes)=>{await query('INSERT INTO storage.objects(bucket_id,name,bytes) VALUES ($1,$2,$3)',[bucket,path,bytes]);return {error:null};},createSignedUrl:async(path,ttl)=>({data:{signedUrl:`/fixture-files/${bucket}/${path}?ttl=${ttl}`},error:null}),getPublicUrl:path=>({data:{publicUrl:`/fixture-files/${bucket}/${path}`}})})};
  const cache=new Map(Object.entries({'@/utils/db':{pool},'@/utils/roles':{AuthError,requireUser:async()=>who(),requireRole:async roles=>{if(!roles.includes(who().role))throw new AuthError('Role required',403);return who();}},'@/utils/supabase/server':{createClient:async()=>({auth:{getUser:async()=>({data:{user:who()}})},storage,rpc:async(name,args)=>{assert.equal(name,'create_enrollment');try{return {data:(await query('SELECT public.create_enrollment($1,$2,$3) AS result',[args.p_session_id,args.p_student_id,args.p_payment_proof_path])).rows[0].result,error:null};}catch(e){return {data:null,error:e};}}})},'@/utils/rateLimit':{checkRateLimit:async()=>({allowed:true})},'next/cache':{revalidatePath:()=>{}},'next/server':{NextResponse:Response}}));
  function load(id){
    if(cache.has(id))return cache.get(id);
    if(!id.startsWith('@/'))return require(id);
    const file=resolve('src',id.slice(2)+'.ts');
    const js=ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
    const out={};cache.set(id,out);compileFunction(js,['require','exports'],{filename:file})(load,out);return out;
  }
  try {
    await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE SCHEMA auth; CREATE SCHEMA storage;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS 'SELECT NULL::uuid'; CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS 'SELECT NULL::text'; CREATE FUNCTION is_active_user() RETURNS boolean LANGUAGE sql AS 'SELECT true'; CREATE FUNCTION is_admin() RETURNS boolean LANGUAGE sql AS 'SELECT false';
      CREATE TYPE order_status AS ENUM ('pending_payment','pending_verification','approved','in_production','ready','completed','delivered','rejected','cancelled'); CREATE SEQUENCE order_number_seq;
      CREATE TYPE user_role AS ENUM ('customer','teacher','admin');
      CREATE TABLE profiles(id uuid PRIMARY KEY,full_name text,email text,phone text,avatar_url text,role user_role,is_active boolean DEFAULT true,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now());
      CREATE TABLE bank_accounts(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),bank_name text,account_name text,account_number text,instructions text,is_active boolean,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now());
      CREATE TABLE products(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),name text,description text,price numeric,category text,stock_quantity integer,is_available boolean,is_featured boolean,is_client_work boolean DEFAULT false,images text[],image_urls text[],is_deleted boolean DEFAULT false,deleted_at timestamptz,created_at timestamptz,updated_at timestamptz);
      CREATE TABLE orders(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_number text,buyer_id uuid,total_price numeric,bank_account_id uuid,delivery_address text,phone text,notes text,status order_status,payment_proof_path text,verified_by uuid,verified_at timestamptz,rejection_reason text,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now());
      CREATE TABLE designs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),submitted_by uuid,title text,file_path text,description text,quantity text,dimensions text,gsm integer,handle_type text,print_finish text,urgency text,status text,quoted_price numeric,admin_reply text,linked_order_id uuid REFERENCES orders(id),specs_json jsonb DEFAULT '{}',created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now());
      CREATE TABLE order_items(order_id uuid,product_id uuid,custom_design_id uuid,quantity integer,unit_price_snapshot numeric); CREATE TABLE order_status_history(order_id uuid,from_status text,to_status text,changed_by uuid,note text);
      CREATE TYPE enrollment_status AS ENUM ('pending_verification','approved','rejected','cancelled','confirmed');
      CREATE TABLE enrollments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),student_id uuid,session_id uuid,status enrollment_status,payment_proof_path text,rejection_reason text,verified_by uuid,verified_at timestamptz,attended boolean DEFAULT false,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now(),UNIQUE(session_id,student_id)); CREATE TABLE class_sessions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),title text,type text,starts_at timestamptz,ends_at timestamptz,capacity integer,price numeric,teacher_id uuid,status text,description text,location text,livekit_room_name text,recording_notes text,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now(),ended_at timestamptz);
      CREATE TABLE notifications(id serial,user_id uuid,title text,body text,link text); CREATE TABLE audit_log(id serial,actor_id uuid,action text,entity text,entity_id text,metadata jsonb,created_at timestamptz DEFAULT now());
      CREATE TABLE storage.objects(bucket_id text,name text,bytes bytea,PRIMARY KEY(bucket_id,name));`);
    // Install the actual stock-order and enrollment RPC bodies used on the connected project.
    const hardening=readFileSync(resolve('supabase/migrations/20261202000000_security_hardening_v2.sql'),'utf8');
    for(const name of ['create_order_atomic','create_enrollment']) {
      const start=hardening.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`),end=hardening.indexOf('$fn$;',start);
      assert.ok(start>=0 && end>start, `Missing ${name} definition`);await db.exec(hardening.slice(start,end+6));
    }
    for(const f of ['20261208000000_phase1_design_resubmit_rls.sql','20261208000001_phase3_payment_reference_unique.sql','20261208000002_phase6_product_types.sql','20261209000000_product_settlements.sql','20261211000001_enrollment_tuition.sql'])await db.exec(readFileSync(resolve('supabase/migrations',f),'utf8'));
    await query("INSERT INTO profiles(id,role,full_name) VALUES ($1,'admin','Factory owner'),($2,'customer','Fixture buyer')",[admin,buyer]);
    await query("INSERT INTO bank_accounts(id,bank_name,account_name,account_number,instructions,is_active) VALUES ($1,'Test bank','Test factory','SAMPLE','Test only',true)",[bank]);
    return {db,pool,query,actor,person,admin,buyer,bank,load,as:(user,fn)=>session.run(user,fn)};
  } catch(e){await db.close();throw e;}
}

async function exerciseFactory(t) {
  const {db,pool,query,actor,admin,buyer,bank,load}=await createFactory();
  try {
    const {submitDesign,executeDesignTransition}=load('@/utils/orderWorkflow');
    const collection=load('@/app/api/orders/route'),detail=load('@/app/api/orders/[id]/route'),stats=load('@/app/api/admin/stats/route');
    const readReceiptQueue=(...args)=>load('@/utils/operationsRead').readReceiptQueue(pool,...args);
    const brief={title:'Carton run',product_type:'corrugated_box',quantity:'500 pcs',dimensions:'320 × 240 × 120 mm',specsJson:{customerName:'Fixture buyer',contactPhone:'0900000000',deliveryAddress:'Test collection',length_mm:320,width_mm:240,height_mm:120,flute_grade:'B',closure_type:'Tape seal'}};
    const design=await submitDesign(buyer,brief);
    const run=(role,action,payload={})=>executeDesignTransition({designId:design.id,actorId:role==='admin'?admin:buyer,actorRole:role,action,payload});
    const request=body=>new Request('http://local.test',{method:'PATCH',body:JSON.stringify(body)});
    const cash=async()=>{const r=await stats.GET();assert.equal(r.status,200);return (await r.json()).orderRevenue};
    const receipt=async(ref)=>{const path=`${buyer}/${ref}.png`;await query("INSERT INTO storage.objects VALUES ('payment-proofs',$1)",[path]);return {payment_proof_url:path,payment_ref:ref,bank_account_id:bank};};
    assert.equal(design.status,'new');
    assert.equal((await query('SELECT user_id FROM notifications')).rows[0].user_id,admin);
    await run('admin','decline_design',{reason:'Please revise the width'});
    const revised=await run('customer','resubmit',{...brief,specsJson:{...brief.specsJson,width_mm:260}});
    assert.equal(revised.design.specs_json.width_mm,260);assert.equal(revised.design.status,'new');
    const quote=await run('admin','accept_and_quote',{quoted_price:25000,deposit_amount:10000,expected_production_time:'7 days',location:'Adama prepress',expected_date:'2027-01-12',bank_account_id:bank});
    assert.equal(quote.design.specs_json.designated_bank.id,bank);
    await assert.rejects(run('admin','verify_payment'),/accept the quote/);
    const deposited=await run('customer','accept_and_submit_payment',await receipt('first'));
    const id=deposited.order.id;
    assert.equal(deposited.order.status,'pending_verification');assert.equal(await cash(),0);
    const deposits=await readReceiptQueue('order',1); assert.equal(deposits.items[0].kind,'Design deposit');assert.equal(deposits.items[0].amount,10000);
    const rejection=await detail.PATCH(request({action:'reject',rejectionReason:'Amount not readable'}),{params:Promise.resolve({id})});
    assert.equal(rejection.status,200);assert.equal((await rejection.json()).order.status,'rejected');
    await run('customer','submit_payment',await receipt('second'));
    const approved=await collection.PATCH(request({orderId:id,action:'approve'}));assert.equal(approved.status,200);assert.equal((await approved.json()).order.status,'in_production');
    assert.equal(await cash(),10000);
    const state=(await query('SELECT specs_json FROM designs WHERE id=$1',[design.id])).rows[0].specs_json;
    assert.equal(state.payment_verified,true);assert.equal(state.production_stage,'plate_engraving');assert.equal(state.current_location,'Adama prepress');
    await assert.rejects(run('admin','verify_payment'),/already been verified/);
    await assert.rejects(run('admin','advance_stage',{stage:'ready_for_delivery'}),/one step/);
    const changed=await run('admin','update_tracking',{location:'Adama tooling',expected_date:'2027-01-14',note:'Tooling rescheduled'});
    assert.equal(changed.design.specs_json.production_stage,'plate_engraving');assert.equal(changed.design.specs_json.expected_date,'2027-01-14');
    for (const stage of ['printing_and_cutting','assembly_and_qc','ready_for_delivery']) await run('admin','advance_stage',{stage,location:'Adama finishing',expected_date:'2027-01-13'});
    const readyNotice = (await query("SELECT body,link FROM notifications WHERE user_id=$1 AND title='Ready for delivery — final balance requested'",[buyer])).rows;
    assert.equal(readyNotice.length,1);assert.match(readyNotice[0].body,/15,000 ETB/);assert.equal(readyNotice[0].link,`/dashboard/designs?id=${design.id}#settlement-${design.id}`);
    await assert.rejects(run('admin','advance_stage',{stage:'ready_for_delivery',location:'Depot'}),/already/);
    await run('admin','correct_stage',{stage:'assembly_and_qc',reason:'Recheck the finish'});
    await run('admin','mark_finished',{location:'Depot'});
    assert.equal((await query("SELECT count(*)::int n FROM notifications WHERE user_id=$1 AND title='Ready for delivery — final balance requested'",[buyer])).rows[0].n,1);
    assert.equal(await cash(),10000);
    await run('customer','confirm_delivery',{delivery_option:'pickup'});
    const delivered=await run('admin','advance_stage',{stage:'delivered'});assert.equal(delivered.order.status,'delivered');assert.equal(await cash(),10000);
    assert.ok(delivered.design.specs_json.stage_history.some(s=>s.location==='Adama finishing'&&s.expected_date==='2027-01-13'&&s.changed_at));
    await run('customer','submit_balance',await receipt('balance1'));
    const balances=await readReceiptQueue('all',1);assert.equal(balances.items[0].kind,'Design balance');assert.equal(balances.items[0].amount,15000);
    await run('admin','reject_balance',{reason:'Please upload clearer copy'});
    await run('customer','submit_balance',await receipt('balance2'));
    await run('admin','verify_balance');assert.equal(await cash(),25000);
    assert.equal((await query('SELECT count(*)::int n FROM product_payments')).rows[0].n,2);
    assert.ok((await query('SELECT body FROM notifications WHERE user_id=$1',[buyer])).rows.some(n=>n.body.includes('Amount not readable')));
    assert.equal(delivered.design.specs_json.delivery_preference.address,'Depot');
    await t.test('ready does not solicit another transfer for a paid, pending-review or unreconciled job',async()=>{
      for(const scenario of ['paid','review','legacy']) {
        const order=(await query("INSERT INTO orders(buyer_id,total_price,status) VALUES($1,500,'in_production') RETURNING id",[buyer])).rows[0];
        const spec={payment_verified:true,production_stage:'assembly_and_qc',...(scenario==='review'?{balance_receipt:{status:'pending',amount:300}}:{})};
        const job=(await query("INSERT INTO designs(submitted_by,title,status,linked_order_id,specs_json) VALUES($1,$2,'accepted',$3,$4) RETURNING id",[buyer,scenario,order.id,JSON.stringify(spec)])).rows[0];
        if(scenario!=='legacy') await query("INSERT INTO product_payments(order_id,kind,amount,proof_path) VALUES($1,'deposit',$2,'recorded')",[order.id,scenario==='paid'?500:200]);
        const res=await executeDesignTransition({designId:job.id,actorId:admin,actorRole:'admin',action:'advance_stage',payload:{stage:'ready_for_delivery',location:'Depot'}});
        assert.equal(res.design.specs_json.delivery_balance_request,undefined);assert.equal(res.notifications.length,1);
        if(scenario==='review')assert.match(res.notifications[0].body,/under review/);
        if(scenario==='paid')assert.match(res.notifications[0].body,/Paid in full/);
        // Clear the fixture's pre-existing pending item for subsequent queue checks.
        await query('UPDATE designs SET specs_json=specs_json - $2::text WHERE id=$1',[job.id,'balance_receipt']);
      }
    });
    await t.test('tuition review reconciles the queue, booked price, customer notification, and remaining seats',async()=>{
      const {decideEnrollmentPayment,replaceEnrollmentReceipt}=load('@/utils/enrollmentSettlement');
      const api=load('@/app/api/enrollments/route');
      const classId=randomUUID(), teacher=randomUUID(), other=randomUUID();
      await query("INSERT INTO class_sessions(id,title,type,teacher_id,price,capacity,status,starts_at) VALUES($1,'Studio','in_person',$2,350,1,'scheduled',now()+interval '2 days')",[classId,teacher]);
      const {rows:[booking]}=await query("INSERT INTO enrollments(student_id,session_id,status) VALUES($1,$2,'pending_verification') RETURNING *",[buyer,classId]);
      await query('UPDATE class_sessions SET price=900 WHERE id=$1',[classId]);
      const desk=await readReceiptQueue('enrollment',999,1);assert.equal(desk.page,1);assert.equal(desk.items[0].amount,350);
      assert.equal(desk.items[0].paymentProofPath,null);assert.equal((await(await stats.GET()).json()).pendingPayments,desk.total);
      await assert.rejects(decideEnrollmentPayment(booking.id,actor,true,'',null),/uploaded payment receipt/);
      await decideEnrollmentPayment(booking.id,actor,false,'Please attach a clear image',null);
      const path=(await receipt('tuition')).payment_proof_url;
      const rival=(await query("INSERT INTO enrollments(student_id,session_id,status) VALUES($1,$2,'pending_verification') RETURNING id",[other,classId])).rows[0];
      await assert.rejects(replaceEnrollmentReceipt(booking.id,buyer,path),/now full/);
      await query("UPDATE enrollments SET status='cancelled' WHERE id=$1",[rival.id]);
      await replaceEnrollmentReceipt(booking.id,buyer,path);
      await assert.rejects(decideEnrollmentPayment(booking.id,actor,true,'','old-file'),/replaced/);
      await assert.rejects(decideEnrollmentPayment(booking.id,{id:other,role:'teacher'},true,'',path),/cannot review/);
      const approved=await api.PATCH(request({enrollmentId:booking.id,action:'approve',expectedProofPath:path}));assert.equal(approved.status,200);
      await assert.rejects(decideEnrollmentPayment(booking.id,actor,false,'Late rejection',path),/already been reviewed/);
      const overview=await(await stats.GET()).json();assert.equal(overview.pendingPayments,0);assert.equal(overview.enrollmentRevenue,350);
      const empty=await readReceiptQueue('all',1);assert.deepEqual(empty.items,[]);assert.equal(empty.orders+empty.enrollments,overview.pendingPayments);
      assert.ok((await query('SELECT body FROM notifications WHERE user_id=$1',[buyer])).rows.some(n=>n.body.includes('confirmed')));
    });
    await t.test('catalog preserves a showcase restriction, client and product type on create/edit/filter',async()=>{
      const catalog=load('@/app/api/products/route');
      const create=await catalog.POST(request({name:'Client mailer',price:50,product_type:'corrugated_box',specs_json:{flute_grade:'B',closure_type:'Tape seal'},images:['/images/sample.jpg'],is_client_work:true,client:'Demo coffee'}));
      assert.equal(create.status,200);const first=(await create.json()).product;assert.equal(first.is_client_work,true);
      const edit=await catalog.PATCH(request({id:first.id,name:'Updated client mailer',client:'New demo brand',is_client_work:true}));
      assert.equal(edit.status,200);assert.equal((await edit.json()).product.client,'New demo brand');
      const read=async(type)=>{const url=new URL('http://local.test/api/products?productType='+type);return (await catalog.GET({url:url.href,nextUrl:url})).json();};
      assert.equal((await read('safety_box')).totalCount,0);
      const mailers=await read('corrugated_box');assert.equal(mailers.totalCount,1);assert.equal(mailers.products[0].is_client_work,true);
    });
  } finally {await db.close();}
}
module.exports={createFactory,exerciseFactory};
