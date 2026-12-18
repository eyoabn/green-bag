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

export function buildTrackingEmail({
  title,
  body,
  link,
  recipientType,
}: {
  title: string;
  body: string;
  link: string;
  recipientType: "customer" | "admin";
}): { subject: string; text: string; html: string } {
  const trackingUrl = resolveTrackingUrl(link || (recipientType === "admin" ? "/admin/orders" : "/dashboard/orders"));
  const subject = `[Arenguade Packaging] ${title}`;
  const ctaLabel = recipientType === "admin" ? "Open Admin Tracking" : "Track Your Order";

  const text = `${title}\n\n${body}\n\n${ctaLabel}: ${trackingUrl}\n\nEthiopia Arenguade Paper Product`;

  const html = `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; background-color: #FAF7F2; padding: 32px 16px; color: #1c1917;">
      <div style="max-width: 560px; margin: 0 auto; background-color: #ffffff; border: 1px solid #e7e5e4; border-radius: 20px; overflow: hidden;">
        <div style="background-color: #1E3B2E; padding: 24px 28px; color: #ffffff;">
          <div style="font-size: 11px; letter-spacing: 0.14em; text-transform: uppercase; color: #E0B382; font-weight: 700;">
            Ethiopia Arenguade Paper Product
          </div>
          <h1 style="margin: 8px 0 0; font-size: 20px; line-height: 1.3; font-weight: 700; color: #ffffff;">
            ${escapeHtml(title)}
          </h1>
        </div>
        <div style="padding: 28px;">
          <p style="margin: 0 0 20px; font-size: 14px; line-height: 1.6; color: #44403c;">
            ${escapeHtml(body)}
          </p>
          <a href="${escapeHtml(trackingUrl)}"
             style="display: inline-block; background-color: #8C4B31; color: #ffffff; text-decoration: none; font-size: 13px; font-weight: 700; padding: 12px 24px; border-radius: 9999px;">
            ${escapeHtml(ctaLabel)} &rarr;
          </a>
          <p style="margin: 20px 0 0; font-size: 11px; color: #78716c; word-break: break-all;">
            Direct link: <a href="${escapeHtml(trackingUrl)}" style="color: #1E3B2E;">${escapeHtml(trackingUrl)}</a>
          </p>
        </div>
      </div>
    </div>
  `.trim();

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
          });
          await sendEmail({ to: userEmail, ...emailContent });
        }
      }
    }
  } catch (err) {
    console.error("Failed to dispatch workflow emails:", err);
  }
}
