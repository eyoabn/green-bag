import { NextResponse } from "next/server";
import { requireRole, AuthError } from "@/utils/roles";
import { pool } from "@/utils/db";
import { readAdminOverview } from "@/utils/operationsRead";

export async function GET() {
  try {
    await requireRole(["admin"]);
    const overview = await readAdminOverview(pool);
    return NextResponse.json(overview, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    if (e instanceof AuthError) return NextResponse.json({error:e.message},{status:e.status});
    console.error("Read operations overview:", (e as {code?:string}).code);
    return NextResponse.json({error:"The database could not read the operations overview. Please retry."},{status:503});
  }
}
