// Owner, teacher and customer operations with disposable records and real PostgreSQL RPCs.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {createFactory}=require('../support/factory.cjs');

test('catalog, banking, stock sales, academy and administrative requirements',async t=>{
  const f=await createFactory();t.after(()=>f.db.close());
  const {query,load,actor,person,as}=f;
  const teacher={id:randomUUID(),role:'teacher',full_name:'Fixture Instructor'},other={id:randomUUID(),role:'customer',full_name:'Second Customer'};
  await query('INSERT INTO profiles(id,role,full_name) VALUES ($1,$2,$3),($4,$5,$6)',[teacher.id,teacher.role,teacher.full_name,other.id,other.role,other.full_name]);
  const req=(path,method='GET',body)=>{const url=new URL(path,'http://fixture.test');return Object.assign(new Request(url,{method,...(body ? {body:JSON.stringify(body)}:{})}),{nextUrl:url});};
  const call=(user,mod,method,request,id)=>as(user,()=>load(`@/app/api/${mod}/route`)[method](request,{params:Promise.resolve({id,sessionId:id})}));
  const value=async r=>{const data=await r.json();assert.ok(r.ok,JSON.stringify(data));return data;};
  const upload=async(user,bucket,filename)=>{const url=new URL('http://fixture.test/api/upload'),form=new FormData();form.set('bucket',bucket);form.set('file',new File([`%PDF-1.7\nFixture document ${filename}`],filename,{type:'application/pdf'}));const r=await call(user,'upload','POST',Object.assign(new Request(url,{method:'POST',body:form}),{nextUrl:url}));return r;};

  await t.test('private design upload, owner/staff preview and unrelated customer isolation',async()=>{
    const doc=await value(await upload(person,'designs','fixture.pdf'));assert.match(doc.filePath,new RegExp(`^${person.id}/`));assert.ok(doc.signedUrl);
    const preview=()=>req(`/api/storage/signed-url?bucket=designs&path=${encodeURIComponent(doc.filePath)}`);
    assert.ok((await value(await call(person,'storage/signed-url','GET',preview()))).signedUrl);
    assert.ok((await value(await call(actor,'storage/signed-url','GET',preview()))).signedUrl);
    assert.equal((await call(other,'storage/signed-url','GET',preview())).status,403);
    assert.equal((await upload(actor,'product-images','not-an-image.pdf')).status,400);
  });

  await t.test('a staff stock order preserves its price, stock count, cleared money and customer history',async()=>{
    const bank=(await value(await call(actor,'admin/bank-accounts','POST',req('/','POST',{bank_name:'Fixture bank',account_name:'Fixture factory',account_number:'TEST12345'})))).account;
    const edited=await value(await call(actor,'admin/bank-accounts','PATCH',req('/','PATCH',{id:bank.id,instructions:'Include order reference.'})));assert.equal(edited.account.instructions,'Include order reference.');
    const product=(await value(await call(actor,'products','POST',req('/','POST',{name:'Standard kraft bag',price:25.50,images:['/images/workshop-banner.webp'],stock_quantity:20})))).product;
    const detail=await value(await call(person,'products/[id]','GET',req('/'),product.id));assert.equal(detail.product.name,'Standard kraft bag');
    const stock={buyerId:person.id,items:[{productId:product.id,quantity:4}],bankAccountId:bank.id,deliveryAddress:'Fixture street',phone:'0912345678'};
    const order=(await value(await call(actor,'orders','POST',req('/','POST',stock)))).order;assert.equal(order.total_price,102);assert.equal((await query('SELECT stock_quantity FROM products WHERE id=$1',[product.id])).rows[0].stock_quantity,16);
    const proof=await value(await upload(person,'payment-proofs','stock.pdf'));
    const patch=(user,body)=>call(user,'orders','PATCH',req('/','PATCH',{orderId:order.id,...body}));
    await value(await patch(person,{action:'upload_proof',paymentProofPath:proof.filePath}));assert.equal((await load('@/utils/operationsRead').readReceiptQueue(f.pool,'order',1)).items[0].amount,102);
    await value(await patch(actor,{action:'approve',expectedProofPath:proof.filePath}));
    for(const status of ['in_production','ready','completed']) await value(await patch(actor,{status}));
    assert.equal((await load('@/utils/operationsRead').readAdminOverview(f.pool)).orderRevenue,102);
    assert.equal((await value(await call(actor,'products','DELETE',req('/?id='+product.id,'DELETE')))).softDeleted,true);
    assert.equal((await call(person,'products/[id]','GET',req('/'),product.id)).status,404);
    assert.equal((await value(await call(actor,'admin/bank-accounts','DELETE',req('/?id='+bank.id,'DELETE')))).deactivated,true);
    const accounts=(await value(await call(person,'admin/bank-accounts','GET',req('/')))).accounts;assert.ok(!accounts.some(a=>a.id===bank.id));
    assert.ok((await query('SELECT 1 FROM order_status_history WHERE order_id=$1 AND to_status=$2',[order.id,'completed'])).rowCount);
  });

  await t.test('published classes, capacity, tuition decisions, attendance and live room entry',async()=>{
    process.env.LIVEKIT_API_KEY='fixture-key';process.env.LIVEKIT_API_SECRET='disposable-fixture-signing-secret-only-123456';process.env.LIVEKIT_URL='ws://127.0.0.1:1';
    for(const type of ['in_person','live']){
      const session=(await value(await call(actor,'classes','POST',req('/','POST',{title:'Test '+type,type,teacher_id:teacher.id,starts_at:new Date(Date.now()+86400000).toISOString(),capacity:1,price:350,location:'Test studio'})))).session;
      const schedule=(await value(await call(person,'classes','GET',req('/?upcoming=true')))).classes;assert.ok(schedule.some(s=>s.id===session.id));
      const proof=await value(await upload(person,'payment-proofs',`${type}.pdf`));
      const book=(u,path)=>call(u,'enrollments','POST',req('/','POST',{sessionId:session.id,paymentProofPath:path}));
      const booking=(await value(await book(person,proof.filePath))).enrollment;assert.equal(booking.status,'pending_verification');
      const otherProof=await value(await upload(other,'payment-proofs','other.pdf'));assert.match((await(await book(other,otherProof.filePath)).json()).error,/full/);
      const token=()=>call(person,'live/[sessionId]/token','POST',req('/','POST'),session.id);
      assert.equal((await token()).status,type==='live'?403:400);
      await value(await call(actor,'enrollments','PATCH',req('/','PATCH',{enrollmentId:booking.id,action:'approve',expectedProofPath:proof.filePath})));
      await value(await call(teacher,'enrollments','PATCH',req('/','PATCH',{enrollmentId:booking.id,action:'attendance',attended:true})));
      const roster=(await value(await call(teacher,'classes/[id]','GET',req('/'),session.id))).session;assert.equal(roster.enrollments[0].attended,true);assert.equal(roster.spotsLeft,0);
      const mine=(await value(await call(person,'enrollments','GET',req('/?scope=mine')))).enrollments;assert.ok(mine.some(e=>e.id===booking.id && e.status==='approved' && Number(e.class_sessions.price)===350));
      if(type==='live'){
        assert.equal((await token()).status,403);await query("UPDATE class_sessions SET starts_at=now()+interval '5 minutes' WHERE id=$1",[session.id]);
        const student=await value(await token()),host=await value(await call(teacher,'live/[sessionId]/token','POST',req('/','POST'),session.id));
        const {TokenVerifier}=require('livekit-server-sdk');const verifier=new TokenVerifier(process.env.LIVEKIT_API_KEY,process.env.LIVEKIT_API_SECRET);
        const claims=await verifier.verify(student.token);assert.equal(claims.sub,person.id);assert.equal(claims.video.canPublish,false);assert.equal(claims.video.room,session.livekit_room_name);
        assert.equal((await verifier.verify(host.token)).video.roomAdmin,true);
      }
      const cancelled=await value(await call(actor,'classes/[id]','DELETE',req('/','DELETE'),session.id));assert.equal(cancelled.cancelled,true);if(type==='live')assert.equal((await token()).status,403);
    }
  });

  await t.test('CMS settings persist and the owner can find the recorded change in the audit log',async()=>{
    await f.db.exec("CREATE TABLE settings(id text PRIMARY KEY,company_name text,contact_phone text,contact_email text,address text,social_links jsonb,tax_id text,settlement_days integer,homepage_content jsonb,studio_config jsonb,updated_at timestamptz)");
    const handler=load('@/app/api/admin/settings/route');const settings={company_name:'Fixture factory',contact_phone:'0911111111',contact_email:'office@fixture.test',address:'Studio 2',homepage_content:{hero_headline:'Factory pickup',announcement_visible:true}};
    const saved=await value(await handler.PATCH(req('/','PATCH',settings)));assert.equal(saved.settings.company_name,settings.company_name);
    assert.equal((await value(await handler.GET())).settings.homepage_content.hero_headline,'Factory pickup');
    const audit=await value(await call(actor,'admin/audit','GET',req('/?action=UPDATE_FACTORY_SETTINGS')));assert.ok(audit.logs.some(row=>row.actor_id===actor.id));
  });

  await t.test('staff administration preserves financial history and deactivates a balance-only bank',async()=>{
    const users='admin/users', member=randomUUID();await query("INSERT INTO profiles(id,role,is_active) VALUES($1,'customer',true)",[member]);
    const edit=(userId,body)=>call(actor,users,'PATCH',req('/','PATCH',{userId,...body}));
    assert.equal((await value(await edit(member,{role:'teacher'}))).user.role,'teacher');assert.equal((await value(await edit(member,{is_active:false}))).user.is_active,false);
    assert.equal((await edit(actor.id,{role:'customer'})).status,403);
    assert.equal((await call(actor,users,'DELETE',req('/?userId='+person.id,'DELETE'))).status,409);
    const bank=(await value(await call(actor,'admin/bank-accounts','POST',req('/','POST',{bank_name:'Balance-only',account_name:'Fixture',account_number:'B123'})))).account;
    await query("UPDATE product_payments SET bank_account_id=$1 WHERE kind='full'",[bank.id]);
    assert.equal((await value(await call(actor,'admin/bank-accounts','DELETE',req('/?id='+bank.id,'DELETE')))).deactivated,true);
  });

  await t.test('shipped row policies give two buyers separate records and an owner an operations-wide view',async()=>{
    const sql=require('node:fs').readFileSync('supabase/migrations/20261202000000_security_hardening_v2.sql','utf8');
    await f.db.exec(`CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('fixture.subject',true),'')::uuid $$;
      CREATE OR REPLACE FUNCTION public.is_active_user() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND is_active) $$;
      CREATE OR REPLACE FUNCTION public.is_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND is_active AND role='admin') $$;
      GRANT USAGE ON SCHEMA auth TO authenticated; GRANT SELECT ON public.class_sessions TO authenticated;`);
    for(const [table,policy] of [['orders','orders_select'],['designs','designs_select'],['enrollments','enrollments_select'],['notifications','notifications_select']]) {
      const start=sql.indexOf(`CREATE POLICY "${policy}"`);assert.ok(start>=0);await f.db.exec(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY; GRANT SELECT ON public.${table} TO authenticated;`+sql.slice(start,sql.indexOf(';',start)+1));
    }
    await query("INSERT INTO orders(buyer_id,total_price,status) VALUES($1,12,'pending_payment')",[other.id]);
    for(const buyer of [person,other]) await query("INSERT INTO designs(submitted_by,title,status) VALUES($1,'Fixture','new')",[buyer.id]);
    async function visible(user){await query('BEGIN');try{await query("SELECT set_config('fixture.subject',$1,true)",[user.id]);await query('SET LOCAL ROLE authenticated');const {rows:[r]}=await query('SELECT (SELECT count(*)::int FROM orders) o,(SELECT count(*)::int FROM designs) d,(SELECT count(*)::int FROM product_payments) p,(SELECT count(*)::int FROM enrollments) e');return r;}finally{await query('ROLLBACK');}}
    assert.deepEqual(await visible(person),{o:1,d:1,p:1,e:2});assert.deepEqual(await visible(other),{o:1,d:1,p:0,e:0});assert.deepEqual(await visible(actor),{o:2,d:2,p:1,e:2});
  });
});
