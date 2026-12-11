import { NextRequest, NextResponse } from "next/server";
import { requireRole, AuthError } from "@/utils/roles";
import { readReceiptQueue } from "@/utils/operationsRead";
import { pool } from "@/utils/db";

export async function GET(request: NextRequest) {
  try {
    await requireRole(["admin"]);
    const type = request.nextUrl.searchParams.get("type") || "all";
    const page = Number(request.nextUrl.searchParams.get("page") || 1);
    if (!["all", "order", "enrollment"].includes(type) || !Number.isSafeInteger(page) || page < 1 || page > 2147483647) {
      return NextResponse.json({ error: "Invalid receipt filter or page." }, { status: 400 });
    }
    const data = await readReceiptQueue(pool, type === "order" || type === "enrollment" ? type : "all", page);
    return NextResponse.json(data, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof AuthError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Read payment queue:", (error as { code?: string }).code);
    return NextResponse.json({ error: "Payment records are unavailable. Please retry." }, { status: 503 });
  }
}
