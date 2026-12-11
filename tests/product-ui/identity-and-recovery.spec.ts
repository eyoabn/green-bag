import { test, expect } from "@playwright/test";
import { BRAND_ART } from "../../src/config/brand";

test("the complete workshop plate and mark are visible on the storefront", async ({ page }, info) => {
  await page.route("**/api/**", route => route.fulfill({ json: new URL(route.request().url()).pathname === "/api/settings"
    ? { settings: { homepage_content: { mobile_hero_image: "/images/photo_6_2026-09-05_00-36-03.jpg" } } } : {} }));
  await page.goto("/");
  if (info.project.name === "desktop") {
    const stage = page.getByRole("group", { name: "360° bag preview" });
    await expect(stage.locator("canvas")).toBeVisible();
    await stage.getByRole("button", { name: "Pause rotation" }).click();
    await expect(stage.getByRole("button", { name: "Start rotation" })).toBeVisible();
    await page.screenshot({ path: info.outputPath("green-turntable.png"), animations: "disabled" });
    await page.getByRole("button", { name: "View workshop artwork" }).click();
  }
  const plate = page.getByRole("img", { name: BRAND_ART.bannerAlt, exact: true }).filter({ visible: true });
  await expect(plate).toBeVisible();
  await plate.evaluate((img: HTMLImageElement) => img.decode());
  const dimensions = await plate.boundingBox();
  expect(dimensions!.width / dimensions!.height).toBeCloseTo(1200 / 630, 1);
  await expect(page.locator(`header img[src="${BRAND_ART.mark}"]`)).toBeVisible();
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", /workshop-share\.jpg$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath("workshop-home.png"), animations: "disabled" });
  if (info.project.name === "phone") {
    await page.getByRole("button", { name: "View featured photo" }).click();
    await expect(plate).toHaveCount(0);
    await page.getByRole("button", { name: "View factory banner" }).click();
    await expect(plate).toBeVisible();
  }
});

test("recovery has no account chrome, requires a link, and ends at an explicit sign-in", async ({ page, context, baseURL }) => {
  const profileRequests: string[] = [];
  await context.addCookies([{ name: "sb-test-session", value: "fixture-only", url: baseURL! }]);
  await context.addInitScript(() => localStorage.setItem("arenguade_user", JSON.stringify({ full_name: "Desk Owner", email: "desk@example.test", role: "admin" })));
  await page.route("**/api/profile", route => { profileRequests.push(route.request().url()); return route.fulfill({ json: { profile: { fullName: "Desk Owner", email: "desk@example.test", role: "admin" } } }); });
  const plain = await page.goto("/reset-password");
  expect(plain?.headers()["referrer-policy"]).toBe("no-referrer");
  await expect(page.getByRole("link", { name: "Request a new link" })).toBeVisible();
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  await page.getByRole("link", { name: "Request a new link" }).click();
  await expect(page.getByLabel("Registered Email Address")).toBeVisible();
  await expect(page.getByText(/Desk Owner|desk@example\.test/)).toHaveCount(0);

  const flow = "1f88a521-ef7c-4f0b-bd69-a60df42835c2";
  await page.route("**/api/auth/reset-password", async route => {
    expect(route.request().postDataJSON()).toEqual({ flow, code: "fixture-code", password: "A new password" });
    expect(await route.request().headerValue("cookie")).toBeNull();
    return route.fulfill({ json: { success: true } });
  });
  await page.goto(`/reset-password?flow=${flow}&code=fixture-code`);
  await page.getByLabel("New password", { exact: true }).fill("A new password");
  await page.getByLabel("Confirm new password").fill("A new password");
  await page.getByRole("button", { name: "Save new password" }).click();
  await expect(page.getByRole("heading", { name: "Password updated" })).toBeVisible();
  await expect(page).toHaveURL(/\/reset-password$/);
  await page.getByRole("link", { name: "Sign in" }).click();
  await expect(page.getByLabel("Email Address")).toHaveValue("");
  expect(profileRequests).toEqual([]);
});
