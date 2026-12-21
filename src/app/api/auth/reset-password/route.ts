import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { completeRecovery, RecoveryError } from "@/utils/passwordRecovery";
import { checkRateLimit } from "@/utils/rateLimit";
import { logAuditEvent } from "@/utils/audit";

export async function POST(request: NextRequest) {
  const rl = await checkRateLimit(request, { limit: 10, windowMs: 60000, prefix: "auth:reset" });
  if (!rl.allowed && rl.response) return rl.response;

  const input = await request.json().catch(() => null);
  const proof = z.object({
    flow: z.union([z.uuid(), z.literal(""), z.null()]).optional(),
    code: z.string().min(1).max(2048),
  }).safeParse(input);
  if (!proof.success) return NextResponse.json({ error: "Open the link from your reset email or request a new one." }, { status: 401 });
  const password = z.string().min(8).max(128).safeParse(input.password);
  if (!password.success) return NextResponse.json({ error: "Choose a password between 8 and 128 characters." }, { status: 400 });
  try {
    const userId = await completeRecovery(proof.data.flow || null, proof.data.code, password.data);
    await logAuditEvent({ actorId: userId, action: "AUTH_PASSWORD_RESET_COMPLETED", entity: "profiles", entityId: userId });
    return NextResponse.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof RecoveryError) return NextResponse.json({ error: error.message }, { status: error.status });
    return NextResponse.json({ error: "The recovery service is unavailable. Please try again." }, { status: 503 });
  }
}
