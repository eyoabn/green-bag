import {test,expect} from '@playwright/test';

const id='cc4d40a3-f63a-49a8-8aef-f9a8348dba72';
test('public routes, catalog-to-brief and account entry controls fit the viewport',async({page},info)=>{
  test.setTimeout(90_000);
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  const product={id,name:'Retail carton',description:'Custom printed carton for the shop.',category:'Boxes',price:50,is_available:true,is_client_work:false,stock_quantity:20,product_type:'corrugated_box',specs_json:{length_mm:300,width_mm:180,height_mm:220,flute_grade:'B',closure_type:'Tape seal'},images:['/images/photo_3_2026-09-05_00-36-02.jpg']};
  await page.route('**/api/**',r=>{const p=new URL(r.request().url()).pathname;return r.fulfill({json:p==='/api/products'?{success:true,products:[product],totalCount:1}:p===`/api/products/${id}`?{product}:p==='/api/classes'?{classes:[]}:p==='/api/bank-accounts'?{bankAccounts:[]}:p==='/api/settings'?{settings:{}}:{}});});
  await page.emulateMedia({reducedMotion:'reduce'});
  for(const width of info.project.name==='phone'?[320,390]:[768,1024,1440]) {
    await page.setViewportSize({width,height:860});await page.goto('/');
    const escaped=await page.locator('header nav').evaluate(nav=>Array.from(nav.querySelectorAll('button,a')).filter(el=>{const b=el.getBoundingClientRect();return b.width>0&&(b.right>innerWidth+1||b.left < -1);}).map(el=>el.textContent?.trim() || el.getAttribute('aria-label')));
    expect(escaped,`header controls at ${width}px`).toEqual([]);
  }
  for(const path of ['/products',`/products/${id}`,'/learn','/learn/schedule','/checkout','/signup','/login','/forgot-password','/reset-password']) {
    await page.goto(path);await expect(page.locator('main').getByRole('heading').first(),path).toBeVisible();
    if(path===`/products/${id}`) {await expect(page.getByRole('heading',{name:'Retail carton',exact:true}).first()).toBeVisible();const link=page.locator('main a[href*="/design-submission?"]').filter({visible:true}).first();await expect(link).toHaveAttribute('href',/corrugated_box/);}
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),path).toBeTruthy();
    expect(await page.locator('main').evaluate(main=>Array.from(main.querySelectorAll<HTMLElement>('input,select,textarea,form button')).filter(el=>{const b=el.getBoundingClientRect();return b.width>1 && (b.left< -1||b.right>innerWidth+1);}).map(el=>el.id||el.textContent?.trim())),path).toEqual([]);
  }
  expect(errors).toEqual([]);
});

test('signed-out pages preserve the intended destination and protected APIs refuse a guest',async({request})=>{
  for(const path of ['/admin','/teacher','/dashboard/designs?id='+id]) {
    const r=await request.get(path,{maxRedirects:0});expect(r.status()).toBe(307);expect(new URL(r.headers().location,r.url()).searchParams.get('returnTo')).toBe(path);
  }
  for(const path of ['/api/profile','/api/admin/stats','/api/admin/payments','/api/admin/users']) expect((await request.get(path)).status(),path).toBe(401);
});
