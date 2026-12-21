import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/utils/roles";
import { createClient } from "@/utils/supabase/server";
import { isValidUUID } from "@/utils/validation";

// GET /api/notifications - List user notifications
export async function GET(request: NextRequest) {
  try {
    const user = await requireUser();
    const supabase = await createClient();

    const page=Math.max(1, parseInt(request.nextUrl.searchParams.get("page") || "1") || 1);
    const [{ data: notifications, error, count }, unread] = await Promise.all([supabase
      .from("notifications")
      .select("id, user_id, title, body, link, is_read, created_at",{count:"exact"})
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .range((page-1)*20,page*20-1),supabase.from("notifications").select("id",{count:"exact",head:true}).eq("user_id",user.id).eq("is_read",false)]);

    if (error) throw error;

    const mapped = (notifications || []).map((n: any) => ({
      ...n,
      message: n.body,
    }));

    if(unread.error) throw unread.error;
    const unreadCount = unread.count || 0;

    return NextResponse.json({
      success: true,
      notifications: mapped,
      unreadCount,
      hasMore:page*20 < (count || 0),
    }, { headers: { "Cache-Control": "private, no-store", "Vary": "Cookie" } });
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
