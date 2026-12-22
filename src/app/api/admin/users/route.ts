import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/utils/roles";
import { pool } from "@/utils/db";
import { logAuditEvent } from "@/utils/audit";
import { isValidUUID } from "@/utils/validation";
import { createAdminClient } from "@/utils/supabase/admin";
import { sendStaffWelcomeEmail } from "@/utils/emailTemplates";

// GET /api/admin/users - List all platform users with filtering & pagination
export async function GET(request: NextRequest) {
  try {
    await requireRole(["admin"]);

    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search")?.trim() || "";
    const roleFilter = searchParams.get("role") || "";
    const activeFilter = searchParams.get("active") || "";
    const rawPage = parseInt(searchParams.get("page") || "1", 10);
    const rawPageSize = parseInt(searchParams.get("pageSize") || "10", 10);
    const page = Math.max(1, Number.isFinite(rawPage) ? rawPage : 1);
    const pageSize = Math.min(100, Math.max(1, Number.isFinite(rawPageSize) ? rawPageSize : 10));
    const offset = (page - 1) * pageSize;

    const conditions: string[] = [];
    const params: any[] = [];
    let paramIdx = 1;

    if (roleFilter && ["admin", "teacher", "customer"].includes(roleFilter)) {
      conditions.push(`role = $${paramIdx++}::user_role`);
      params.push(roleFilter);
    }

    if (activeFilter === "true" || activeFilter === "active") {
      conditions.push(`is_active = true`);
    } else if (activeFilter === "false" || activeFilter === "inactive") {
      conditions.push(`is_active = false`);
    }

    if (search) {
      conditions.push(`(full_name ILIKE $${paramIdx} OR email ILIKE $${paramIdx} OR phone ILIKE $${paramIdx})`);
      params.push(`%${search}%`);
      paramIdx++;
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    // Count query
    const countRes = await pool.query(`SELECT COUNT(*) as total FROM public.profiles ${whereClause}`, params);
    const totalCount = parseInt(countRes.rows[0]?.total || "0", 10);

    // Data query
    const dataParams = [...params, pageSize, offset];
    const dataQuery = `
      SELECT id, full_name, email, phone, role, is_active, avatar_url, created_at
      FROM public.profiles
      ${whereClause}
      ORDER BY created_at DESC
      LIMIT $${paramIdx++} OFFSET $${paramIdx++}
    `;
    const usersRes = await pool.query(dataQuery, dataParams);

    return NextResponse.json({
      success: true,
      users: usersRes.rows || [],
      totalCount,
      page,
      pageSize,
    });
  } catch (err: any) {
    console.error("Load users error:", err);
    const status = err.status || 500;
    return NextResponse.json(
      { error: status < 500 ? err.message : "Failed to load users" },
      { status }
    );
  }
}

// PATCH /api/admin/users - Update user role or active status
export async function PATCH(request: NextRequest) {
  try {
    const admin = await requireRole(["admin"]);
    const body = await request.json().catch(() => ({}));
    const { userId, role, is_active, full_name, phone } = body;

    if (!userId || !isValidUUID(userId)) {
      return NextResponse.json({ error: "A valid User ID is required." }, { status: 400 });
    }

    // Guard: An admin cannot demote or deactivate their own account
    if (userId === admin.id) {
      if (role !== undefined && role !== "admin") {
        return NextResponse.json(
          { error: "Administrators cannot demote their own account." },
          { status: 403 }
        );
      }
      if (is_active !== undefined && !is_active) {
        return NextResponse.json(
          { error: "Administrators cannot deactivate their own account." },
          { status: 403 }
        );
      }
    }

    const updates: Record<string, any> = { updated_at: new Date().toISOString() };

    if (role !== undefined) {
      if (!["customer", "teacher", "admin"].includes(role)) {
        return NextResponse.json({ error: "Invalid role specified." }, { status: 400 });
      }
      updates.role = role;
    }

    if (is_active !== undefined) {
      updates.is_active = Boolean(is_active);
    }

    if (full_name !== undefined) updates.full_name = String(full_name).trim();
    if (phone !== undefined) updates.phone = String(phone).trim();

    const setClauses: string[] = [];
    const values: any[] = [userId];
    let paramIdx = 2;

    for (const [key, val] of Object.entries(updates)) {
      if (key === "role") {
        setClauses.push(`role = $${paramIdx}::user_role`);
      } else {
        setClauses.push(`${key} = $${paramIdx}`);
      }
      values.push(val);
      paramIdx++;
    }

    const updateQuery = `
      UPDATE public.profiles
      SET ${setClauses.join(", ")}
      WHERE id = $1
      RETURNING id, full_name, email, phone, role, is_active, created_at;
    `;

    const res = await pool.query(updateQuery, values);

    if (res.rowCount === 0) {
      return NextResponse.json({ error: "User not found." }, { status: 404 });
    }

    const updatedUser = res.rows[0];

    // Central audit log event
    await logAuditEvent({
      actorId: admin.id,
      action: "UPDATE_USER",
      entity: "profiles",
      entityId: userId,
      metadata: {
        updates,
        target_email: updatedUser.email,
        target_name: updatedUser.full_name,
      },
    });

    return NextResponse.json({
      success: true,
      user: updatedUser,
    });
  } catch (err: any) {
    console.error("Update user error:", err);
    const status = err.status || 500;
    return NextResponse.json(
      { error: status < 500 ? err.message : "Failed to update user" },
      { status }
    );
  }
}

// POST /api/admin/users - Provision a new teacher or staff account
export async function POST(request: NextRequest) {
  try {
    const admin = await requireRole(["admin"]);
    const body = await request.json().catch(() => ({}));
    const { email, password, fullName, phone, role = "teacher" } = body;

    if (!email || !fullName) {
      return NextResponse.json({ error: "Email and Full Name are required." }, { status: 400 });
    }

    if (typeof password !== "string" || password.length < 8 || password.length > 128) {
      return NextResponse.json(
        { error: "An explicit password between 8 and 128 characters is required." },
        { status: 400 }
      );
    }

    const trimmedEmail = String(email).trim().toLowerCase();
    const assignedRole = ["customer", "teacher", "admin"].includes(role) ? role : "teacher";
    const userPassword = password;

    const provisioningSetupError = () => NextResponse.json({
      error: "Staff account creation needs a valid server-only SUPABASE_SERVICE_ROLE_KEY for this Supabase project. Update it in deployment settings and redeploy.",
    }, { status: 503 });
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return provisioningSetupError();
    const adminClient = createAdminClient();
    const { data: created, error: createError } = await adminClient.auth.admin.createUser({
      email: trimmedEmail,
      password: userPassword,
      email_confirm: true,
      user_metadata: {
        full_name: String(fullName).trim(),
        phone: phone?.trim() || "",
        role: assignedRole,
      },
    });

    if (createError || !created?.user) {
      const msg = (createError?.message || "").toLowerCase();
      if (createError?.status === 401 || createError?.status === 403 || msg.includes("invalid api key")) return provisioningSetupError();
      if (msg.includes("already registered") || msg.includes("already exists") || msg.includes("duplicate")) {
        return NextResponse.json(
          { error: "A user with this email already exists." },
          { status: 409 }
        );
      }
      console.error("Provision user admin.createUser error:", createError?.message);
      return NextResponse.json(
        { error: "Failed to provision user." },
        { status: 500 }
      );
    }

    const userId: string = created.user.id;

    // 2. Upsert profile with email and role
    const profileRes = await pool.query(
      `
      INSERT INTO public.profiles (id, full_name, phone, role, email, is_active, updated_at)
      VALUES ($1, $2, $3, $4::user_role, $5, true, NOW())
      ON CONFLICT (id) DO UPDATE SET
        full_name = EXCLUDED.full_name,
        phone = EXCLUDED.phone,
        role = EXCLUDED.role,
        email = EXCLUDED.email,
        is_active = true,
        updated_at = NOW()
      RETURNING id, full_name, email, phone, role, is_active, created_at;
    `,
      [userId, fullName.trim(), phone?.trim() || "", assignedRole, trimmedEmail]
    );

    // 3. Central audit log event
    await logAuditEvent({
      actorId: admin.id,
      action: "PROVISION_USER",
      entity: "profiles",
      entityId: userId,
      metadata: {
        email: trimmedEmail,
        role: assignedRole,
        fullName: fullName.trim(),
      },
    });

    // 4. Send welcome email to the new staff member with their credentials
    void sendStaffWelcomeEmail({
      email: trimmedEmail,
      fullName: fullName.trim(),
      role: assignedRole,
      temporaryPassword: userPassword,
    });

    return NextResponse.json({
      success: true,
      user: profileRes.rows[0],
    });
  } catch (err: any) {
    console.error("Provision user error:", err);
    const status = err.status || 500;
    return NextResponse.json(
      { error: status < 500 ? err.message : "Failed to provision user" },
      { status }
    );
  }
}

// DELETE /api/admin/users - Permanently delete / remove a user from the platform
export async function DELETE(request: NextRequest) {
  try {
    const admin = await requireRole(["admin"]);
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get("userId");

    if (!userId || !isValidUUID(userId)) {
      return NextResponse.json({ error: "A valid User ID is required." }, { status: 400 });
    }

    if (userId === admin.id) {
      return NextResponse.json(
        { error: "Administrators cannot delete their own account." },
        { status: 403 }
      );
    }

    // 1. Check if user exists
    const userRes = await pool.query("SELECT id, email, full_name, role FROM public.profiles WHERE id = $1", [userId]);
    if (userRes.rows.length === 0) {
      return NextResponse.json({ error: "User not found in system." }, { status: 404 });
    }
    const targetUser = userRes.rows[0];

    // Execute cascading user deletion atomically in a transaction
    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      // Preserve paid registrations and their original verifier, including rows with cascading account FKs.
      await client.query("SELECT id FROM public.profiles WHERE id=$1 FOR UPDATE",[userId]);
      const history = await client.query(`SELECT 1 FROM public.orders WHERE buyer_id=$1 OR verified_by=$1
        UNION ALL SELECT 1 FROM public.enrollments WHERE student_id=$1 OR verified_by=$1
        UNION ALL SELECT 1 FROM public.designs WHERE submitted_by=$1
        UNION ALL SELECT 1 FROM public.product_payments WHERE verified_by=$1
        UNION ALL SELECT 1 FROM public.class_sessions WHERE teacher_id=$1 AND status IN ('live','scheduled') LIMIT 1`,[userId]);
      if (history.rowCount) {
        await client.query("ROLLBACK");
        return NextResponse.json({error:"This account has business records or assigned workshops. Deactivate it to preserve the history."},{status:409});
      }

      // 2. Unassign from any class sessions where they are the instructor
      await client.query("UPDATE public.class_sessions SET teacher_id = NULL WHERE teacher_id = $1", [userId]);

      // 3. Clean up notifications for this user
      await client.query("DELETE FROM public.notifications WHERE user_id = $1", [userId]);

      // 4. Delete profile
      await client.query("DELETE FROM public.profiles WHERE id = $1", [userId]);

      // 5. Delete from auth.users (if present)
      await client.query("DELETE FROM auth.users WHERE id = $1", [userId]);

      await client.query("COMMIT");
    } catch (txErr) {
      await client.query("ROLLBACK").catch(() => {});
      throw txErr;
    } finally {
      client.release();
    }

    // 6. Log audit event
    await logAuditEvent({
      actorId: admin.id,
      action: "DELETE_USER",
      entity: "profiles",
      entityId: userId,
      metadata: {
        email: targetUser.email,
        fullName: targetUser.full_name,
        role: targetUser.role,
      },
    });

    return NextResponse.json({
      success: true,
      message: `User ${targetUser.full_name} (${targetUser.email}) removed successfully.`,
    });
  } catch (err: any) {
    console.error("Delete user error:", err);
    const status = err.status || 500;
    return NextResponse.json(
      { error: status < 500 ? err.message : "Failed to delete user." },
      { status }
    );
  }
}
