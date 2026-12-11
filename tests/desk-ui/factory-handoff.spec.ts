import { test,expect, type Locator, type Route } from '@playwright/test';
import {createFactory} from '../support/factory.cjs';

async function controlsFit(area:Locator) {
  const clipped=await area.evaluate(root=>Array.from(root.querySelectorAll<HTMLElement>('input:not([type=hidden]),select,button,textarea')).filter(el=>{
    const r=el.getBoundingClientRect();if(r.width<2||r.height<2)return false;
    return r.left < -1 || r.right > innerWidth + 1;
  }).map(el=>el.getAttribute('name') || el.textContent?.trim().slice(0,60)));
  expect(clipped).toEqual([]);
}

test('factory quote, final balance request and allocation reconcile across both desks',async({page:owner,context},info)=>{
  test.setTimeout(120_000);
  if(info.project.name==='phone') await owner.setViewportSize({width:320,height:780});
  const f=await createFactory(),customer=await context.newPage();
  if(info.project.name==='phone')await customer.setViewportSize({width:320,height:780});
  try {
    const design=await f.load('@/utils/orderWorkflow').submitDesign(f.buyer,{title:'Branded carton '+ 'X'.repeat(100),product_type:'corrugated_box',quantity:'500 pcs',specsJson:{customerName:'Fixture buyer',contactPhone:'0911111111',deliveryAddress:'Fixture street',length_mm:300,width_mm:180,height_mm:220,flute_grade:'B',closure_type:'Tape seal'}});
    const id=design.id;let pending=Promise.resolve();
    async function serve(route:Route){
      const request=route.request(),url=new URL(request.url()),path=url.pathname,method=request.method();
      const user=request.frame().page()===customer ? f.person : f.actor;
      const req=Object.assign(new Request(url,{method,headers:await request.allHeaders(),...(method==='GET'?{}:{body:request.postDataBuffer() as BodyInit})}),{nextUrl:url});
      const response:Response=await f.as(user,async()=>{
        if(path==='/api/designs' && method==='GET') {
          const rows=await f.query(`SELECT d.*,jsonb_build_object('full_name',p.full_name,'email',p.email,'phone',p.phone) AS profiles,
            CASE WHEN o.id IS NOT NULL THEN jsonb_build_object('total_price',o.total_price,'product_payments',coalesce((SELECT jsonb_agg(to_jsonb(pay)) FROM product_payments pay WHERE pay.order_id=o.id),'[]')) END AS settlement
            FROM designs d JOIN profiles p ON p.id=d.submitted_by LEFT JOIN orders o ON o.id=d.linked_order_id WHERE $1='admin' OR d.submitted_by=$2`,[user.role,user.id]);
          return Response.json({success:true,designs:rows.rows});
        }
        if(path==='/api/bank-accounts')return f.load('@/app/api/admin/bank-accounts/route').GET(req);
        if(path===`/api/designs/${id}`)return f.load('@/app/api/designs/[id]/route').PATCH(req,{params:Promise.resolve({id})});
        if(path==='/api/upload')return f.load('@/app/api/upload/route').POST(req);
        if(path==='/api/storage/signed-url')return f.load('@/app/api/storage/signed-url/route').GET(req);
        if(path==='/api/admin/payments')return f.load('@/app/api/admin/payments/route').GET(req);
        return Response.json({}, {status:404});
      });
      await route.fulfill({status:response.status,contentType:'application/json',body:await response.text()});
    }
    await context.route('**/api/**',route=>{const task=pending.then(()=>serve(route));pending=task.catch(()=>{});return task;});
    await owner.goto('/factory');const card=owner.locator(`#design-${id}`),accept=card.getByRole('button',{name:'Accept & Send Quote'});
    await accept.click();const price=card.getByLabel(/Confirmed Price to Pay/),deposit=card.getByLabel(/Required Deposit Amount/);
    await expect(price).toBeFocused();await expect(price).toHaveAccessibleDescription(/at least 0.01/);await expect(card.locator('[aria-invalid=true]')).toHaveCount(6);
    await price.fill('25000');await deposit.fill('26000');await accept.click();await expect(deposit).toBeFocused();await expect(deposit).toHaveAccessibleDescription(/cannot exceed/);
    await price.locator('xpath=../../..').screenshot({path:info.outputPath('quote-fields.png'),animations:'disabled'});
    await controlsFit(card);await deposit.fill('10000');await card.getByLabel(/Expected Production Time/).fill('7 working days');await card.getByLabel(/Primary Payment Account/).selectOption(f.bank);await card.getByLabel(/Starting factory/).fill('Prepress');await card.getByLabel(/Target completion date/).fill('2027-01-20');await accept.click();
    await expect(card.getByText('Official Quote',{exact:true})).toBeVisible();await customer.goto(`/buyer-designs?id=${id}`);
    const pdf=(name:string)=>({name,mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.7\nFixture receipt for '+name)});
    await customer.locator('input[type=file]').first().setInputFiles(pdf('deposit.pdf'));await customer.getByPlaceholder(/FT25123456/).fill('DEPOSIT-01');await customer.getByRole('button',{name:'Accept Quote & Send Payment Screenshot'}).click();
    await owner.bringToFront();await owner.evaluate(()=>window.dispatchEvent(new Event('focus')));await card.getByRole('button',{name:'Approve Payment & Start Production'}).click();
    for(const stage of ['Printing & Cutting','Assembly & QC']) await card.getByRole('button',{name:`Advance to ${stage}`,exact:true}).click();
    const ready=card.getByRole('button',{name:'Advance to Ready for Delivery',exact:true});await ready.click();const station=card.getByLabel(/Pickup \/ dispatch location/);await expect(station).toBeFocused();await station.fill('Depot 2');await ready.click();
    await expect(card.getByRole('heading',{name:/Final balance to collect: 15,000 ETB/})).toBeVisible();
    const notification=(await f.query("SELECT link FROM notifications WHERE user_id=$1 AND title='Ready for delivery — final balance requested'",[f.buyer])).rows[0];
    await customer.bringToFront();await customer.goto(notification.link.replace('/dashboard/designs','/buyer-designs'));const balance=customer.getByRole('region',{name:'Payment record'});
    await expect(balance.getByRole('heading')).toHaveText('Final balance due: 15,000 ETB');await balance.getByRole('button',{name:'Send balance receipt'}).click();await expect(balance.getByLabel('Transaction reference')).toBeFocused();await controlsFit(balance);
    expect(await balance.locator('dl').evaluate(el=>getComputedStyle(el).display)).toBe('grid');
    await balance.screenshot({path:info.outputPath('delivery-balance.png'),animations:'disabled'});
    await balance.getByLabel('Transaction reference').fill('FINAL-01');await balance.getByLabel('Transfer screenshot or PDF').setInputFiles(pdf('final.pdf'));await balance.getByRole('button',{name:'Send balance receipt'}).click();await expect(balance.getByRole('status')).toContainText('under review');
    await owner.goto('/review');await expect(owner.getByRole('article')).toContainText('15,000 ETB');await owner.getByRole('button',{name:'Approve settlement'}).click();await expect(owner.getByRole('heading',{name:'Queue is Clear'})).toBeVisible();
    await customer.bringToFront();await customer.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect(balance.getByText(/Paid in full/)).toBeVisible();
    await customer.getByRole('button',{name:/Factory pickup/}).click();await customer.getByRole('button',{name:'Confirm Delivery Preference'}).click();await expect(customer.getByText('Delivery preference saved')).toBeVisible();
    await owner.goto('/factory');await card.getByRole('button',{name:'Advance to Delivered',exact:true}).click();await expect(card.getByText('6. Delivered & Complete')).toBeVisible();
    expect((await f.load('@/utils/operationsRead').readAdminOverview(f.pool)).orderRevenue).toBe(25000);
  } finally {await context.unrouteAll({behavior:'wait'});await f.db.close();}
});
