import { pool } from "@/utils/db";
import { trustedSiteOrigin } from "@/utils/siteOrigin";

export interface EmailMessage {
  to: string | string[];
  subject: string;
  text: string;
  html: string;
}

function escapeHtml(raw: string): string {
  return raw
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function resolveTrackingUrl(link: string): string {
  const cleanLink = link.startsWith("/") ? link : `/${link}`;
  try {
    const origin = trustedSiteOrigin();
    return origin ? `${origin}${cleanLink}` : cleanLink;
  } catch {
    return cleanLink;
  }
}

/** Returns a status badge colour pair [background, text] for use in HTML emails. */
function statusColors(title: string): [string, string] {
  const t = title.toLowerCase();
  if (t.includes("approved") || t.includes("confirmed") || t.includes("accepted") || t.includes("delivered") || t.includes("complete")) return ["#d1fae5", "#064e3b"];
  if (t.includes("reject") || t.includes("cancel") || t.includes("declin")) return ["#fee2e2", "#7f1d1d"];
  if (t.includes("pending") || t.includes("wait") || t.includes("review") || t.includes("requested")) return ["#fef9c3", "#713f12"];
  if (t.includes("shipped") || t.includes("transit") || t.includes("dispatch")) return ["#dbeafe", "#1e3a8a"];
  return ["#f3f4f6", "#111827"];
}

export function buildTrackingEmail({
  title,
  body,
  link,
  recipientType,
  orderNumber,
  amount,
}: {
  title: string;
  body: string;
  link: string;
  recipientType: "customer" | "admin";
  orderNumber?: string;
  amount?: string | number;
}): { subject: string; text: string; html: string } {
  const trackingUrl = resolveTrackingUrl(link || (recipientType === "admin" ? "/admin/orders" : "/dashboard/orders"));
  const subject = `[Arenguade Packaging] ${title}`;
  const ctaLabel = recipientType === "admin" ? "Open Admin Dashboard" : "Track Your Order";
  const [badgeBg, badgeText] = statusColors(title);
  const year = new Date().getFullYear();
  const amountLine = amount ? `<p style="margin:12px 0 0;font-size:13px;color:#44403c;"><strong>Amount:</strong> ${escapeHtml(String(amount))} ETB</p>` : "";
  const orderLine = orderNumber ? `<p style="margin:4px 0 0;font-size:13px;color:#44403c;"><strong>Order:</strong> ${escapeHtml(orderNumber)}</p>` : "";

  const text = [
    `${title}`,
    orderNumber ? `Order: ${orderNumber}` : "",
    amount ? `Amount: ${amount} ETB` : "",
    "",
    body,
    "",
    `${ctaLabel}: ${trackingUrl}`,
    "",
    "---",
    "Green Packaging Ethiopia · Ethiopia Arenguade Paper Product",
    "Addis Ababa · help@arenguade.com",
  ].filter(l => l !== null).join("\n");

  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:0;background-color:#F5F0E8;font-family:'Segoe UI',Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="background:#F5F0E8;padding:32px 16px;">
    <tr><td align="center">
      <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="max-width:580px;background:#ffffff;border-radius:20px;overflow:hidden;border:1px solid #e5ddd0;box-shadow:0 4px 24px rgba(0,0,0,0.07);">

        <!-- Header -->
        <tr>
          <td style="background:#1E3B2E;padding:28px 32px;">
            <table width="100%" cellpadding="0" cellspacing="0" role="presentation">
              <tr>
                <td>
                  <p style="margin:0;font-size:11px;letter-spacing:0.15em;text-transform:uppercase;color:#E0B382;font-weight:700;">Ethiopia Arenguade Paper Product</p>
                  <h1 style="margin:8px 0 0;font-size:22px;line-height:1.3;font-weight:700;color:#ffffff;font-family:Georgia,serif;">${escapeHtml(title)}</h1>
                </td>
                <td align="right" style="padding-left:16px;vertical-align:top;">
                  <span style="display:inline-block;background:${badgeBg};color:${badgeText};font-size:11px;font-weight:700;padding:5px 12px;border-radius:9999px;letter-spacing:0.08em;text-transform:uppercase;white-space:nowrap;">${recipientType === "admin" ? "🔔 Admin" : "📦 Update"}</span>
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <!-- Body -->
        <tr>
          <td style="padding:28px 32px 20px;">
            ${orderLine}
            ${amountLine}
            <p style="margin:${(orderNumber || amount) ? "16px" : "0"} 0 0;font-size:14px;line-height:1.75;color:#44403c;">${escapeHtml(body)}</p>

            <!-- CTA Button -->
            <table cellpadding="0" cellspacing="0" role="presentation" style="margin-top:24px;">
              <tr>
                <td style="border-radius:9999px;background:#8C4B31;">
                  <a href="${escapeHtml(trackingUrl)}"
                     style="display:inline-block;padding:13px 28px;border-radius:9999px;background:#8C4B31;color:#ffffff;text-decoration:none;font-size:13px;font-weight:700;letter-spacing:0.04em;">
                    ${escapeHtml(ctaLabel)} &rarr;
                  </a>
                </td>
              </tr>
            </table>

            <p style="margin:20px 0 0;font-size:11px;color:#a8a29e;word-break:break-all;">
              If the button doesn't work, copy this link: <a href="${escapeHtml(trackingUrl)}" style="color:#1E3B2E;">${escapeHtml(trackingUrl)}</a>
            </p>
          </td>
        </tr>

        <!-- Divider -->
        <tr><td style="padding:0 32px;"><hr style="border:0;border-top:1px solid #f0ece4;margin:0;"></td></tr>

        <!-- Footer -->
        <tr>
          <td style="padding:20px 32px 24px;">
            <table width="100%" cellpadding="0" cellspacing="0" role="presentation">
              <tr>
                <td>
                  <p style="margin:0;font-size:12px;color:#78716c;line-height:1.6;">
                    <strong style="color:#1E3B2E;">Green Packaging Ethiopia</strong><br>
                    Ethiopia Arenguade Paper Product<br>
                    Addis Ababa, Ethiopia
                  </p>
                </td>
                <td align="right" style="vertical-align:bottom;">
                  <p style="margin:0;font-size:11px;color:#a8a29e;">&copy; ${year} Arenguade</p>
                </td>
              </tr>
            </table>
          </td>
        </tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`.trim();

  return { subject, text, html };
}

export async function sendEmail(
  msg: EmailMessage
): Promise<{ delivered: boolean; provider: string; error?: string; id?: string }> {
  const recipients = (Array.isArray(msg.to) ? msg.to : [msg.to])
    .map((e) => e.trim())
    .filter((e) => e.includes("@"));

  if (recipients.length === 0) {
    return { delivered: false, provider: "none", error: "No valid recipient email address." };
  }

  const resendKey = process.env.RESEND_API_KEY?.trim();
  const fromEmail = process.env.EMAIL_FROM?.trim() || "Arenguade Packaging <onboarding@resend.dev>";

  if (resendKey) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromEmail,
          to: recipients,
          subject: msg.subject,
          text: msg.text,
          html: msg.html,
        }),
        signal: AbortSignal.timeout(10000),
      });
      const resBody = await res.json().catch(() => ({}));
      if (!res.ok) {
        const errMsg = resBody?.message || resBody?.error || `HTTP ${res.status}`;
        console.error("Resend email delivery failed:", res.status, errMsg);
        return { delivered: false, provider: "resend", error: errMsg };
      }
      return { delivered: true, provider: "resend", id: resBody?.id };
    } catch (err: any) {
      console.error("Resend email error:", err);
      return { delivered: false, provider: "resend", error: err?.message || "Network error" };
    }
  }

  const webhookUrl = process.env.EMAIL_WEBHOOK_URL?.trim();
  if (webhookUrl) {
    try {
      const res = await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...msg, to: recipients }),
        signal: AbortSignal.timeout(10000),
      });
      return { delivered: res.ok, provider: "webhook", error: res.ok ? undefined : `HTTP ${res.status}` };
    } catch (err: any) {
      console.error("Email webhook error:", err);
      return { delivered: false, provider: "webhook", error: err?.message || "Webhook error" };
    }
  }

  // Fallback when no external email provider key is configured yet
  if (process.env.NODE_ENV !== "test") {
    console.info(
      `[EMAIL_OUTBOX] To: ${recipients.join(", ")} | Subject: ${msg.subject}`
    );
  }
  return {
    delivered: false,
    provider: "outbox-log",
    error: "RESEND_API_KEY is not set in environment variables.",
  };
}

export async function dispatchNotificationEmails(
  messages: Array<{
    target: "user" | "admins";
    userId?: string;
    title: string;
    body: string;
    link: string;
    orderNumber?: string;
    amount?: string | number;
  }>
): Promise<void> {
  if (!messages || messages.length === 0) return;

  try {
    let adminEmailsCache: string[] | null = null;
    const getAdminEmails = async (): Promise<string[]> => {
      if (adminEmailsCache) return adminEmailsCache;
      const emails = new Set<string>();
      const configuredAdmin = process.env.ADMIN_NOTIFICATION_EMAIL?.trim();
      if (configuredAdmin) emails.add(configuredAdmin);

      try {
        const { rows } = await pool.query<{ email: string }>(
          `SELECT email FROM public.profiles WHERE role = 'admin' AND is_active = true AND email IS NOT NULL`
        );
        for (const r of rows) {
          if (r.email) emails.add(r.email);
        }
      } catch {
        // Ignore DB lookup errors during unit tests
      }

      adminEmailsCache = Array.from(emails);
      return adminEmailsCache;
    };

    for (const n of messages) {
      if (n.target === "admins") {
        const adminEmails = await getAdminEmails();
        if (adminEmails.length > 0) {
          const emailContent = buildTrackingEmail({
            title: n.title,
            body: n.body,
            link: n.link,
            recipientType: "admin",
            orderNumber: n.orderNumber,
            amount: n.amount,
          });
          await sendEmail({ to: adminEmails, ...emailContent });
        }
      } else if (n.userId) {
        const { rows } = await pool.query<{ email: string }>(
          `SELECT email FROM public.profiles WHERE id = $1 AND email IS NOT NULL LIMIT 1`,
          [n.userId]
        );
        const userEmail = rows[0]?.email;
        if (userEmail) {
          const emailContent = buildTrackingEmail({
            title: n.title,
            body: n.body,
            link: n.link,
            recipientType: "customer",
            orderNumber: n.orderNumber,
            amount: n.amount,
          });
          await sendEmail({ to: userEmail, ...emailContent });
        }
      }
    }
  } catch (err) {
    console.error("Failed to dispatch workflow emails:", err);
  }
}
