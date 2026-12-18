/**
 * Product Types & Type-Specific Validation for:
 * - paper_bag
 * - corrugated_box
 * - safety_box
 */

export type ProductType = "paper_bag" | "corrugated_box" | "safety_box";

export const PRODUCT_TYPES: ProductType[] = ["paper_bag", "corrugated_box", "safety_box"];

export const PRODUCT_TYPE_LABELS: Record<ProductType, { en: string; am: string; om: string }> = {
  paper_bag: { en: "Paper Bags", am: "የወረቀት ቦርሳዎች", om: "Boorsaa Waraqaa" },
  corrugated_box: { en: "Corrugated Boxes", am: "የካርቶን ሳጥኖች", om: "Saanduqa Kaartoonii" },
  safety_box: { en: "Safety Boxes", am: "የደህንነት ሳጥኖች", om: "Saanduqa Nageenyaa" },
};

export const SAFETY_BOX_CAPACITIES = ["2.5L", "5L", "10L", "20L"] as const;
export const SAFETY_BOX_QUANTITIES = [100, 250, 500, 1000, 2500] as const;

export const CORRUGATED_FLUTE_GRADES = ["E", "B", "C", "BC"] as const;
export const CORRUGATED_CLOSURE_TYPES = ["Self-locking", "Tape seal", "RSC Flap"] as const;

export function normalizeProductType(raw: unknown): ProductType {
  const val = String(raw || "").trim().toLowerCase();
  if (val === "corrugated_box" || val === "safety_box" || val === "paper_bag") {
    return val;
  }
  return "paper_bag";
}

export function isValidProductType(raw: unknown): raw is ProductType {
  return raw === "paper_bag" || raw === "corrugated_box" || raw === "safety_box";
}

export function studioLink(product: { name: string; product_type?: ProductType; id?: string; quantity?: number; specs?: Record<string,unknown>; specs_json?: Record<string,unknown> }) {
  const q = new URLSearchParams({ preset: product.name, type: normalizeProductType(product.product_type) });
  if (product.id) q.set("product", product.id);
  if (product.quantity) q.set("quantity", String(product.quantity));
  const specs=product.specs_json || product.specs || {};
  for(const k of ["length_mm","width_mm","height_mm","flute_grade","closure_type","capacity"]) if(typeof specs[k] === "string" || typeof specs[k] === "number") q.set(k,String(specs[k]));
  return `/design-submission?${q}`;
}

export function parseNumericQuantity(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isSafeInteger(raw)) return raw;
  if (typeof raw === "string") {
    const digits = raw.trim().match(/^(\d{1,3}(?:,\d{3})+|\d+)(?:\s*(?:pcs|units)(?:\s*\(custom\))?)?$/i)?.[1].replaceAll(",", "");
    if (!digits) return null;
    const n = parseInt(digits, 10);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

export function validateDesignByProductType(input: {
  productType?: unknown;
  quantity?: unknown;
  gsm?: unknown;
  filePath?: unknown;
  specs?: Record<string, unknown>;
}): { ok: true; productType: ProductType; normalizedSpecs: Record<string, unknown> } | { ok: false; error: string } {
  const rawType = input.productType;
  if (rawType !== undefined && rawType !== null && !isValidProductType(rawType)) {
    return { ok: false, error: "Invalid product_type. Must be paper_bag, corrugated_box, or safety_box." };
  }
  const productType: ProductType = rawType ? (rawType as ProductType) : "paper_bag";
  const specs = input.specs && typeof input.specs === "object" && !Array.isArray(input.specs)
    ? { ...input.specs }
    : {};

  if (productType === "paper_bag") {
    if (input.gsm !== undefined && input.gsm !== null) {
      const parsedGsm = Number(input.gsm);
      if (!Number.isFinite(parsedGsm) || parsedGsm < 30 || parsedGsm > 1500) {
        return { ok: false, error: "Invalid GSM paper weight value." };
      }
    }
    return { ok: true, productType, normalizedSpecs: { ...specs, product_type: "paper_bag" } };
  }

  if (productType === "corrugated_box") {
    const fluteGrade = String(specs.flute_grade || specs.fluteGrade || "B").trim().toUpperCase();
    if (!CORRUGATED_FLUTE_GRADES.includes(fluteGrade as any)) {
      return {
        ok: false,
        error: `Invalid flute grade. Must be one of: ${CORRUGATED_FLUTE_GRADES.join(", ")}.`,
      };
    }
    const closureType = String(specs.closure_type || specs.closureType || "Self-locking").trim();
    if (!CORRUGATED_CLOSURE_TYPES.includes(closureType as any)) {
      return {
        ok: false,
        error: `Invalid closure type. Must be one of: ${CORRUGATED_CLOSURE_TYPES.join(", ")}.`,
      };
    }
    for (const dimKey of ["length_mm", "width_mm", "height_mm"] as const) {
      const val = specs[dimKey];
      if (val !== undefined && val !== null && val !== "") {
        const n = Number(val);
        if (!Number.isFinite(n) || n < 30 || n > 3000) {
          return { ok: false, error: `Invalid ${dimKey}: must be between 30mm and 3000mm.` };
        }
      }
    }
    return {
      ok: true,
      productType,
      normalizedSpecs: {
        ...specs,
        product_type: "corrugated_box",
        flute_grade: fluteGrade,
        closure_type: closureType,
      },
    };
  }

  // safety_box: fixed capacities & quantity only, no free artwork, no certification claims without docs
  const capacity = String(specs.capacity || "").trim();
  if (!SAFETY_BOX_CAPACITIES.includes(capacity as any)) {
    return {
      ok: false,
      error: `Safety boxes require a fixed capacity: ${SAFETY_BOX_CAPACITIES.join(", ")}.`,
    };
  }

  const qtyNum = parseNumericQuantity(input.quantity);
  if (!qtyNum || !SAFETY_BOX_QUANTITIES.includes(qtyNum as any)) {
    return {
      ok: false,
      error: `Safety boxes only allow fixed quantities: ${SAFETY_BOX_QUANTITIES.join(", ")}.`,
    };
  }

  const fp = typeof input.filePath === "string" ? input.filePath.trim() : "";
  const hasFreeArtwork =
    (fp !== "" && fp !== "spec-draft-pending-artwork" && fp !== "standard-safety-box") ||
    Boolean(specs.logo_file_path) ||
    Boolean(specs.reference_image_path) ||
    Boolean(specs.dieline_file_path);

  if (hasFreeArtwork) {
    return {
      ok: false,
      error: "Safety boxes do not support free artwork uploads; standard regulatory print applies.",
    };
  }

  const certClaim = String(specs.certification_claim || "").trim();
  const certDocs = Array.isArray(specs.certification_docs)
    ? specs.certification_docs.filter((d) => typeof d === "string" && d.trim().length > 0)
    : [];

  if (certClaim && certDocs.length === 0) {
    return {
      ok: false,
      error: "Certification claims are not allowed for safety boxes unless supporting documents are supplied.",
    };
  }

  return {
    ok: true,
    productType: "safety_box",
    normalizedSpecs: {
      ...specs,
      product_type: "safety_box",
      capacity,
      fixed_quantity: qtyNum,
      certification_claim: certClaim || null,
      certification_docs: certDocs,
    },
  };
}

export function validateProductCatalogSpecs(input: {
  productType?: unknown;
  specs?: Record<string, unknown>;
}): { ok: true; productType: ProductType; normalizedSpecs: Record<string, unknown> } | { ok: false; error: string } {
  const rawType = input.productType;
  if (rawType !== undefined && rawType !== null && !isValidProductType(rawType)) {
    return { ok: false, error: "Invalid product_type." };
  }
  const productType: ProductType = rawType ? (rawType as ProductType) : "paper_bag";
  const specs = input.specs && typeof input.specs === "object" && !Array.isArray(input.specs)
    ? { ...input.specs }
    : {};

  if (productType === "safety_box") {
    const capacity = String(specs.capacity || "").trim();
    if (!SAFETY_BOX_CAPACITIES.some(c=>c===capacity)) {
      return { ok: false, error: `Safety box capacity must be one of: ${SAFETY_BOX_CAPACITIES.join(", ")}.` };
    }
    const certClaim = String(specs.certification_claim || "").trim();
    const certDocs = Array.isArray(specs.certification_docs)
      ? specs.certification_docs.filter((d) => typeof d === "string" && d.trim().length > 0)
      : [];
    if (certClaim && certDocs.length === 0) {
      return {
        ok: false,
        error: "Certification claims require supplied certification documents.",
      };
    }
  }

  if (productType === "corrugated_box") return validateDesignByProductType({productType,specs});
  return {
    ok: true,
    productType,
    normalizedSpecs: { ...specs, product_type: productType },
  };
}
