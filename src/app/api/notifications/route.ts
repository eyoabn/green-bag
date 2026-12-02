import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/utils/roles";
import { createClient } from "@/utils/supabase/server";
import { isValidUUID } from "@/utils/validation";

// GET /api/notifications - List user notifications
export async function GET(_request: NextRequest) {
  try {
    const user = await requireUser();
    const supabase = await createClient();

    const { data: notifications, error } = await supabase
      .from("notifications")
      .select("id, user_id, title, body, link, is_read, created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(20);

    if (error) throw error;

    const mapped = (notifications || []).map((n: any) => ({
      ...n,
      message: n.body,
    }));

    const unreadCount = mapped.filter((n: any) => !n.is_read).length;

    return NextResponse.json({
      success: true,
      notifications: mapped,
      unreadCount,
    });
  } catch (err: any) {
    console.error("Load notifications error:", err);
    const status = err.status || 500;
    return NextResponse.json(
      { error: status < 500 ? err.message || "Failed to load notifications" : "Failed to load notifications" },
      { status }
    );
  }
}

// PATCH /api/notifications - Mark notifications as read
export async function PATCH(request: NextRequest) {
  try {
    const user = await requireUser();
    const body = await request.json().catch(() => ({}));
    const { id, markAllRead } = body;
    const supabase = await createClient();

    if (markAllRead) {
      const { error } = await supabase
        .from("notifications")
        .update({ is_read: true })
        .eq("user_id", user.id);

      if (error) throw error;
      return NextResponse.json({ success: true, allRead: true });
    }

    if (id) {
      if (typeof id !== "string" || !isValidUUID(id)) {
        return NextResponse.json({ error: "Invalid notification ID format" }, { status: 400 });
      }
      const { error } = await supabase
        .from("notifications")
        .update({ is_read: true })
        .eq("id", id)
        .eq("user_id", user.id);

      if (error) throw error;
      return NextResponse.json({ success: true, id });
    }

    return NextResponse.json({ error: "Missing notification id or markAllRead flag" }, { status: 400 });
  } catch (err: any) {
    console.error("Update notification error:", err);
    const status = err.status || 500;
    return NextResponse.json(
      { error: status < 500 ? err.message || "Failed to update notification" : "Failed to update notification" },
      { status }
    );
  }
}
