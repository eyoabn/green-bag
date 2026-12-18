import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/utils/roles";
import { buildTrackingEmail, sendEmail } from "@/utils/email";

export async function GET() {
  try {
    await requireRole(["admin"]);
    return NextResponse.json({
      success: true,
      config: {
        resendConfigured: Boolean(process.env.RESEND_API_KEY?.trim()),
        emailFrom: process.env.EMAIL_FROM?.trim() || "Arenguade Packaging <onboarding@resend.dev>",
        adminNotificationEmail: process.env.ADMIN_NOTIFICATION_EMAIL?.trim() || null,
        geminiConfigured: Boolean((process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY)?.trim()),
        siteUrl: process.env.NEXT_PUBLIC_SITE_URL?.trim() || null,
      },
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Unauthorized" }, { status: err?.status || 401 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const admin = await requireRole(["admin"]);
    const body = await request.json().catch(() => ({}));
    const targetEmail =
      typeof body.to === "string" && body.to.includes("@")
        ? body.to.trim()
        : process.env.ADMIN_NOTIFICATION_EMAIL?.trim() || admin.email;

    const emailContent = buildTrackingEmail({
      title: "Test Tracking Notification",
      body: "This is a live test email from your Arenguade Packaging platform confirming Resend delivery and tracking links work.",
      link: "/admin/orders",
      recipientType: "admin",
    });

    const result = await sendEmail({ to: targetEmail, ...emailContent });
    return NextResponse.json({
      success: result.delivered,
      to: targetEmail,
      ...result,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Failed to send test email" }, { status: err?.status || 500 });
  }
}
