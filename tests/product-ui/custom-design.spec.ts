import { test, expect } from "@playwright/test";

test.beforeEach(async ({context}) => {
  // Browser contract test: no Supabase, bank or customer data needed. SQL and role handoffs run in test:products.
  await context.route("**/*", route => {
    const u=new URL(route.request().url());
    if(u.hostname!=="127.0.0.1") return route.abort();
    if(u.pathname==="/api/profile") return route.fulfill({json:{profile:{id:"87ca4147-fb1b-41ac-8d3a-b09643618856",fullName:"Demo customer",email:"demo@example.test",phone:"0900000000",role:"customer"}}});
    if(u.pathname==="/api/designs" && route.request().method()==="POST") return route.fulfill({status:201,json:{success:true,design:{id:"8723e1e8-f7a4-47bc-a98c-f57ea3599582"}}});
    if(u.pathname.startsWith("/api/")) return route.fulfill({json:{}});
    return route.continue();
  });
});

test("the three structures have distinct proofs; the safety brief retains its real quantity through submission",async({page},info)=>{
  await page.goto("/design-submission");
  const preview=(type:string)=>page.locator(`figure[data-product-preview=${type}]:visible`).first();
  await expect(preview("paper_bag")).toBeVisible();
  await page.getByRole("button",{name:"Corrugated Boxes",exact:true}).click();
  await page.getByLabel("Length (mm)").fill("600");
  await page.getByLabel("Closure Type").selectOption("Tape seal");
  await expect(preview("corrugated_box")).toContainText("600 × 240 × 120 mm");
  await preview("corrugated_box").getByRole("button",{name:"Top view"}).click();
  await expect(preview("corrugated_box").getByRole("img")).toHaveAccessibleName(/top view/);
  await page.getByRole("button",{name:"Safety Boxes",exact:true}).click();
  await page.getByLabel("Fixed Capacity").selectOption("10L");
  await page.getByLabel("Fixed Quantity").selectOption("2500");
  await expect(preview("safety_box")).toContainText("2,500 units");
  await expect(page.getByText("Factory quote required",{exact:true})).toBeVisible();
  await expect(page.locator('form input[type=file]')).toHaveCount(0);
  await page.reload();
  await expect(page.getByLabel("Fixed Quantity")).toHaveValue("2500");
  await expect(page.getByLabel("Fixed Capacity")).toHaveValue("10L");
  await page.getByPlaceholder(/Rare Specialty Coffee/).fill("Clinic packaging brief");
  await page.getByPlaceholder(/Factory Collection/).fill("Demo facility pickup");
  const submitted=page.waitForRequest(r=>new URL(r.url()).pathname==="/api/designs"&&r.method()==="POST");
  if(info.project.name==="phone") await page.getByRole("button",{name:"Submit Quote",exact:true}).click();
  else await page.locator("#factory-design-brief button[type=submit]").click();
  const body=(await submitted).postDataJSON();
  expect(body).toMatchObject({product_type:"safety_box",quantity:"2500 pcs",specsJson:{fixed_quantity:2500,capacity:"10L",pricing_mode:"factory_quote"}});
  expect(body.specsJson).not.toHaveProperty("totalPriceEstimate");
  await expect(page.getByRole("heading",{name:"Specifications Received"})).toBeVisible();
  await expect(page.getByText("2,500 pcs",{exact:true})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});

test("a catalog brief opens with its carton structure and specification",async({page})=>{
  await page.goto("/design-submission?type=corrugated_box&preset=Mailer&length_mm=440&width_mm=200&height_mm=80&flute_grade=E&closure_type=Tape+seal&quantity=240");
  await expect(page.getByRole("button",{name:"Corrugated Boxes",exact:true})).toHaveAttribute("aria-pressed","true");
  const preview=page.locator('figure[data-product-preview=corrugated_box]:visible').first();
  await expect(preview).toContainText("440 × 200 × 80 mm");
  await expect(preview).toContainText("E flute · Tape seal · 240 units");
  await expect(page.getByPlaceholder(/Rare Specialty Coffee/)).toHaveValue("Custom Run — Mailer");
});
