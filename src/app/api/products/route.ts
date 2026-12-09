import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { catalogProduct } from "@/utils/catalogProduct";
import { requireRole } from "@/utils/roles";
import { createClient } from "@/utils/supabase/server";
import { pool } from "@/utils/db";
import { logAuditEvent } from "@/utils/audit";
import { isValidUUID, safeRelativeOrHttpUrlSchema } from "@/utils/validation";
import { validateProductCatalogSpecs, isValidProductType } from "@/utils/productTypes";

const productTypeEnum = z.enum(["paper_bag", "corrugated_box", "safety_box"]);

const createProductSchema = z.object({
  name: z.string().min(2, "Product name must be at least 2 characters").max(200),
  description: z.string().max(4000).optional().default(""),
  price: z.number().positive("Price must be a positive number").max(100000000),
  category: z.string().min(2, "Category is required").max(100).default("Packaging"),
  product_type: productTypeEnum.optional().default("paper_bag"),
  specs_json: z.record(z.string(), z.unknown()).optional().default({}),
  stock_quantity: z.number().int().nonnegative().max(10000000).nullable().optional().default(500),
  is_available: z.boolean().optional().default(true),
  is_featured: z.boolean().optional().default(false),
  is_client_work: z.boolean().default(false),
  client: z.string().trim().max(150).optional(),
  images: z.array(safeRelativeOrHttpUrlSchema).min(1, "At least one product image is required").max(20),
});

const updateProductSchema = z.object({
  id: z.string().uuid("Invalid product ID"),
  name: z.string().min(2).max(200).optional(),
  description: z.string().max(4000).optional(),
  price: z.number().positive().max(100000000).optional(),
  category: z.string().min(2).max(100).optional(),
  product_type: productTypeEnum.optional(),
  specs_json: z.record(z.string(), z.unknown()).optional(),
  stock_quantity: z.number().int().nonnegative().max(10000000).nullable().optional(),
  is_available: z.boolean().optional(),
  is_featured: z.boolean().optional(),
  is_client_work: z.boolean().optional(),
  client: z.string().trim().max(150).optional(),
  images: z.array(safeRelativeOrHttpUrlSchema).max(20).optional(),
});

// GET /api/products - Read catalog from PostgreSQL with search, category, pagination & featured filters
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const category = searchParams.get("category");
    const search = searchParams.get("search")?.trim() || "";
    const featured = searchParams.get("featured") === "true";
    const requestedAll = searchParams.get("all") === "true";
    const rawPage = parseInt(searchParams.get("page") || "1", 10);
    const rawPageSize = parseInt(searchParams.get("pageSize") || searchParams.get("limit") || "12", 10);
    const page = Math.max(1, Number.isFinite(rawPage) ? rawPage : 1);
    const pageSize = Math.min(100, Math.max(1, Number.isFinite(rawPageSize) ? rawPageSize : 12));
    const offset = (page - 1) * pageSize;

    const conditions: string[] = ["is_deleted IS NOT TRUE"];
    const params: any[] = [];
    let paramIdx = 1;

    let isAdmin = false;
    if (requestedAll) {
      try {
        const user = await requireRole(["admin"]);
        isAdmin = Boolean(user && user.role === "admin");
      } catch {
        isAdmin = false;
      }
    }

    // Public users and non-admins can only see available products
    if (!isAdmin) {
      conditions.push("is_available = true");
    }

    if (featured) {
      conditions.push("is_featured = true");
    }

    if (category && category !== "All" && category.toLowerCase() !== "all products") {
      conditions.push(`category = $${paramIdx++}`);
      params.push(category);
    }

    const productTypeParam = searchParams.get("productType");
    if (productTypeParam && isValidProductType(productTypeParam)) {
      conditions.push(`product_type = $${paramIdx++}`);
      params.push(productTypeParam);
    }

    if (search) {
      conditions.push(`(name ILIKE $${paramIdx} OR description ILIKE $${paramIdx} OR category ILIKE $${paramIdx})`);
      params.push(`%${search}%`);
      paramIdx++;
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    // Count query for pagination
    const countRes = await pool.query(
      `SELECT COUNT(*) as total FROM public.products ${whereClause}`,
      params
    );
    const totalCount = parseInt(countRes.rows[0]?.total || "0", 10);

    // Data query
    const dataParams = [...params, pageSize, offset];
    const dataQuery = `
      SELECT id, name, description, price, images, image_urls, category, product_type, specs_json, client, stock_quantity, is_available, is_featured, is_client_work, created_at, updated_at
      FROM public.products
      ${whereClause}
      ORDER BY is_featured DESC, created_at DESC
      LIMIT $${paramIdx++} OFFSET $${paramIdx++}
    `;

    const productsRes = await pool.query(dataQuery, dataParams);

    const normalized = productsRes.rows.map(catalogProduct);

    // Query distinct active categories from database
    const catRes = await pool.query(
      `SELECT DISTINCT category FROM public.products WHERE is_deleted IS NOT TRUE AND category IS NOT NULL ORDER BY category ASC`
    );
    const dbCategories = ["All", ...Array.from(new Set(catRes.rows.map((r: any) => r.category).filter(Boolean)))];

    return NextResponse.json(
      {
        success: true,
        products: normalized,
        categories: dbCategories,
        totalCount,
        page,
        pageSize,
      },
      {
        headers: {
          "Cache-Control": isAdmin
            ? "no-store, no-cache, must-revalidate, proxy-revalidate"
            : "public, s-maxage=30, stale-while-revalidate=60",
        },
      }
    );
  } catch (err: any) {
    // Resilient fallback to Supabase Client (HTTPS port 443)
    try {
      const { searchParams } = new URL(request.url);
      const category = searchParams.get("category");
      const search = searchParams.get("search")?.trim() || "";
      const featured = searchParams.get("featured") === "true";
      const requestedAll = searchParams.get("all") === "true";
      const rawPage = parseInt(searchParams.get("page") || "1", 10);
      const rawPageSize = parseInt(searchParams.get("pageSize") || searchParams.get("limit") || "12", 10);
      const page = Math.max(1, Number.isFinite(rawPage) ? rawPage : 1);
      const pageSize = Math.min(100, Math.max(1, Number.isFinite(rawPageSize) ? rawPageSize : 12));
      const offset = (page - 1) * pageSize;

      let isAdmin = false;
      if (requestedAll) {
        try {
          const user = await requireRole(["admin"]);
          isAdmin = Boolean(user && user.role === "admin");
        } catch {
          isAdmin = false;
        }
      }

      const supabase = await createClient();
      let query = supabase
        .from("products")
        .select("*", { count: "exact" });

      const type = searchParams.get("productType");
      if (type && isValidProductType(type)) query = query.eq("product_type", type);

      query = query.or("is_deleted.is.null,is_deleted.eq.false");
      if (!isAdmin) {
        query = query.eq("is_available", true);
      }
      if (featured) {
        query = query.eq("is_featured", true);
      }
      if (category && category !== "All" && category.toLowerCase() !== "all products") {
        query = query.eq("category", category);
      }
      if (search) {
        query = query.ilike("name", `%${search}%`);
      }

      query = query.order("is_featured", { ascending: false }).order("created_at", { ascending: false });
      query = query.range(offset, offset + pageSize - 1);

      const { data: sbProducts, count: sbCount, error: sbError } = await query;
      if (!sbError && sbProducts) {
        const normalized = sbProducts.map(catalogProduct);

        const { data: catData } = await supabase
          .from("products")
          .select("category")
          .or("is_deleted.is.null,is_deleted.eq.false");
        const dbCategories = ["All", ...Array.from(new Set((catData || []).map((r: any) => r.category).filter(Boolean)))];

        return NextResponse.json(
          {
            success: true,
            products: normalized,
            categories: dbCategories,
            totalCount: sbCount ?? normalized.length,
            page,
            pageSize,
          },
          {
            headers: {
              "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
            },
          }
        );
      }
    } catch {
      // Fall through to error response
    }
    return NextResponse.json({ error: "Failed to fetch products" }, { status: 500 });
  }
}

// POST /api/products - Create product (Admin only)
export async function POST(request: NextRequest) {
  try {
    const admin = await requireRole(["admin"]);
    const body = await request.json().catch(() => ({}));

    const parsed = createProductSchema.safeParse(body);
    if (!parsed.success) {
      const msg = parsed.error.issues.map((i) => i.message).join(", ");
      return NextResponse.json({ error: msg }, { status: 400 });
    }

    const { name, description, price, category, product_type, specs_json, stock_quantity, is_available, is_featured, images } = parsed.data;
    const specCheck = validateProductCatalogSpecs({ productType: product_type, specs: specs_json });
    if (!specCheck.ok) {
      return NextResponse.json({ error: specCheck.error }, { status: 400 });
    }

    const res = await pool.query(
      `
      INSERT INTO public.products (
        name, description, price, category, product_type, specs_json, stock_quantity, is_available, is_featured, images, image_urls, is_deleted, created_at, updated_at, is_client_work, client
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10, false, NOW(), NOW(), $11, $12)
      RETURNING id, name, description, price, images, image_urls, category, product_type, specs_json, client, is_client_work, stock_quantity, is_available, is_featured, created_at, updated_at;
    `,
      [
        name.trim(),
        description.trim(),
        price,
        category.trim(),
        specCheck.productType,
        JSON.stringify(specCheck.normalizedSpecs),
        stock_quantity,
        is_available,
        is_featured,
        images,
        parsed.data.is_client_work,
        parsed.data.is_client_work ? parsed.data.client || "" : "",
      ]
    );

    const product = res.rows[0];

    await logAuditEvent({
      actorId: admin.id,
      action: "CREATE_PRODUCT",
      entity: "products",
      entityId: product.id,
      metadata: { name: product.name, price: product.price, is_featured: product.is_featured },
    });

    try {
      revalidatePath("/", "layout");
      revalidatePath("/");
      revalidatePath("/products");
      revalidatePath("/portfolio");
      revalidatePath("/catalog");
    } catch (e) {
      console.warn("Revalidation error:", e);
    }

    return NextResponse.json({ success: true, product });
  } catch (err: any) {
    console.error("Create product error:", err);
    const status = err.status || 500;
    return NextResponse.json(
      { error: status < 500 ? err.message : "Failed to create product" },
      { status }
    );
  }
}

// PATCH /api/products - Update product (Admin only)
export async function PATCH(request: NextRequest) {
  try {
    const admin = await requireRole(["admin"]);
    const body = await request.json().catch(() => ({}));

    const parsed = updateProductSchema.safeParse(body);
    if (!parsed.success) {
      const msg = parsed.error.issues.map((i) => i.message).join(", ");
      return NextResponse.json({ error: msg }, { status: 400 });
    }

    const { id, images, specs_json, ...fields } = parsed.data;
    let normalizedSpecs = specs_json;
    if (fields.product_type !== undefined || specs_json !== undefined) {
      const existing = await pool.query("SELECT product_type,specs_json FROM public.products WHERE id=$1 AND is_deleted IS NOT TRUE",[id]);
      if(!existing.rowCount) return NextResponse.json({error:"Product not found."},{status:404});
      const specCheck = validateProductCatalogSpecs({productType: fields.product_type || existing.rows[0].product_type,specs: specs_json || (fields.product_type===existing.rows[0].product_type ? existing.rows[0].specs_json : {})});
      if (!specCheck.ok) {
        return NextResponse.json({ error: specCheck.error }, { status: 400 });
      }
      normalizedSpecs=specCheck.normalizedSpecs;
    }

    const setClauses: string[] = ["updated_at = NOW()"];
    const values: any[] = [id];
    let paramIdx = 2;

    for (const [k, v] of Object.entries(fields)) {
      if (v !== undefined) {
        setClauses.push(`${k} = $${paramIdx++}`);
        values.push(v);
      }
    }
    if (normalizedSpecs !== undefined) {
      setClauses.push(`specs_json = $${paramIdx++}`);
      values.push(JSON.stringify(normalizedSpecs));
    }

    if (images !== undefined) {
      setClauses.push(`images = $${paramIdx}`);
      setClauses.push(`image_urls = $${paramIdx}`);
      values.push(images);
      paramIdx++;
    }

    const updateQuery = `
      UPDATE public.products
      SET ${setClauses.join(", ")}
      WHERE id = $1 AND is_deleted IS NOT TRUE
      RETURNING id, name, description, price, images, image_urls, category, product_type, specs_json, client, is_client_work, stock_quantity, is_available, is_featured, created_at, updated_at;
    `;

    const res = await pool.query(updateQuery, values);
    if (res.rowCount === 0) {
      return NextResponse.json({ error: "Product not found." }, { status: 404 });
    }

    const product = res.rows[0];

    await logAuditEvent({
      actorId: admin.id,
      action: "UPDATE_PRODUCT",
      entity: "products",
      entityId: id,
      metadata: { updates: fields, hasNewImages: Boolean(images) },
    });

    try {
      revalidatePath("/", "layout");
      revalidatePath("/");
      revalidatePath("/products");
      revalidatePath("/portfolio");
      revalidatePath("/catalog");
    } catch (e) {
      console.warn("Revalidation error:", e);
    }

    return NextResponse.json({ success: true, product });
  } catch (err: any) {
    console.error("Update product error:", err);
    const status = err.status || 500;
    return NextResponse.json(
      { error: status < 500 ? err.message : "Failed to update product" },
      { status }
    );
  }
}

// DELETE /api/products - Delete product (Admin only; soft-deletes if in order history)
export async function DELETE(request: NextRequest) {
  try {
    const admin = await requireRole(["admin"]);
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id || !isValidUUID(id)) {
      return NextResponse.json({ error: "A valid Product ID is required." }, { status: 400 });
    }

    // Check if product is referenced in order_items or orders
    const orderItemsCheck = await pool.query(
      "SELECT COUNT(*) as count FROM public.order_items WHERE product_id = $1",
      [id]
    );
    const ordersCheck = await pool.query(
      "SELECT COUNT(*) as count FROM public.orders WHERE product_id = $1",
      [id]
    ).catch(() => ({ rows: [{ count: "0" }] }));

    const linkedCount = parseInt(orderItemsCheck.rows[0]?.count || "0", 10) + parseInt(ordersCheck.rows[0]?.count || "0", 10);

    if (linkedCount > 0) {
      // Soft-delete to preserve historical orders
      await pool.query(
        "UPDATE public.products SET is_deleted = true, is_available = false, deleted_at = NOW(), updated_at = NOW() WHERE id = $1",
        [id]
      );

      await logAuditEvent({
        actorId: admin.id,
        action: "SOFT_DELETE_PRODUCT_HISTORICAL",
        entity: "products",
        entityId: id,
        metadata: { linked_orders: linkedCount, reason: "Product in existing orders" },
      });

      try {
        revalidatePath("/", "layout");
        revalidatePath("/");
        revalidatePath("/products");
        revalidatePath("/portfolio");
        revalidatePath("/catalog");
      } catch (e) {
        console.warn("Revalidation error:", e);
      }

      return NextResponse.json({
        success: true,
        softDeleted: true,
        soft_deleted: true,
        message: "Product appears in customer order history; it has been soft-deleted and hidden publicly.",
      });
    }

    // If not referenced in any order, mark soft deleted or purge
    await pool.query(
      "UPDATE public.products SET is_deleted = true, is_available = false, deleted_at = NOW(), updated_at = NOW() WHERE id = $1",
      [id]
    );

    await logAuditEvent({
      actorId: admin.id,
      action: "DELETE_PRODUCT",
      entity: "products",
      entityId: id,
      metadata: { deleted: true },
    });

    try {
      revalidatePath("/", "layout");
      revalidatePath("/");
      revalidatePath("/products");
      revalidatePath("/portfolio");
      revalidatePath("/catalog");
    } catch (e) {
      console.warn("Revalidation error:", e);
    }

    return NextResponse.json({ success: true, message: "Product deleted successfully." });
  } catch (err: any) {
    console.error("Delete product error:", err);
    const status = err.status || 500;
    return NextResponse.json(
      { error: status < 500 ? err.message : "Failed to delete product" },
      { status }
    );
  }
}
