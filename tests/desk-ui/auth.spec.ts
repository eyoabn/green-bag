import { test,expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';

test('register, confirm from the test inbox, sign in, refresh and sign out',async({page})=>{
  const email=`student-${randomUUID()}@fixture.test`, password='Desk-test-1234';
  await page.goto('/signup');await page.getByRole('button',{name:'Complete registration'}).click();
  await expect(page.getByLabel('Full name / business name')).toBeFocused();
  await page.getByRole('button',{name:'Academy student'}).click();
  await page.getByLabel('Full name / business name').fill('Fixture Student');await page.getByLabel('Email address').fill(email);await page.getByLabel('Password (8–128 characters)').fill(password);
  await page.getByRole('button',{name:'Complete registration'}).click();await expect(page.getByRole('heading',{name:'Check your email'})).toBeVisible();
  await page.getByRole('link',{name:'Continue to sign in'}).click();await page.getByLabel('Email Address').fill(email);await page.getByLabel('Password',{exact:true}).fill(password);await page.getByRole('button',{name:'Sign In to Portal'}).click();
  await expect(page.getByRole('alert').filter({hasText:'Confirm your email'})).toBeVisible();
  const mail=await (await page.request.get(`/provider/inbox?email=${email}`)).json();await page.goto(mail.link);await expect(page).toHaveURL(/\/login\?.*confirmation=complete/);
  await page.getByLabel('Email Address').fill(email);await page.getByLabel('Password',{exact:true}).fill(password);await page.getByRole('button',{name:'Sign In to Portal'}).click();await expect(page).toHaveURL(/\/dashboard\/classes$/);
  await page.reload();expect((await(await page.request.get('/api/profile')).json()).profile.role).toBe('customer');
  expect((await page.request.get('/api/admin/stats')).status()).toBe(403);await page.goto('/admin');await expect(page).toHaveURL(/\/dashboard$/);
  expect((await page.request.post('/api/auth/logout')).ok()).toBeTruthy();await page.goto('/dashboard');await expect(page).toHaveURL(/\/login\?returnTo=/);
});

test('verified roles land in the right portal; inactive or missing profiles cannot sign in',async({page,request})=>{
  for(const role of ['admin','teacher']) {
    await page.goto('/login');await page.getByLabel('Email Address').fill(`${role}@fixture.test`);await page.getByLabel('Password',{exact:true}).fill('Desk-test-1234');await page.getByRole('button',{name:'Sign In to Portal'}).click();
    await expect(page).toHaveURL(new RegExp(`/${role}$`));expect((await(await page.request.get('/api/profile')).json()).profile.role).toBe(role);await page.request.post('/api/auth/logout');
  }
  for(const [name,status] of [['inactive',403],['missing',503]] as const){const res=await request.post('/api/auth/login',{data:{email:`${name}@fixture.test`,password:'Desk-test-1234'}});expect(res.status()).toBe(status);expect((await request.get('/api/profile')).status()).toBe(401);}
});
