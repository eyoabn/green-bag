import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/utils/roles";
import { createClient } from "@/utils/supabase/server";
import { logAuditEvent } from "@/utils/audit";
import { notifyAdmins } from "@/utils/notifications";
import { isValidStoragePathForUser } from "@/utils/validation";
import { checkRateLimit } from "@/utils/rateLimit";
import { validateDesignByProductType } from "@/utils/productTypes";

const PROTECTED_SPECS_KEYS = new Set([
  "payment_verified",
  "payment_verified_at",
  "payment_rejected",
  "payment_rejection_reason",
  "accepted_by_admin",
  "accepted_by_admin_at",
  "designated_bank",
  "designated_bank_account_id",
  "available_banks",
  "production_stage",
  "workflow_stage",
  "stage_history",
  "finished_at",
  "payment_submitted",
  "payment_submitted_at",
]);

function sanitizeClientSpecsJson(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const cleaned: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!PROTECTED_SPECS_KEYS.has(k)) {
      cleaned[k] = v;
    }
  }
  return cleaned;
}

// GET /api/designs - List designs by role (Admin sees all, Customer sees own)
export async function GET(request: NextRequest) {
  try {
    const user = await requireUser();
    const supabase = await createClient();
    const { searchParams } = new URL(request.url);
    const statusFilter = searchParams.get("status");
    const rawPage = parseInt(searchParams.get("page") || "1", 10);
    const rawPageSize = parseInt(searchParams.get("pageSize") || searchParams.get("limit") || "100", 10);
    const page = Math.max(1, Number.isFinite(rawPage) ? rawPage : 1);
    const pageSize = Math.min(200, Math.max(1, Number.isFinite(rawPageSize) ? rawPageSize : 100));
    const offset = (page - 1) * pageSize;

    let query = supabase
      .from("designs")
      .select(
        `
        id, submitted_by, product_type, title, file_path, description, quantity, dimensions, gsm, handle_type, print_finish, urgency, specs_json, admin_reply, quoted_price, status, linked_order_id, created_at, updated_at,
        profiles:submitted_by(id, full_name, email, phone)
      `,
        { count: "exact" }
      )
      .order("created_at", { ascending: false })
      .range(offset, offset + pageSize - 1);

    if (user.role === "admin") {
      if (statusFilter && statusFilter !== "all") {
        query = query.eq("status", statusFilter);
      }
    } else {
      // Customer sees only own designs
      query = query.eq("submitted_by", user.id);
      if (statusFilter && statusFilter !== "all") {
        query = query.eq("status", statusFilter);
      }
    }

    const { data: designs, count, error } = await query;
    if (error) throw error;

    return NextResponse.json({
      success: true,
      designs: designs || [],
      totalCount: count ?? (designs?.length || 0),
      page,
      pageSize,
    });
  } catch (err: any) {
    console.error("Load designs error:", err);
    const status = err.status || 500;
    return NextResponse.json(
      { error: status < 500 ? err.message : "Failed to load designs" },
      { status }
    );
  }
}

// POST /api/designs - Submit a new custom design request
export async function POST(request: NextRequest) {
  const rl = await checkRateLimit(request, { limit: 15, windowMs: 60000, prefix: "designs:create" });
  if (!rl.allowed && rl.response) {
    return rl.response;
  }

  try {
    const user = await requireUser();
    const body = await request.json().catch(() => ({}));
    const { 
      productType,
      product_type,
      title, 
      filePath, 
      description,
      quantity,
      dimensions,
      gsm,
      handleType,
      printFinish,
      urgency,
      specsJson
    } = body;

    const effectiveFilePath =
      typeof filePath === "string" && filePath.trim()
        ? filePath.trim()
        : "spec-draft-pending-artwork";

    if (
      !isValidStoragePathForUser(effectiveFilePath, user.id, user.role, {
        allowDraftSentinel: true,
      })
    ) {
      return NextResponse.json({ error: "Invalid design file path." }, { status: 400 });
    }

    const sanitizedSpecs =
      user.role === "admin"
        ? (specsJson && typeof specsJson === "object" && !Array.isArray(specsJson) ? specsJson : {})
        : sanitizeClientSpecsJson(specsJson);

    for (const partKey of ["logo_file_path", "reference_image_path", "dieline_file_path"] as const) {
      const partVal = sanitizedSpecs[partKey];
      if (partVal !== undefined && partVal !== null && String(partVal).trim() !== "") {
        if (
          !isValidStoragePathForUser(String(partVal).trim(), user.id, user.role, {
            allowDraftSentinel: true,
          })
        ) {
          return NextResponse.json({ error: `Invalid ${partKey} path.` }, { status: 400 });
        }
        sanitizedSpecs[partKey] = String(partVal).trim();
      }
    }

    const designTitle = (title && String(title).trim().slice(0, 200)) || "Custom Packaging Design";
    const parsedGsm = gsm !== undefined ? Number(gsm) : 200;

    const typeCheck = validateDesignByProductType({
      productType: productType ?? product_type,
      quantity,
      gsm: parsedGsm,
      filePath: effectiveFilePath,
      specs: sanitizedSpecs,
    });
    if (!typeCheck.ok) {
      return NextResponse.json({ error: typeCheck.error }, { status: 400 });
    }

    const supabase = await createClient();
    const { data: design, error } = await supabase
      .from("designs")
      .insert({
        submitted_by: user.id,
        product_type: typeCheck.productType,
        title: designTitle,
        file_path: effectiveFilePath,
        description: description ? String(description).slice(0, 4000) : "Custom packaging specification",
        quantity: quantity ? String(quantity).slice(0, 100) : "1,000 pcs",
        dimensions: dimensions ? String(dimensions).slice(0, 200) : "Medium (26cm × 32cm + 10cm)",
        gsm: parsedGsm,
        handle_type: handleType ? String(handleType).slice(0, 100) : "Twisted Kraft Cord",
        print_finish: printFinish ? String(printFinish).slice(0, 100) : "1-Color Screenprint",
        urgency: urgency ? String(urgency).slice(0, 100) : "Standard (7-10 Days)",
        specs_json: typeCheck.normalizedSpecs,
        status: "new",
      })
      .select(`
        id, submitted_by, product_type, title, file_path, description, quantity, dimensions, gsm, handle_type, print_finish, urgency, specs_json, admin_reply, quoted_price, status, linked_order_id, created_at
      `)
      .single();

    if (error) throw error;

    await notifyAdmins({
      title: "New Custom Design Submitted",
      body: `Customer ${user.full_name || user.email} submitted a new packaging design: "${designTitle}".`,
      link: `/admin/designs?id=${design.id}`,
    });

    await logAuditEvent({
      actorId: user.id,
      action: "SUBMIT_DESIGN",
      entity: "designs",
      entityId: design.id,
      metadata: { title: designTitle, filePath: effectiveFilePath },
    });

    return NextResponse.json({ success: true, design }, { status: 201 });
  } catch (err: any) {
    console.error("Submit design error:", err);
    const status = err.status || 500;
    return NextResponse.json(
      { error: status < 500 ? err.message : "Failed to submit design" },
      { status }
    );
  }
}
