import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/utils/roles";
import { pool } from "@/utils/db";
import { logAuditEvent } from "@/utils/audit";
import { 
  DEFAULT_DESIGN_PRICING, 
  DEFAULT_STUDIO_CONFIG, 
  mergeStudioConfig, 
  extractDesignPricing 
} from "@/utils/designPricing";
import { isSafeHttpOrRelativeUrl } from "@/utils/validation";

const safeSocialValueSchema = z
  .string()
  .max(500)
  .refine(
    (val) => {
      const trimmed = val.trim();
      if (!trimmed) return true;
      if (/^@?[a-zA-Z0-9._-]{1,100}$/.test(trimmed)) return true;
      try {
        const parsed = new URL(trimmed);
        return parsed.protocol === "https:" || parsed.protocol === "http:";
      } catch {
        return false;
      }
    },
    { message: "Social link must be a valid handle or http(s) URL" }
  )
  .optional();

const settingsSchema = z.object({
  company_name: z.string().min(2, "Company name must be at least 2 characters"),
  contact_phone: z.string().min(5, "Contact phone is required"),
  contact_email: z.string().email("A valid contact email is required"),
  address: z.string().min(5, "Physical address is required"),
  social_links: z
    .object({
      facebook: safeSocialValueSchema,
      instagram: safeSocialValueSchema,
      telegram: safeSocialValueSchema,
      linkedin: safeSocialValueSchema,
      tiktok: safeSocialValueSchema,
      youtube: safeSocialValueSchema,
    })
    .optional(),
  tax_id: z.string().optional(),
  settlement_days: z.number().int().min(1).max(30).optional(),
  homepage_content: z.record(z.string(), z.any()).optional(),
  design_pricing: z.record(z.string(), z.any()).optional(),
  studio_config: z.record(z.string(), z.any()).optional(),
});

export const DEFAULT_HOMEPAGE_CMS = {
  // Hero section - Desktop & Common
  hero_badge: "Addis Ababa • Artisanal Kraft Guild",
  hero_headline: "Artisanal Kraft Packaging & Craft Academy",
  hero_subline: "100% biodegradable kraft shopping bags, specialty coffee pouches, and luxury boutique carriers. Learn the trade in our Addis Ababa workshops or join live online masterclasses.",
  hero_image: "/images/photo_3_2026-09-05_00-36-02.jpg",
  hero_cta1_text: "Explore catalog",
  hero_cta1_link: "/products",
  hero_cta2_text: "Book workshop",
  hero_cta2_link: "/learn/schedule",

  // Mobile-specific UI / UX controls
  mobile_hero_image: "/images/photo_3_2026-09-05_00-36-02.jpg",
  mobile_eyebrow: "Packaging with provenance",
  mobile_headline: "Made by hand. Built for your brand.",
  mobile_subline: "Biodegradable paper packaging, shaped by Ethiopian craft and engineered for modern retail.",
  craft_seal_top: "HANDCRAFTED",
  craft_seal_center: "AA",
  craft_seal_bottom: "ADDIS ABABA",
  image_caption: "Made to order in Addis",

  // Trust Strip / Stats
  stat_1_val: "1.2M+",
  stat_1_label: "Bags Manufactured",
  stat_2_val: "50+",
  stat_2_label: "Enterprise Clients",
  stat_3_val: "100%",
  stat_3_label: "Biodegradable Kraft",

  // Showcase section
  showcase_title: "Engineered for Ethiopian Commerce",
  showcase_sub: "From boutique coffee roasters in Bole to pharmaceutical packaging across East Africa.",

  // Classes section
  classes_section_title: "Upcoming Classes Ready for Registration",
  classes_section_sub: "Join our hands-on packaging and artisan print workshops",
  classes_section_visible: true,

  // Announcement bar
  announcement_text: "",
  announcement_visible: false,
};

// GET /api/admin/settings - Read company configuration (Admin only)
export async function GET() {
  try {
    await requireRole(["admin"]);
    const res = await pool.query(`
      SELECT id, company_name, contact_phone, contact_email, address, social_links, tax_id, settlement_days, homepage_content, studio_config, updated_at
      FROM public.settings
      WHERE id = 'default' OR id = 'company'
      ORDER BY updated_at DESC
      LIMIT 1
    `);

    const data = res.rows[0] || {
      id: "default",
      company_name: "Ethiopia Arenguade Paper Product",
      contact_phone: "+251 911 223 344",
      contact_email: "info@arenguadepaper.com",
      address: "Bole Sub-City, Woreda 03, Addis Ababa, Ethiopia",
      social_links: { 
        facebook: "", 
        instagram: "", 
        telegram: "https://t.me/arenguadepaper", 
        linkedin: "",
        tiktok: "https://www.tiktok.com/@arenguadepaper",
        youtube: "https://www.youtube.com/@arenguadepaper"
      },
      tax_id: "ETH-TIN-2024-001",
      settlement_days: 3,
      homepage_content: {},
      studio_config: null,
    };

    const rawContent = data.homepage_content || {};
    // Merge database custom content with live default fallback values
    const mergedHomepageContent: Record<string, any> = { ...DEFAULT_HOMEPAGE_CMS };
    for (const [key, val] of Object.entries(rawContent)) {
      if (val !== undefined && val !== null && val !== "") {
        mergedHomepageContent[key] = val;
      }
    }

    // Merge studio config (support both studio_config column and homepage_content.studio_config)
    const rawStudioConfig = data.studio_config || rawContent.studio_config;
    const studioConfig = mergeStudioConfig(rawStudioConfig);
    const derivedPricing = extractDesignPricing(studioConfig);

    return NextResponse.json(
      {
        success: true,
        settings: {
          ...data,
          homepage_content: mergedHomepageContent,
          studio_config: studioConfig,
          design_pricing: rawContent.design_pricing || derivedPricing,
        },
      },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
        },
      }
    );
  } catch (err: any) {
    console.error("Load settings error:", err);
    const status = err.status || 500;
    return NextResponse.json(
      { error: status < 500 ? err.message : "Failed to load settings" },
      { status }
    );
  }
}

// PATCH /api/admin/settings - Update company settings
export async function PATCH(request: NextRequest) {
  try {
    const admin = await requireRole(["admin"]);
    const body = await request.json().catch(() => ({}));

    const parsed = settingsSchema.safeParse(body);
    if (!parsed.success) {
      const msg = parsed.error.issues.map((i) => i.message).join(", ");
      return NextResponse.json({ error: msg }, { status: 400 });
    }

    const { 
      company_name, 
      contact_phone, 
      contact_email, 
      address, 
      social_links, 
      tax_id, 
      settlement_days, 
      homepage_content, 
      design_pricing,
      studio_config 
    } = parsed.data;

    // Merge studio configuration if present
    if (homepage_content && typeof homepage_content === "object") {
      const urlFields = [
        "hero_cta1_link",
        "hero_cta2_link",
        "hero_image",
        "mobile_hero_image",
        "academy_banner_image",
      ];
      for (const field of urlFields) {
        const val = homepage_content[field];
        if (typeof val === "string" && val.trim() !== "" && !isSafeHttpOrRelativeUrl(val)) {
          return NextResponse.json(
            { error: `Invalid or unsafe URL in homepage_content.${field}` },
            { status: 400 }
          );
        }
      }
    }

    const cleanStudioConfig = studio_config ? mergeStudioConfig(studio_config) : undefined;
    const derivedPricing = cleanStudioConfig ? extractDesignPricing(cleanStudioConfig) : design_pricing;

    const mergedContent = {
      ...(homepage_content || {}),
      ...(derivedPricing ? { design_pricing: derivedPricing } : {}),
      ...(cleanStudioConfig ? { studio_config: cleanStudioConfig } : {}),
    };

    const res = await pool.query(
      `
      INSERT INTO public.settings (
        id, company_name, contact_phone, contact_email, address, social_links, tax_id, settlement_days, homepage_content, studio_config, updated_at
      )
      VALUES (
        'default', $1, $2, $3, $4, $5::jsonb, $6, $7, $8::jsonb, $9::jsonb, NOW()
      )
      ON CONFLICT (id) DO UPDATE SET
        company_name = EXCLUDED.company_name,
        contact_phone = EXCLUDED.contact_phone,
        contact_email = EXCLUDED.contact_email,
        address = EXCLUDED.address,
        social_links = EXCLUDED.social_links,
        tax_id = COALESCE(EXCLUDED.tax_id, public.settings.tax_id),
        settlement_days = COALESCE(EXCLUDED.settlement_days, public.settings.settlement_days),
        homepage_content = COALESCE(EXCLUDED.homepage_content, public.settings.homepage_content),
        studio_config = COALESCE(EXCLUDED.studio_config, public.settings.studio_config),
        updated_at = NOW()
      RETURNING id, company_name, contact_phone, contact_email, address, social_links, tax_id, settlement_days, homepage_content, studio_config, updated_at;
    `,
      [
        company_name.trim(),
        contact_phone.trim(),
        contact_email.trim(),
        address.trim(),
        JSON.stringify(social_links || {}),
        tax_id?.trim() || "",
        settlement_days ?? 3,
        JSON.stringify(mergedContent),
        cleanStudioConfig ? JSON.stringify(cleanStudioConfig) : null,
      ]
    );

    const updated = res.rows[0];

    // Also update any 'company' row if present to maintain consistency
    await pool.query(
      `
      UPDATE public.settings
      SET 
        company_name = $1, 
        contact_phone = $2, 
        contact_email = $3, 
        address = $4, 
        social_links = $5::jsonb, 
        tax_id = COALESCE($6, tax_id),
        settlement_days = COALESCE($7, settlement_days),
        homepage_content = $8::jsonb,
        studio_config = COALESCE($9::jsonb, studio_config),
        updated_at = NOW()
      WHERE id = 'company';
    `,
      [
        company_name.trim(), 
        contact_phone.trim(), 
        contact_email.trim(), 
        address.trim(), 
        JSON.stringify(social_links || {}),
        tax_id?.trim() || "",
        settlement_days ?? 3,
        JSON.stringify(mergedContent),
        cleanStudioConfig ? JSON.stringify(cleanStudioConfig) : null,
      ]
    );

    // Central audit log event
    await logAuditEvent({
      actorId: admin.id,
      action: "UPDATE_FACTORY_SETTINGS",
      entity: "settings",
      entityId: "default",
      metadata: {
        company_name,
        contact_phone,
        contact_email,
        address,
        social_links,
        studio_updated: !!cleanStudioConfig,
      },
    });

    try {
      revalidatePath("/", "layout");
      revalidatePath("/");
      revalidatePath("/products");
      revalidatePath("/portfolio");
      revalidatePath("/catalog");
      revalidatePath("/design-submission");
      revalidatePath("/api/settings");
    } catch (e) {
      console.warn("Settings revalidation error:", e);
    }

    return NextResponse.json({ 
      success: true, 
      settings: {
        ...updated,
        studio_config: cleanStudioConfig || mergeStudioConfig(updated.studio_config),
        design_pricing: derivedPricing,
      } 
    });
  } catch (err: any) {
    console.error("Update settings error:", err);
    const status = err.status || 500;
    return NextResponse.json({ error: status < 500 ? err.message || "Failed to update settings" : "Failed to update settings" }, { status });
  }
}
