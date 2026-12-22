/**
 * Typed email templates for every significant event in the system.
 * Each function returns { subject, text, html } ready to pass to sendEmail().
 *
 * All templates use the same table-based HTML structure for email-client
 * compatibility (Gmail, Outlook, Apple Mail, mobile clients).
 */

import { resolveTrackingUrl, sendEmail } from "@/utils/email";
import { pool } from "@/utils/db";

// ─── Helpers ────────────────────────────────────────────────────────────────

function escapeHtml(raw: string): string {
  return String(raw)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

const BRAND = "Green Packaging Ethiopia";
const BRAND_SUB = "Ethiopia Arenguade Paper Product";
const BRAND_ADDR = "Addis Ababa, Ethiopia";
const year = new Date().getFullYear();

function baseHtml(title: string, bodyHtml: string, ctaLabel?: string, ctaUrl?: string): string {
  const ctaBlock = ctaLabel && ctaUrl ? `
    <table cellpadding="0" cellspacing="0" role="presentation" style="margin-top:24px;">
      <tr>
        <td style="border-radius:9999px;background:#8C4B31;">
          <a href="${escapeHtml(ctaUrl)}"
             style="display:inline-block;padding:13px 28px;border-radius:9999px;background:#8C4B31;color:#ffffff;text-decoration:none;font-size:13px;font-weight:700;letter-spacing:0.04em;">
            ${escapeHtml(ctaLabel)} &rarr;
          </a>
        </td>
      </tr>
    </table>
    <p style="margin:16px 0 0;font-size:11px;color:#a8a29e;word-break:break-all;">
      If the button doesn't work: <a href="${escapeHtml(ctaUrl)}" style="color:#1E3B2E;">${escapeHtml(ctaUrl)}</a>
    </p>` : "";

  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:0;background-color:#F5F0E8;font-family:'Segoe UI',Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="background:#F5F0E8;padding:32px 16px;">
    <tr><td align="center">
      <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="max-width:580px;background:#ffffff;border-radius:20px;overflow:hidden;border:1px solid #e5ddd0;box-shadow:0 4px 24px rgba(0,0,0,0.07);">
        <tr>
          <td style="background:#1E3B2E;padding:28px 32px;">
            <p style="margin:0;font-size:11px;letter-spacing:0.15em;text-transform:uppercase;color:#E0B382;font-weight:700;">${BRAND_SUB}</p>
            <h1 style="margin:8px 0 0;font-size:22px;line-height:1.3;font-weight:700;color:#ffffff;font-family:Georgia,serif;">${escapeHtml(title)}</h1>
          </td>
        </tr>
        <tr>
          <td style="padding:28px 32px 24px;">
            ${bodyHtml}
            ${ctaBlock}
          </td>
        </tr>
        <tr><td style="padding:0 32px;"><hr style="border:0;border-top:1px solid #f0ece4;margin:0;"></td></tr>
        <tr>
          <td style="padding:18px 32px 24px;">
            <p style="margin:0;font-size:12px;color:#78716c;line-height:1.6;">
              <strong style="color:#1E3B2E;">${BRAND}</strong><br>${BRAND_ADDR}
            </p>
            <p style="margin:4px 0 0;font-size:11px;color:#a8a29e;">&copy; ${year} Arenguade Packaging</p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body></html>`.trim();
}

function infoRow(label: string, value: string): string {
  return `<tr>
    <td style="padding:6px 12px 6px 0;font-size:13px;color:#78716c;white-space:nowrap;vertical-align:top;">${escapeHtml(label)}</td>
    <td style="padding:6px 0;font-size:13px;color:#1c1917;font-weight:600;">${escapeHtml(value)}</td>
  </tr>`;
}

function infoTable(rows: Array<[string, string]>): string {
  return `<table cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:16px 0;">
    ${rows.map(([l, v]) => infoRow(l, v)).join("")}
  </table>`;
}

// ─── Customer Emails ────────────────────────────────────────────────────────

/** Sent to a new customer immediately after they sign up. */
export function buildWelcomeEmail(fullName: string): { subject: string; text: string; html: string } {
  const subject = `Welcome to Arenguade Packaging, ${fullName}!`;
  const dashboardUrl = resolveTrackingUrl("/dashboard");
  const text = `Hi ${fullName},\n\nWelcome to Green Packaging Ethiopia!\n\nYour account is ready. You can now browse our catalog, submit custom design requests, and track your orders from your dashboard.\n\nDashboard: ${dashboardUrl}\n\n---\n${BRAND} · ${BRAND_ADDR}`;
  const html = baseHtml(
    `Welcome, ${fullName}!`,
    `<p style="margin:0 0 12px;font-size:15px;color:#1c1917;font-weight:600;">Welcome to ${BRAND}!</p>
     <p style="margin:0 0 20px;font-size:14px;line-height:1.75;color:#44403c;">
       Your account is ready. You can now browse our product catalog, submit custom packaging design requests, and track your orders — all from your personal dashboard.
     </p>
     <p style="margin:0;font-size:14px;line-height:1.75;color:#44403c;">
       If you have any questions, reply to this email or contact us directly in Addis Ababa.
     </p>`,
    "Go to My Dashboard",
    dashboardUrl
  );
  return { subject, text, html };
}

/** Sent to customer when their order status changes — covers all transitions. */
export function buildOrderStatusEmail(opts: {
  fullName: string;
  orderNumber: string;
  status: string;
  amount: string;
  note?: string;
  orderId: string;
}): { subject: string; text: string; html: string } {
  const { fullName, orderNumber, status, amount, note, orderId } = opts;
  const orderUrl = resolveTrackingUrl(`/dashboard/orders/${orderId}`);

  const statusLabels: Record<string, { label: string; color: string; message: string }> = {
    pending_payment:    { label: "Pending Payment",    color: "#b45309", message: "Your order has been created. Please upload your payment receipt to proceed." },
    pending_verification: { label: "Receipt Submitted", color: "#1d4ed8", message: "We received your payment receipt and our team is verifying it now." },
    approved:           { label: "Payment Approved ✓",  color: "#15803d", message: "Your payment has been verified. Production is now starting on your order!" },
    rejected:           { label: "Receipt Rejected",   color: "#b91c1c", message: "Your payment receipt could not be verified. Please re-upload a valid receipt." },
    shipped:            { label: "Order Shipped 🚚",    color: "#1d4ed8", message: "Your order is on its way!" },
    delivered:          { label: "Order Delivered ✓",  color: "#15803d", message: "Your order has been delivered. Thank you for choosing Arenguade Packaging!" },
    cancelled:          { label: "Order Cancelled",    color: "#6b7280", message: "Your order has been cancelled." },
  };

  const info = statusLabels[status] ?? { label: status.replace(/_/g, " ").toUpperCase(), color: "#1E3B2E", message: `Your order status has been updated to ${status.replace(/_/g, " ")}.` };
  const finalMessage = note && status === "rejected" ? `Your payment receipt was rejected. Reason: "${note}". Please re-upload a valid receipt from your dashboard.` : (note || info.message);

  const subject = `Your order ${orderNumber}: ${info.label}`;
  const text = `Hi ${fullName},\n\n${info.label}\n\nOrder: ${orderNumber}\nAmount: ${amount} ETB\n\n${finalMessage}\n\nTrack your order: ${orderUrl}\n\n---\n${BRAND} · ${BRAND_ADDR}`;
  const html = baseHtml(
    info.label,
    `<p style="margin:0 0 4px;font-size:13px;color:#78716c;">Hi ${escapeHtml(fullName)},</p>
     ${infoTable([["Order", orderNumber], ["Amount", `${amount} ETB`], ["Status", info.label]])}
     <p style="margin:0;font-size:14px;line-height:1.75;color:#44403c;">${escapeHtml(finalMessage)}</p>`,
    "Track My Order",
    orderUrl
  );
  return { subject, text, html };
}

/** Sent to customer when their custom design quote is ready. */
export function buildDesignQuoteEmail(opts: {
  fullName: string;
  designTitle: string;
  quotedPrice: number;
  depositAmount: number;
  leadTime: string;
  adminNote?: string;
  designId: string;
}): { subject: string; text: string; html: string } {
  const { fullName, designTitle, quotedPrice, depositAmount, leadTime, adminNote, designId } = opts;
  const designUrl = resolveTrackingUrl(`/dashboard/designs?id=${designId}`);
  const subject = `Your custom design quote is ready: ${designTitle}`;
  const text = `Hi ${fullName},\n\nYour custom design request "${designTitle}" has been reviewed and quoted.\n\nTotal Price: ${quotedPrice.toLocaleString()} ETB\nDeposit: ${depositAmount.toLocaleString()} ETB\nLead Time: ${leadTime}\n${adminNote ? `\nNote from factory: ${adminNote}\n` : ""}\nOpen your design to review the bank details and accept the quote:\n${designUrl}\n\n---\n${BRAND} · ${BRAND_ADDR}`;
  const html = baseHtml(
    "Your Quote is Ready!",
    `<p style="margin:0 0 4px;font-size:13px;color:#78716c;">Hi ${escapeHtml(fullName)},</p>
     <p style="margin:12px 0 0;font-size:14px;line-height:1.75;color:#44403c;">Your custom design request <strong>"${escapeHtml(designTitle)}"</strong> has been reviewed. Here are the details:</p>
     ${infoTable([
       ["Total Price", `${quotedPrice.toLocaleString()} ETB`],
       ["Deposit Required", `${depositAmount.toLocaleString()} ETB`],
       ["Lead Time", leadTime],
     ])}
     ${adminNote ? `<p style="margin:12px 0 0;padding:12px;background:#fef9c3;border-radius:12px;font-size:13px;color:#713f12;line-height:1.6;"><strong>Note from factory:</strong> ${escapeHtml(adminNote)}</p>` : ""}
     <p style="margin:16px 0 0;font-size:14px;color:#44403c;">Open your design to review the bank payment details and accept or decline the quote.</p>`,
    "Review My Quote",
    designUrl
  );
  return { subject, text, html };
}

/** Sent to customer confirming their design submission. */
export function buildDesignSubmittedEmail(opts: {
  fullName: string;
  designTitle: string;
  quantity: string | number;
  designId: string;
}): { subject: string; text: string; html: string } {
  const { fullName, designTitle, quantity, designId } = opts;
  const designUrl = resolveTrackingUrl(`/dashboard/designs?id=${designId}`);
  const subject = `Design request received: ${designTitle}`;
  const text = `Hi ${fullName},\n\nWe received your custom design request "${designTitle}" (Qty: ${quantity}).\n\nOur team will review it and send you a quote. You can track progress here:\n${designUrl}\n\n---\n${BRAND} · ${BRAND_ADDR}`;
  const html = baseHtml(
    "Design Request Received",
    `<p style="margin:0 0 4px;font-size:13px;color:#78716c;">Hi ${escapeHtml(fullName)},</p>
     <p style="margin:12px 0 0;font-size:14px;line-height:1.75;color:#44403c;">
       We received your custom design request <strong>"${escapeHtml(String(designTitle))}"</strong> (Qty: ${escapeHtml(String(quantity))}).
       Our factory team will review it and send you a detailed quote — usually within 1–2 business days.
     </p>`,
    "Track My Design",
    designUrl
  );
  return { subject, text, html };
}

/** Sent to a newly provisioned staff member with their login details. */
export function buildStaffWelcomeEmail(opts: {
  fullName: string;
  email: string;
  role: string;
  temporaryPassword: string;
}): { subject: string; text: string; html: string } {
  const { fullName, email, role, temporaryPassword } = opts;
  const loginUrl = resolveTrackingUrl("/login");
  const subject = `Your ${BRAND} staff account is ready`;
  const text = `Hi ${fullName},\n\nAn administrator has created your ${role.toUpperCase()} account on the ${BRAND} platform.\n\nEmail: ${email}\nTemporary Password: ${temporaryPassword}\nRole: ${role.toUpperCase()}\n\nSign in here: ${loginUrl}\n\nPlease change your password after your first sign-in from your profile settings.\n\n---\n${BRAND} · ${BRAND_ADDR}`;
  const html = baseHtml(
    "Your Staff Account is Ready",
    `<p style="margin:0 0 4px;font-size:13px;color:#78716c;">Hi ${escapeHtml(fullName)},</p>
     <p style="margin:12px 0 0;font-size:14px;line-height:1.75;color:#44403c;">
       An administrator has created your <strong>${escapeHtml(role.toUpperCase())}</strong> account on the Green Packaging Ethiopia platform.
     </p>
     ${infoTable([
       ["Email", email],
       ["Temporary Password", temporaryPassword],
       ["Role", role.toUpperCase()],
     ])}
     <p style="margin:12px 0 0;padding:12px;background:#fef9c3;border-radius:12px;font-size:13px;color:#713f12;">
       ⚠️ Please change your password after your first sign-in from your profile settings.
     </p>`,
    "Sign In Now",
    loginUrl
  );
  return { subject, text, html };
}

// ─── Admin Emails ────────────────────────────────────────────────────────────

/** Sent to admins when a new order arrives or needs attention. */
export function buildAdminOrderAlertEmail(opts: {
  orderNumber: string;
  customerName: string;
  amount: string;
  event: string;
  orderId: string;
}): { subject: string; text: string; html: string } {
  const { orderNumber, customerName, amount, event, orderId } = opts;
  const adminUrl = resolveTrackingUrl(`/admin/orders?id=${orderId}`);
  const subject = `[Admin] Order ${orderNumber}: ${event}`;
  const text = `Order ${orderNumber} requires your attention.\n\nEvent: ${event}\nCustomer: ${customerName}\nAmount: ${amount} ETB\n\nOpen in Admin: ${adminUrl}\n\n---\n${BRAND} · ${BRAND_ADDR}`;
  const html = baseHtml(
    `Order ${orderNumber}: ${event}`,
    `${infoTable([
       ["Order", orderNumber],
       ["Customer", customerName],
       ["Amount", `${amount} ETB`],
       ["Event", event],
     ])}`,
    "Open in Admin Dashboard",
    adminUrl
  );
  return { subject, text, html };
}

/** Sent to admins when a new design is submitted for review. */
export function buildAdminDesignAlertEmail(opts: {
  designTitle: string;
  customerName: string;
  quantity: string | number;
  designId: string;
}): { subject: string; text: string; html: string } {
  const { designTitle, customerName, quantity, designId } = opts;
  const adminUrl = resolveTrackingUrl(`/admin/designs?id=${designId}`);
  const subject = `[Admin] New design to review: ${designTitle}`;
  const text = `A new custom design request requires review.\n\nDesign: ${designTitle}\nCustomer: ${customerName}\nQuantity: ${quantity}\n\nOpen in Admin: ${adminUrl}\n\n---\n${BRAND} · ${BRAND_ADDR}`;
  const html = baseHtml(
    "New Design Needs Review",
    `${infoTable([
       ["Design", designTitle],
       ["Customer", customerName],
       ["Quantity", String(quantity)],
     ])}`,
    "Review Design",
    adminUrl
  );
  return { subject, text, html };
}

/** Sent to admins when a password reset is requested by a customer. */
export function buildAdminPasswordResetAlertEmail(opts: {
  customerName: string;
  customerEmail: string;
}): { subject: string; text: string; html: string } {
  const { customerName, customerEmail } = opts;
  const adminUrl = resolveTrackingUrl(`/admin/users?focus=password-resets&email=${encodeURIComponent(customerEmail)}`);
  const subject = `[Admin] Password reset requested: ${customerName}`;
  const text = `${customerName} (${customerEmail}) requested a password reset link.\n\nGo to Admin → Users & Staff to send the reset link:\n${adminUrl}\n\n---\n${BRAND} · ${BRAND_ADDR}`;
  const html = baseHtml(
    "Password Reset Requested",
    `<p style="margin:0 0 16px;font-size:14px;line-height:1.75;color:#44403c;">
       A customer has requested a password reset link. Go to Admin → Users &amp; Staff to send it.
     </p>
     ${infoTable([
       ["Customer", customerName],
       ["Email", customerEmail],
     ])}`,
    "Go to Users & Staff",
    adminUrl
  );
  return { subject, text, html };
}

// ─── Dispatch helpers ───────────────────────────────────────────────────────

/** Fetch all active admin emails from the DB. Cached per call. */
async function getAdminEmails(): Promise<string[]> {
  const emails = new Set<string>();
  const configured = process.env.ADMIN_NOTIFICATION_EMAIL?.trim();
  if (configured) emails.add(configured);
  try {
    const { rows } = await pool.query<{ email: string }>(
      `SELECT email FROM public.profiles WHERE role = 'admin' AND is_active = true AND email IS NOT NULL`
    );
    for (const r of rows) if (r.email) emails.add(r.email);
  } catch { /* ignore during tests */ }
  return Array.from(emails);
}

/** Fetch a single user's email from their profile. */
async function getUserEmail(userId: string): Promise<string | null> {
  try {
    const { rows } = await pool.query<{ email: string }>(
      `SELECT email FROM public.profiles WHERE id = $1 AND email IS NOT NULL LIMIT 1`,
      [userId]
    );
    return rows[0]?.email ?? null;
  } catch { return null; }
}

/** Fire-and-forget wrapper — logs errors but never throws. */
async function dispatch(to: string | string[], msg: { subject: string; text: string; html: string }) {
  try {
    await sendEmail({ to, ...msg });
  } catch (err) {
    console.error("[email] dispatch error:", err);
  }
}

// ─── High-level send functions (called from API routes / workflow utils) ──────

export async function sendWelcomeEmail(userId: string, fullName: string) {
  const email = await getUserEmail(userId);
  if (!email) return;
  await dispatch(email, buildWelcomeEmail(fullName));
}

export async function sendOrderStatusEmail(opts: {
  userId: string;
  orderNumber: string;
  status: string;
  amount: string | number;
  note?: string;
  orderId: string;
}) {
  const email = await getUserEmail(opts.userId);
  if (!email) return;
  // Get the user's name too
  let fullName = "Valued Customer";
  try {
    const { rows } = await pool.query<{ full_name: string }>(
      `SELECT full_name FROM public.profiles WHERE id = $1 LIMIT 1`,
      [opts.userId]
    );
    if (rows[0]?.full_name) fullName = rows[0].full_name;
  } catch { /* ignore */ }

  await dispatch(email, buildOrderStatusEmail({
    fullName,
    orderNumber: opts.orderNumber,
    status: opts.status,
    amount: String(opts.amount),
    note: opts.note,
    orderId: opts.orderId,
  }));
}

export async function sendAdminOrderAlert(opts: {
  orderNumber: string;
  customerName: string;
  amount: string | number;
  event: string;
  orderId: string;
}) {
  const admins = await getAdminEmails();
  if (!admins.length) return;
  await dispatch(admins, buildAdminOrderAlertEmail({
    ...opts,
    amount: String(opts.amount),
  }));
}

export async function sendDesignSubmittedEmails(opts: {
  userId: string;
  fullName: string;
  designTitle: string;
  quantity: string | number;
  designId: string;
}) {
  // Fetch actual full name from DB if not provided
  let fullName = opts.fullName;
  if (!fullName) {
    try {
      const { rows } = await pool.query<{ full_name: string }>(
        `SELECT full_name FROM public.profiles WHERE id = $1 LIMIT 1`,
        [opts.userId]
      );
      fullName = rows[0]?.full_name || "Customer";
    } catch { fullName = "Customer"; }
  }

  const [userEmail, admins] = await Promise.all([getUserEmail(opts.userId), getAdminEmails()]);
  await Promise.all([
    userEmail ? dispatch(userEmail, buildDesignSubmittedEmail({ ...opts, fullName })) : Promise.resolve(),
    admins.length ? dispatch(admins, buildAdminDesignAlertEmail({ designTitle: opts.designTitle, customerName: fullName, quantity: opts.quantity, designId: opts.designId })) : Promise.resolve(),
  ]);
}

export async function sendDesignQuoteEmail(opts: {
  userId: string;
  fullName: string;
  designTitle: string;
  quotedPrice: number;
  depositAmount: number;
  leadTime: string;
  adminNote?: string;
  designId: string;
}) {
  const email = await getUserEmail(opts.userId);
  if (!email) return;
  await dispatch(email, buildDesignQuoteEmail(opts));
}

export async function sendStaffWelcomeEmail(opts: {
  email: string;
  fullName: string;
  role: string;
  temporaryPassword: string;
}) {
  await dispatch(opts.email, buildStaffWelcomeEmail(opts));
}

export async function sendAdminPasswordResetAlert(opts: {
  customerName: string;
  customerEmail: string;
}) {
  const admins = await getAdminEmails();
  if (!admins.length) return;
  await dispatch(admins, buildAdminPasswordResetAlertEmail(opts));
}
