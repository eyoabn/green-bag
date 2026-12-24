import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit } from "@/utils/rateLimit";
import { requireUser } from "@/utils/roles";
import { pool } from "@/utils/db";
import { settlementSummary } from "@/utils/settlement";
import { mergeStudioConfig } from "@/utils/designPricing";

type Lang = "en" | "am" | "om";

interface SuggestedAction {
  label: string;
  href: string;
}

interface UserOrderRow {
  id: string;
  order_number: string;
  status: string;
  total_price: string | number;
  updated_at: string;
  customer_name?: string;
  customer_email?: string;
}

interface UserDesignRow {
  id: string;
  title: string;
  product_type: string;
  status: string;
  quoted_price: string | number | null;
  linked_order_id: string | null;
  specs_json: Record<string, any> | null;
  updated_at: string;
  customer_name?: string;
  customer_email?: string;
}

interface PublicCatalogSummary {
  companyName: string;
  contactPhone: string;
  contactEmail: string;
  address: string;
  enabledProductTypes: string[];
  showcaseSamples: Array<{ name: string; category: string; product_type: string | null; client_name: string | null }>;
  upcomingWorkshops: Array<{ title: string; type: string; starts_at: string; location: string | null; price: number }>;
  bankAccounts: Array<{ bank_name: string; account_name: string; account_number: string }>;
}

interface LiveContext {
  accessLevel: "guest" | "customer" | "teacher" | "admin";
  signedIn: boolean;
  userId?: string;
  role?: string;
  fullName?: string;
  email?: string;
  unreadNotifications?: number;
  orders: UserOrderRow[];
  designs: Array<UserDesignRow & { outstanding?: number | null; received?: number }>;
  publicKnowledge: PublicCatalogSummary;
  adminData?: {
    counts: {
      pendingDesigns: number;
      pendingOrders: number;
      pendingBalances: number;
      totalCustomers: number;
    };
    recentDesigns: Array<{
      id: string;
      title: string;
      status: string;
      quoted_price: number | null;
      customer_name: string;
      customer_email: string;
      stage: string | null;
      balance_status: string | null;
    }>;
    recentOrders: Array<{
      id: string;
      order_number: string;
      status: string;
      total_price: number;
      customer_name: string;
      customer_email: string;
    }>;
    matchedRecords: Array<{
      kind: "design" | "order" | "user";
      summary: string;
      href?: string;
    }>;
  };
}

const requestSchema = z.object({
  message: z.string().trim().min(1).max(1000),
  lang: z.enum(["en", "am", "om"]).default("en"),
  currentPath: z.string().max(200).optional(),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().max(1000),
      })
    )
    .max(12)
    .optional(),
});

const SYSTEM_PROMPT = `You are the intelligent AI Agent for Ethiopia Arenguade Paper Product (Arenguade Packaging & Craft Academy) in Addis Ababa, Ethiopia.
You have deep live knowledge of the entire system (PUBLIC_KNOWLEDGE + LIVE_USER_CONTEXT) and enforce strict role-based privacy boundaries.
this web is built by a brilliant developer Eyoab Nigusie
PRIVACY & PERMISSION RULES (CRITICAL):
1. Check LIVE_USER_CONTEXT.accessLevel:
   - "guest": Can ONLY discuss public platform info (products showcase, Design Studio pricing/options, Craft Academy, contact info, how to register/login). NEVER reveal any user account data. Tell them to sign in to check personal orders.
   - "customer" or "teacher": Can see and discuss ONLY their own orders, design briefs, balances, enrollments, and notifications in LIVE_USER_CONTEXT.
     STRICT RESTRICTION: If a customer/teacher asks for another person's or another company's account, order, phone, email, or balance (e.g., "Show me Bethel Dental Clinic's order" when it is not in their own designs/orders), you MUST refuse politely and explain that for privacy, only Administrators can access other customers' accounts.
   - "admin": Has full operational access to ALL accounts, designs, orders, payment verifications, and matchedRecords in ADMIN_LIVE_DATA.
     EXCEPTIONS EVEN FOR ADMIN: Never expose passwords, password hashes, API keys, service-role secrets, or raw internal tokens.
2. SAFE EXCEPTIONS & OUT-OF-SCOPE REQUESTS:
   - If the user asks something completely unrelated to Arenguade (like setting a phone alarm, weather, medical advice, etc.), answer briefly and politely that you are the Arenguade Packaging & Craft Academy AI Agent and cannot perform external device actions like setting alarms, then offer how you can help on the platform.
   - Never hallucinate orders, prices, or statuses not present in LIVE_USER_CONTEXT.

LANGUAGE & CONVERSATION STYLE:
- Always reply in the language the user is asking for or writing in:
  - If they ask "speak in Amharic" / "help me in Amharic" or write in Ge'ez script, reply in natural, warm Amharic (አማርኛ).
  - If they ask for Afaan Oromo or write in Afaan Oromo, reply in natural Afaan Oromo.
  - Otherwise reply in clear, engaging, friendly English.
- Never repeat the same canned menu twice. Be conversational, direct, and cite exact order numbers, design titles, ETB amounts, and links.`;

function detectEffectiveLang(message: string, uiLang: Lang): Lang {
  if (/[\u1200-\u137F]/.test(message)) return "am";
  const lower = message.toLowerCase();
  if (/\b(amharic|amharich|amharinya|amarigna)\b/.test(lower)) return "am";
  if (/\b(oromo|afaan oromo|afan oromo|oromiffa)\b/.test(lower)) return "om";
  if (/\b(akkam|nagaa|fayyaa|galatoomi|maali|eessa|ajaja|kaffaltii|dizaayinii|istudiyoo|kaataaloogii)\b/.test(lower)) {
    return "om";
  }
  return uiLang;
}

async function fetchPublicKnowledge(): Promise<PublicCatalogSummary> {
  const fallback: PublicCatalogSummary = {
    companyName: "Ethiopia Arenguade Paper Product",
    contactPhone: "+251 911 223 344",
    contactEmail: "info@arenguadepaper.com",
    address: "Bole Sub-City, Woreda 03, Addis Ababa, Ethiopia",
    enabledProductTypes: ["paper_bag", "corrugated_box", "safety_box"],
    showcaseSamples: [],
    upcomingWorkshops: [],
    bankAccounts: [],
  };

  try {
    const [settingsRes, productsRes, classesRes, banksRes] = await Promise.all([
      pool.query<{
        company_name: string | null;
        contact_phone: string | null;
        contact_email: string | null;
        address: string | null;
        studio_config: any;
      }>(
        `SELECT company_name, contact_phone, contact_email, address, studio_config
         FROM public.settings
         WHERE id IN ('default', 'company')
         ORDER BY updated_at DESC
         LIMIT 1`
      ),
      pool.query<{ name: string; category: string; product_type: string | null; client_name: string | null }>(
        `SELECT name, category, product_type, client_name
         FROM public.products
         WHERE is_active = true
         ORDER BY created_at DESC
         LIMIT 12`
      ),
      pool.query<{ title: string; type: string; starts_at: string; location: string | null; price: string | number }>(
        `SELECT title, type, starts_at, location, price
         FROM public.class_sessions
         WHERE status IN ('scheduled', 'upcoming', 'live')
         ORDER BY starts_at ASC
         LIMIT 5`
      ),
      pool.query<{ bank_name: string; account_name: string; account_number: string }>(
        `SELECT bank_name, account_name, account_number
         FROM public.bank_accounts
         WHERE is_active = true
         ORDER BY created_at ASC
         LIMIT 5`
      ),
    ]);

    const s = settingsRes.rows[0];
    const studio = mergeStudioConfig(s?.studio_config);
    return {
      companyName: s?.company_name || fallback.companyName,
      contactPhone: s?.contact_phone || fallback.contactPhone,
      contactEmail: s?.contact_email || fallback.contactEmail,
      address: s?.address || fallback.address,
      enabledProductTypes: studio.product_types.filter((p) => p.enabled !== false).map((p) => p.name),
      showcaseSamples: productsRes.rows,
      upcomingWorkshops: classesRes.rows.map((c) => ({
        title: c.title,
        type: c.type,
        starts_at: c.starts_at,
        location: c.location,
        price: Number(c.price || 0),
      })),
      bankAccounts: banksRes.rows,
    };
  } catch (err) {
    console.warn("Assistant public knowledge lookup warning:", err);
    return fallback;
  }
}

function extractSearchTerms(message: string): string[] {
  const stop = new Set([
    "show", "find", "check", "where", "what", "who", "when", "which", "about", "order", "orders",
    "design", "designs", "account", "accounts", "customer", "customers", "user", "users",
    "status", "balance", "payment", "please", "tell", "give", "their", "this", "that", "from", "with",
  ]);
  const tokens = message
    .replace(/[^\p{L}\p{N}@._-]/gu, " ")
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3 && !stop.has(t.toLowerCase()));
  return Array.from(new Set(tokens)).slice(0, 4);
}

async function fetchLiveUserContext(message: string): Promise<LiveContext> {
  const [user, publicKnowledge] = await Promise.all([
    requireUser().catch(() => null),
    fetchPublicKnowledge(),
  ]);

  if (!user) {
    return {
      accessLevel: "guest",
      signedIn: false,
      orders: [],
      designs: [],
      publicKnowledge,
    };
  }

  try {
    const [ordersRes, designsRes, notifRes] = await Promise.all([
      pool.query<UserOrderRow>(
        `SELECT id, order_number, status, total_price, updated_at
         FROM public.orders
         WHERE buyer_id = $1
         ORDER BY updated_at DESC
         LIMIT 8`,
        [user.id]
      ),
      pool.query<UserDesignRow>(
        `SELECT id, title, product_type, status, quoted_price, linked_order_id, specs_json, updated_at
         FROM public.designs
         WHERE submitted_by = $1
         ORDER BY updated_at DESC
         LIMIT 8`,
        [user.id]
      ),
      pool.query<{ c: string }>(
        `SELECT count(*)::text AS c FROM public.notifications WHERE user_id = $1 AND is_read = false`,
        [user.id]
      ),
    ]);

    const enrichedDesigns: LiveContext["designs"] = [];
    for (const d of designsRes.rows) {
      let outstanding: number | null = null;
      let received = 0;
      if (d.linked_order_id) {
        const payRes = await pool.query<{ kind: string; amount: string }>(
          `SELECT kind, amount FROM public.product_payments WHERE order_id = $1`,
          [d.linked_order_id]
        );
        const linkedOrd = ordersRes.rows.find((o) => o.id === d.linked_order_id);
        const total = linkedOrd ? Number(linkedOrd.total_price) : Number(d.quoted_price || 0);
        if (total > 0) {
          const summary = settlementSummary(
            { total_price: total, product_payments: payRes.rows },
            d.specs_json?.balance_receipt?.status
          );
          outstanding = summary.due;
          received = summary.received;
        }
      }
      enrichedDesigns.push({ ...d, outstanding, received });
    }

    let adminData: LiveContext["adminData"] | undefined;
    if (user.role === "admin") {
      const [dCount, oCount, bCount, uCount, recentD, recentO] = await Promise.all([
        pool.query<{ c: string }>(`SELECT count(*)::text AS c FROM public.designs WHERE status IN ('new', 'under_review', 'reviewing', 'payment_submitted')`),
        pool.query<{ c: string }>(`SELECT count(*)::text AS c FROM public.orders WHERE status = 'pending_verification'`),
        pool.query<{ c: string }>(`SELECT count(*)::text AS c FROM public.designs WHERE specs_json->'balance_receipt'->>'status' = 'pending'`),
        pool.query<{ c: string }>(`SELECT count(*)::text AS c FROM public.profiles WHERE role = 'customer'`),
        pool.query<any>(
          `SELECT d.id, d.title, d.status, d.quoted_price, d.specs_json, p.full_name AS customer_name, p.email AS customer_email
           FROM public.designs d
           LEFT JOIN public.profiles p ON p.id = d.submitted_by
           ORDER BY d.updated_at DESC
           LIMIT 10`
        ),
        pool.query<any>(
          `SELECT o.id, o.order_number, o.status, o.total_price, p.full_name AS customer_name, p.email AS customer_email
           FROM public.orders o
           LEFT JOIN public.profiles p ON p.id = o.buyer_id
           ORDER BY o.updated_at DESC
           LIMIT 10`
        ),
      ]);

      const matchedRecords: NonNullable<LiveContext["adminData"]>["matchedRecords"] = [];
      const terms = extractSearchTerms(message);
      for (const term of terms) {
        const pattern = `%${term}%`;
        const [mDesigns, mOrders, mUsers] = await Promise.all([
          pool.query<any>(
            `SELECT d.id, d.title, d.status, d.quoted_price, p.full_name, p.email
             FROM public.designs d
             LEFT JOIN public.profiles p ON p.id = d.submitted_by
             WHERE d.title ILIKE $1 OR p.full_name ILIKE $1 OR p.email ILIKE $1
             ORDER BY d.updated_at DESC
             LIMIT 3`,
            [pattern]
          ),
          pool.query<any>(
            `SELECT o.id, o.order_number, o.status, o.total_price, p.full_name, p.email
             FROM public.orders o
             LEFT JOIN public.profiles p ON p.id = o.buyer_id
             WHERE o.order_number ILIKE $1 OR p.full_name ILIKE $1 OR p.email ILIKE $1
             ORDER BY o.updated_at DESC
             LIMIT 3`,
            [pattern]
          ),
          pool.query<any>(
            `SELECT id, full_name, email, role, is_active
             FROM public.profiles
             WHERE full_name ILIKE $1 OR email ILIKE $1
             LIMIT 3`,
            [pattern]
          ),
        ]);

        for (const r of mDesigns.rows) {
          matchedRecords.push({
            kind: "design",
            summary: `Design "${r.title}" (${r.status}${r.quoted_price ? `, ${Number(r.quoted_price).toLocaleString()} ETB` : ""}) by ${r.full_name || "Customer"} (${r.email || "no email"})`,
            href: `/admin/designs?focus=${r.id}`,
          });
        }
        for (const r of mOrders.rows) {
          matchedRecords.push({
            kind: "order",
            summary: `Order ${r.order_number} (${r.status}, ${Number(r.total_price).toLocaleString()} ETB) for ${r.full_name || "Customer"} (${r.email || "no email"})`,
            href: `/admin/orders`,
          });
        }
        for (const r of mUsers.rows) {
          matchedRecords.push({
            kind: "user",
            summary: `Account ${r.full_name} (${r.email}, role: ${r.role}, active: ${r.is_active})`,
            href: `/admin/users`,
          });
        }
      }

      adminData = {
        counts: {
          pendingDesigns: Number(dCount.rows[0]?.c || 0),
          pendingOrders: Number(oCount.rows[0]?.c || 0),
          pendingBalances: Number(bCount.rows[0]?.c || 0),
          totalCustomers: Number(uCount.rows[0]?.c || 0),
        },
        recentDesigns: recentD.rows.map((r: Record<string, any>) => ({
          id: r.id,
          title: r.title,
          status: r.status,
          quoted_price: r.quoted_price ? Number(r.quoted_price) : null,
          customer_name: r.customer_name || "Customer",
          customer_email: r.customer_email || "",
          stage: r.specs_json?.production_stage || null,
          balance_status: r.specs_json?.balance_receipt?.status || null,
        })),
        recentOrders: recentO.rows.map((r: Record<string, any>) => ({
          id: r.id,
          order_number: r.order_number,
          status: r.status,
          total_price: Number(r.total_price || 0),
          customer_name: r.customer_name || "Customer",
          customer_email: r.customer_email || "",
        })),
        matchedRecords: matchedRecords.slice(0, 8),
      };
    }

    return {
      accessLevel: user.role as LiveContext["accessLevel"],
      signedIn: true,
      userId: user.id,
      role: user.role,
      fullName: user.full_name,
      email: user.email,
      unreadNotifications: Number(notifRes.rows[0]?.c || 0),
      orders: ordersRes.rows,
      designs: enrichedDesigns,
      publicKnowledge,
      adminData,
    };
  } catch (err) {
    console.error("Assistant context lookup failed:", err);
    return {
      accessLevel: user.role as LiveContext["accessLevel"],
      signedIn: true,
      userId: user.id,
      role: user.role,
      fullName: user.full_name,
      orders: [],
      designs: [],
      publicKnowledge,
    };
  }
}

async function maybeExecuteSafeAction(message: string, ctx: LiveContext): Promise<string | null> {
  if (!ctx.signedIn || !ctx.userId) return null;
  const q = message.toLowerCase();
  if (/(mark|clear).*(notification|notifications).*read/.test(q)) {
    try {
      await pool.query(`UPDATE public.notifications SET is_read = true WHERE user_id = $1 AND is_read = false`, [ctx.userId]);
      return "Done — I've marked all of your unread notifications as read.";
    } catch {
      return null;
    }
  }
  return null;
}

function buildSmartResponse(
  message: string,
  lang: Lang,
  ctx: LiveContext,
  history: Array<{ role: "user" | "assistant"; content: string }> = []
): { reply: string; suggestedActions: SuggestedAction[] } {
  const q = message.toLowerCase().trim();
  const firstName = ctx.fullName?.split(" ")[0] || "";
  const lastAssistantMsg = [...history].reverse().find((h) => h.role === "assistant")?.content || "";

  // 0. Language switch request ("do you help me in amharic", "i mean amharic language", "speak oromo")
  if (/\b(amharic|amharich|amharinya|amarigna|speak amharic|in amharic)\b/.test(q) || /\b(afaan oromo|afan oromo|oromiffa|in oromo)\b/.test(q)) {
    if (lang === "om") {
      return {
        reply: `Eeyyee ${firstName}! Afaan Oromootiin isin gargaaruu nan danda'a. Waa'ee Istudiyoo Dizaayinii, kaataaloogii, ykn ajaja keessanii maal isin gargaaru?`,
        suggestedActions: [
          { label: "Istudiyoo Dizaayinii", href: "/design-submission" },
          { label: "Kaataaloogii Ilaali", href: "/products" },
        ],
      };
    }
    return {
      reply: `አዎ ${firstName}! በአማርኛ መነጋገርና መርዳት እችላለሁ። ስለ ትዕዛዝዎ ሁኔታ፣ ስለ 3D ዲዛይን ስቱዲዮ፣ ስለ ካታሎጉ ወይም ስለ ማንኛውም አገልግሎታችን ይጠይቁኝ!`,
      suggestedActions: [
        { label: "ዲዛይን ስቱዲዮ", href: "/design-submission" },
        { label: "የማሳያ ካታሎግ", href: "/products" },
        { label: "ትዕዛዞቼ", href: ctx.signedIn ? "/dashboard/designs" : "/login" },
      ],
    };
  }

  // 1. Out-of-scope requests (alarms, weather, unrelated topics)
  if (/\b(alarm|timer|weather|volcano|medication|medicine|football|soccer|recipe|joke|music)\b/.test(q)) {
    const outOfScope: Record<Lang, string> = {
      en: "I'm the Arenguade Packaging & Craft Academy assistant, so I can't set device alarms or look up unrelated topics. However, I can help you design custom bags/boxes, track your factory orders & balances, check Craft Academy classes, or manage your account!",
      am: "እኔ የአረንጓዴ ፓኬጂንግ እና የዕደ ጥበብ አካዳሚ ረዳት ነኝ፤ ስለዚህ እንደ አላርም ማስተካከል ያሉ የስልክ ተግባራትን መስራት አልችልም። ነገር ግን ብጁ ማሸጊያ በማዘዝ፣ ትዕዛዝ በመከታተል ወይም ስለ አካዳሚው መረጃ ልረዳዎት እችላለሁ!",
      om: "Ani gargaaraa Arenguade Packaging waanan ta'eef alaarmii dhaabuu ykn dhimma alaa hojjechuu hin danda'u. Garuu dizaayinii paakeejingii, hordoffii ajajaa fi barnoota akaadaamii irratti isin gargaaruu nan danda'a!",
    };
    return {
      reply: outOfScope[lang],
      suggestedActions: [
        { label: lang === "am" ? "ዲዛይን ስቱዲዮ" : lang === "om" ? "Istudiyoo Dizaayinii" : "Design Studio", href: "/design-submission" },
      ],
    };
  }

  // 2. Greetings
  const isGreeting =
    /^(hey|hi|hello|hola|selam|salam|akkam|good\s*(morning|afternoon|evening)|how are you|are you (there|here)|you there|anyone there|testing|test)[\s!?.]*$/i.test(q) ||
    (/(ሰላም|እንዴት|እንደት|ደህና|ነሽ|ነህ|ነስህ|akkam|nagaa|fayyaa)/.test(q) && q.length < 40);

  if (isGreeting) {
    const greetings: Record<Lang, string> = {
      en: ctx.signedIn
        ? ctx.role === "admin" && ctx.adminData
          ? `Hey ${firstName}! Ready to assist. Right now there are ${ctx.adminData.counts.pendingDesigns} pending design(s), ${ctx.adminData.counts.pendingOrders} order(s) awaiting verification, and ${ctx.adminData.counts.pendingBalances} balance receipt(s) to review.`
          : `Hey ${firstName}! I'm doing great. You currently have ${ctx.designs.length} design brief(s) and ${ctx.orders.length} order(s) on your account — how can I help you today?`
        : "Hey! I'm your Arenguade Packaging Assistant. Ask me about our custom bags & boxes, Design Studio pricing, Showcase Catalog, or sign in to track your orders.",
      am: ctx.signedIn
        ? `ሰላም ${firstName}! በጣም ደህና ነኝ። በአካውንትዎ ላይ ${ctx.designs.length} የዲዛይን ጥያቄ(ዎች) እና ${ctx.orders.length} ትዕዛዝ(ዎች) አሉ። ዛሬ በምን ልርዳዎት?`
        : "ሰላም! እንኳን ወደ አረንጓዴ ፓኬጂንግ በደህና መጡ። ስለ ብጁ ማሸጊያ፣ ዲዛይን ስቱዲዮ ወይም የትዕዛዝ አሰራር ማንኛውንም ጥያቄ ይጠይቁኝ!",
      om: ctx.signedIn
        ? `Akkam ${firstName}! Fayyaa koo ti. Akkaawuntii keessan irratti dizaayinii ${ctx.designs.length} fi ajaja ${ctx.orders.length} qabdu. Har'a maaliin isin gargaaru?`
        : "Akkam! Baga gara Arenguade Packaging nagaan dhuftan. Waa'ee paakeejingii, Istudiyoo Dizaayinii ykn ajajaa na gaafadhaa!",
    };
    return {
      reply: greetings[lang],
      suggestedActions: ctx.signedIn
        ? ctx.role === "admin"
          ? [
              { label: "Admin Designs", href: "/admin/designs" },
              { label: "Admin Orders", href: "/admin/orders" },
            ]
          : [
              { label: lang === "am" ? "ዲዛይኖቼ" : lang === "om" ? "Dizaayinii Koo" : "My Custom Designs", href: "/dashboard/designs" },
              { label: lang === "am" ? "ዲዛይን ስቱዲዮ" : lang === "om" ? "Istudiyoo Dizaayinii" : "Design Studio", href: "/design-submission" },
            ]
        : [
            { label: lang === "am" ? "ዲዛይን ስቱዲዮ" : lang === "om" ? "Istudiyoo Dizaayinii" : "Design Studio", href: "/design-submission" },
            { label: lang === "am" ? "ካታሎግ ይመልከቱ" : lang === "om" ? "Kaataaloogii Ilaali" : "Showcase Catalog", href: "/products" },
          ],
    };
  }

  // 3. Cross-Account Privacy Restriction vs Admin Cross-Account Access
  const asksOtherAccount =
    /\b(other|another|someone|anyone|all users|all customers|customer's|bethel|company's)\b.*\b(account|order|orders|design|designs|email|phone|balance)\b/.test(q) ||
    /\b(list|show|get|access)\b.*\b(all|other)\b.*\b(orders|designs|users|accounts)\b/.test(q);

  if (asksOtherAccount) {
    if (ctx.role === "admin" && ctx.adminData) {
      const matches = ctx.adminData.matchedRecords;
      if (matches.length > 0) {
        return {
          reply: `Admin Lookup Results:\n• ${matches.map((m) => m.summary).join("\n• ")}`,
          suggestedActions: matches
            .filter((m) => m.href)
            .slice(0, 3)
            .map((m) => ({ label: `Open ${m.kind}`, href: m.href! })),
        };
      }
      const recent = ctx.adminData.recentDesigns.slice(0, 3);
      return {
        reply: `Admin Overview (${ctx.adminData.counts.totalCustomers} customers): ${ctx.adminData.counts.pendingDesigns} pending design(s), ${ctx.adminData.counts.pendingOrders} pending order(s), ${ctx.adminData.counts.pendingBalances} balance receipt(s) awaiting verification. Latest briefs: ${recent.map((d) => `"${d.title}" by ${d.customer_name} (${d.status})`).join("; ")}.`,
        suggestedActions: [
          { label: "Admin Designs", href: "/admin/designs" },
          { label: "Admin Users", href: "/admin/users" },
        ],
      };
    }

    const denied: Record<Lang, string> = {
      en: "For customer privacy and security, I can only access your own orders, designs, and balances. Only Administrators have permission to look up other customers' accounts.",
      am: "ለደንበኞች ግላዊነት እና ደህንነት ሲባል የእርስዎን ትዕዛዞች እና ዲዛይኖች ብቻ ማየት እችላለሁ። የሌሎች ሰዎችን አካውንት ማየት የሚችሉት አስተዳዳሪዎች (Admin) ብቻ ናቸው።",
      om: "Nageenya fi iccitii maamiltootaa eeguuf ajajaa fi dizaayinii keessan qofa ilaaluu nan danda'a. Akkaawuntii nama biraa ilaaluu kan danda'an Admin qofa.",
    };
    return {
      reply: denied[lang],
      suggestedActions: [{ label: "My Designs", href: "/dashboard/designs" }],
    };
  }

  // 4. Admin Matched Records Lookup
  if (ctx.role === "admin" && ctx.adminData && ctx.adminData.matchedRecords.length > 0) {
    const matches = ctx.adminData.matchedRecords;
    return {
      reply: `Here is what I found in the system:\n• ${matches.map((m) => m.summary).join("\n• ")}`,
      suggestedActions: matches
        .filter((m) => m.href)
        .slice(0, 3)
        .map((m) => ({ label: `Open ${m.kind}`, href: m.href! })),
    };
  }

  // 5. Orders / Designs / Balances / Admin Queues (require real order/design keywords — NOT bare "where")
  if (/\b(order|orders|track|tracking|my design|my designs|balance|outstanding|paid|payment|receipt|delivery|arn-|queue|pending)\b/.test(q) || /(ትዕዛዝ|ክፍያ|ደረሰኝ|ajaja|kaffaltii)/.test(q)) {
    if (!ctx.signedIn) {
      const msg: Record<Lang, string> = {
        en: "Please sign in first so I can check your live orders, production stages, delivery location, and remaining ETB balance.",
        am: "የእርስዎን ትዕዛዞች፣ የምርት ደረጃ እና ቀሪ ክፍያ ለማየት እባክዎ መጀመሪያ ይግቡ።",
        om: "Ajaja keessan, sadarkaa oomishaa fi kaffaltii hafe ilaaluuf jalqaba seenaa.",
      };
      return {
        reply: msg[lang],
        suggestedActions: [{ label: lang === "am" ? "ይግቡ" : lang === "om" ? "Seeni" : "Sign In", href: "/login?returnTo=/dashboard/designs" }],
      };
    }

    if (ctx.role === "admin" && ctx.adminData && /\b(admin|queue|pending|verify|review|all)\b/.test(q)) {
      const { pendingDesigns, pendingOrders, pendingBalances } = ctx.adminData.counts;
      return {
        reply: `Admin Queue: ${pendingDesigns} design brief(s) awaiting review/quote, ${pendingOrders} order(s) pending deposit verification, and ${pendingBalances} final balance receipt(s) waiting for bank verification.`,
        suggestedActions: [
          { label: "Admin Designs", href: "/admin/designs" },
          { label: "Admin Orders", href: "/admin/orders" },
          { label: "Admin Payments", href: "/admin/payments" },
        ],
      };
    }

    const actions: SuggestedAction[] = [];
    const lines: string[] = [];

    if (ctx.orders.length > 0) {
      const latest = ctx.orders[0];
      lines.push(
        lang === "am"
          ? `የቅርብ ጊዜ ትዕዛዝዎ ${latest.order_number} "${latest.status.replaceAll("_", " ")}" ደረጃ ላይ ነው (${Number(latest.total_price).toLocaleString()} ETB)።`
          : lang === "om"
          ? `Ajajni keessan ${latest.order_number} sadarkaa "${latest.status.replaceAll("_", " ")}" irra jira (${Number(latest.total_price).toLocaleString()} ETB).`
          : `Order ${latest.order_number} is "${latest.status.replaceAll("_", " ")}" (${Number(latest.total_price).toLocaleString()} ETB).`
      );
      actions.push({ label: `Track ${latest.order_number}`, href: `/dashboard/orders/${latest.id}` });
    }

    if (ctx.designs.length > 0) {
      const d = ctx.designs[0];
      const stage = d.specs_json?.production_stage ? ` · Stage: ${String(d.specs_json.production_stage).replaceAll("_", " ")}` : "";
      const loc = d.specs_json?.current_location ? ` · Location: ${d.specs_json.current_location}` : "";
      const bal =
        typeof d.outstanding === "number" && d.outstanding > 0
          ? ` · Balance due: ${d.outstanding.toLocaleString()} ETB`
          : d.outstanding === 0
          ? " · Paid in full"
          : "";
      lines.push(`Design "${d.title}": ${d.status.replaceAll("_", " ")}${stage}${loc}${bal}.`);
      actions.push({ label: "Open Design Tracker", href: `/dashboard/designs?id=${d.id}` });
    }

    if (lines.length === 0) {
      const empty: Record<Lang, string> = {
        en: "You don't have any design briefs or orders on your account yet. Open the Design Studio to configure your first custom packaging batch!",
        am: "በአካውንትዎ ላይ እስካሁን ምንም የዲዛይን ጥያቄ ወይም ትዕዛዝ የለም። የመጀመሪያውን ትዕዛዝ ለመጀመር ዲዛይን ስቱዲዮን ይክፈቱ!",
        om: "Akkaawuntii keessan irratti hanga ammaatti dizaayinii ykn ajaja hin qabdan. Ajaja jalqabaa eegaluuf Istudiyoo Dizaayinii banaa!",
      };
      return {
        reply: empty[lang],
        suggestedActions: [{ label: "Open Design Studio", href: "/design-submission" }],
      };
    }

    return { reply: lines.join(" "), suggestedActions: actions };
  }

  // 6. Project Overview / Contact / Bank Accounts
  if (/(project|about|arenguade|what is|who are|contact|phone|email|address|bank|ፕሮጀክት|ስለ|ምንድነው|አድራሻ|ስልክ|ባንክ|waa'ee|maali)/.test(q)) {
    const types = ctx.publicKnowledge.enabledProductTypes.join(", ");
    const banks = ctx.publicKnowledge.bankAccounts.map((b) => `${b.bank_name} (${b.account_number})`).join(", ");
    const about: Record<Lang, string> = {
      en: `${ctx.publicKnowledge.companyName} (${ctx.publicKnowledge.address}) manufactures custom ${types}. Browse client-branded samples in the Showcase Catalog (/products), customize specs & get instant estimates in the 3D Design Studio (/design-submission), track production & balances in /dashboard/designs, or join Craft Academy workshops (/learn).${banks ? ` Active deposit banks: ${banks}.` : ""}`,
      am: `${ctx.publicKnowledge.companyName} (${ctx.publicKnowledge.address}) በኢትዮጵያ ውስጥ ብጁ ${types} ያመርታል። በካታሎጋችን (/products) የናሙና ስራዎችን ማየት፣ በ3D ዲዛይን ስቱዲዮ (/design-submission) የራስዎን ማዘዝ፣ የምርትና የክፍያ ሂደትን መከታተል እና በዕደ ጥበብ አካዳሚ (/learn) መማር ይችላሉ።`,
      om: `${ctx.publicKnowledge.companyName} (${ctx.publicKnowledge.address}) Itoophiyaa keessatti ${types} oomisha. Kaataaloogii (/products) keessatti agarsiisa ilaaluu, Istudiyoo Dizaayinii (/design-submission) keessatti ajajuu, fi Akaadaamii (/learn) irratti barachuu dandeessu.`,
    };
    return {
      reply: about[lang],
      suggestedActions: [
        { label: "Design Studio", href: "/design-submission" },
        { label: "Showcase Catalog", href: "/products" },
        { label: "Full Help Guide", href: "/help" },
      ],
    };
  }

  // 7. Catalog / Showcase / Cart
  if (/(catalog|showcase|cart|buy|sample|ካታሎግ|ጋሪ|ሾውኬዝ|kaataaloogii|agarsiisa)/.test(q)) {
    const sampleNames = ctx.publicKnowledge.showcaseSamples.slice(0, 3).map((s) => s.name).join(", ");
    const replies: Record<Lang, string> = {
      en: `Our Packaging Catalog (/products) is a showcase of custom packaging built for specific partner companies with their own branding${sampleNames ? ` (like ${sampleNames})` : ""}. There is no shopping cart because those items belong to other brands—click 'Customize Similar' on any item to configure your own batch in the Design Studio.`,
      am: "የማሸጊያ ካታሎጋችን (/products) ለተወሰኑ ድርጅቶች በራሳቸው ስምና ሎጎ የተሰሩ የማሳያ ናሙናዎችን ያሳያል። የሌላ ድርጅት ምርት ስለሆነ የግዢ ጋሪ የለም፤ 'ተመሳሳይ ይዘዙ' የሚለውን በመጫን በራስዎ ስም ማዘዝ ይችላሉ።",
      om: "Kaataaloogiin keenya (/products) agarsiisa paakeejingii dhaabbilee biroof maqaa isaaniitiin hojjetaman qofa dha. Kanaafuu kaartiin bittaa hin jiru—'Kan Fakkaatu Ajaji' tuquun maqaa keessaniin ajajuu dandeessu.",
    };
    return {
      reply: replies[lang],
      suggestedActions: [
        { label: "Browse Showcase", href: "/products" },
        { label: "Open Design Studio", href: "/design-submission" },
      ],
    };
  }

  // 8. Design Studio / Pricing / Specs
  if (/(design|studio|quote|custom|bag|box|corrugated|safety|gsm|price|cost|moq|ዲዛይን|ስቱዲዮ|ዋጋ|ቦርሳ|ካርቶን|dizaayinii|istudiyoo|gatii)/.test(q)) {
    const replies: Record<Lang, string> = {
      en: "In the 3D Design Studio (/design-submission), select Paper Bag, Corrugated Box, or Safety Box, pick dimensions, GSM weight, handles, print finish, and quantity to see an instant price estimate—or upload your artwork (.AI/.PDF/.PNG). Our engineers review your brief and send a formal quote.",
      am: "በ3D ዲዛይን ስቱዲዮ (/design-submission) የወረቀት ቦርሳ፣ ኮሩጌትድ ካርቶን ወይም ሴፍቲ ቦክስ መርጠው መጠን፣ GSM፣ መያዣ እና ብዛት ሲያስገቡ ግምታዊ ዋጋ ወዲያውኑ ይታያል።",
      om: "Istudiyoo Dizaayinii 3D (/design-submission) keessatti boorsaa waraqaa, kaartonii ykn safety box filachuun safartuu, GSM fi baay'ina yoo galchitan gatiin tilmaamaa battalumatti mul'ata.",
    };
    return {
      reply: replies[lang],
      suggestedActions: [{ label: "Go to Design Studio", href: "/design-submission" }],
    };
  }

  // 9. Password / Profile
  if (/(password|profile|security|reset|የይለፍ|መገለጫ|jecha darbii|piroofaayilii)/.test(q)) {
    const replies: Record<Lang, string> = {
      en: "Update your name, phone, or password anytime on your Profile page (/profile) under 'Security & Password'. If you forgot your password, click 'Forgot Password' on the login screen.",
      am: "ስምዎን፣ ስልክዎን ወይም የይለፍ ቃልዎን ለመቀየር ወደ መገለጫ ገጽ (/profile) ይሂዱ እና 'ደህንነት እና የይለፍ ቃል' ክፍልን ይጠቀሙ።",
      om: "Maqaa, bilbila ykn jecha darbii keessan jijjiiruuf fuula Piroofaayilii (/profile) banaatii kutaa 'Nageenya fi Jecha Darbii' fayyadamaa.",
    };
    return {
      reply: replies[lang],
      suggestedActions: [{ label: "Open Profile Settings", href: "/profile" }],
    };
  }

  // 10. Academy / Workshops
  if (/(learn|academy|class|workshop|live|አካዳሚ|ስልጠና|akaadaamii|leenjii)/.test(q)) {
    const count = ctx.publicKnowledge.upcomingWorkshops.length;
    const replies: Record<Lang, string> = {
      en: `Our Craft Academy offers hands-on Addis Ababa studio classes and live LiveKit masterclasses${count ? ` (${count} upcoming session(s) available now)` : ""}. Visit /learn/schedule to enroll.`,
      am: "የዕደ ጥበብ አካዳሚያችን በአዲስ አበባ በአካል የሚሰጡ እና በኦንላይን በLiveKit የሚተላለፉ ስልጠናዎችን ይሰጣል። መርሃ ግብሩን /learn/schedule ላይ ይመልከቱ።",
      om: "Akaadaamiin Ogummaa keenya leenjii qaamaan Finfinnee fi LiveKit tiin kennama. Sagantaa isaa /learn/schedule irratti ilaalaa.",
    };
    return {
      reply: replies[lang],
      suggestedActions: [{ label: "View Workshops", href: "/learn/schedule" }],
    };
  }

  // Varied intelligent fallback
  const defaults: Record<Lang, string> = {
    en: "I can help with anything on Arenguade! Try asking: 'Tell me about this project', 'Where is my latest order?', 'How do I design custom bags?', or 'How do I change my password?'",
    am: "በአረንጓዴ ፕላትፎርም ላይ በማንኛውም ነገር ልረዳዎት እችላለሁ! ለምሳሌ 'ስለ ፕሮጀክቱ ንገረኝ'፣ 'ትዕዛዜ የት ደረሰ?' ወይም 'ብጁ ቦርሳ እንዴት ልዘዝ?' ብለው ይጠይቁኝ።",
    om: "Waa'ee Arenguade irratti waan barbaaddan isin gargaaruu nan danda'a! 'Waa'ee pirojektichaa natti himi', 'Ajajni koo eessa gahe?' ykn 'Akkamittan ajaja?' jedhaa na gaafadhaa.",
  };
  const altDefaults: Record<Lang, string> = {
    en: "What would you like to do next—design custom packaging, check an order/balance, or browse our client showcase?",
    am: "ቀጥሎ ምን መስራት ይፈልጋሉ? ብጁ ማሸጊያ ማዘዝ፣ የትዕዛዝ ሁኔታ ማየት ወይም ካታሎጉን መመልከት ይችላሉ።",
    om: "Itti aansee maal hojjechuu barbaaddu? Paakeejingii ajajuu, haala ajajaa ilaaluu ykn kaataaloogii daawwachuu dandeessu.",
  };

  return {
    reply: lastAssistantMsg === defaults[lang] ? altDefaults[lang] : defaults[lang],
    suggestedActions: [
      { label: "Design Studio", href: "/design-submission" },
      { label: "Track Orders", href: ctx.signedIn ? "/dashboard/designs" : "/login" },
      { label: "Full Help Guide", href: "/help" },
    ],
  };
}

export async function POST(request: NextRequest) {
  const limit = await checkRateLimit(request, {
    limit: 30,
    windowMs: 60000,
    prefix: "assistant:chat",
  });
  if (!limit.allowed && limit.response) return limit.response;

  const raw = await request.json().catch(() => ({}));
  const parsed = requestSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "Please enter a valid question." }, { status: 400 });
  }

  const { message, lang, currentPath, history = [] } = parsed.data;
  const effectiveLang = detectEffectiveLang(message, lang);
  const liveContext = await fetchLiveUserContext(message);

  // Check if user requested a safe DB action (e.g. mark notifications read)
  const actionReply = await maybeExecuteSafeAction(message, liveContext);
  if (actionReply) {
    return NextResponse.json(
      {
        success: true,
        reply: actionReply,
        suggestedActions: [{ label: "View Notifications", href: "/dashboard/notifications" }],
        provider: "agent-action",
      },
      { headers: { "Cache-Control": "private, no-store", Vary: "Cookie" } }
    );
  }

  const geminiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY)?.trim();
  const openAiKey = process.env.OPENAI_API_KEY?.trim();

  const langInstruction =
    effectiveLang === "am"
      ? "Respond in natural, warm, accurate Amharic (አማርኛ)."
      : effectiveLang === "om"
      ? "Respond in natural, warm, accurate Afaan Oromo."
      : "Respond in clear, warm, conversational English.";

  let fallbackReason = !geminiKey && !openAiKey ? "missing_api_key" : "provider_error";

  if (geminiKey) {
    const cleanHistory: Array<{ role: "user" | "model"; parts: Array<{ text: string }> }> = [];
    for (const h of history) {
      const role = h.role === "assistant" ? "model" : "user";
      const text = h.content.trim();
      if (!text) continue;
      if (cleanHistory.length === 0 && role === "model") continue;
      if (cleanHistory.length > 0 && cleanHistory[cleanHistory.length - 1].role === role) {
        cleanHistory[cleanHistory.length - 1].parts[0].text += `\n${text}`;
      } else {
        cleanHistory.push({ role, parts: [{ text }] });
      }
    }
    if (cleanHistory.length > 0 && cleanHistory[cleanHistory.length - 1].role === "user") {
      cleanHistory.pop();
    }

    const contents = [
      ...cleanHistory,
      {
        role: "user" as const,
        parts: [
          {
            text: `${langInstruction}\nCurrent page: ${currentPath || "unknown"}\nLIVE_USER_CONTEXT: ${JSON.stringify(liveContext)}\n\nUser Message: ${message}`,
          },
        ],
      },
    ];

    const models = ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-2.0-flash-lite"];
    for (const model of models) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(geminiKey)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
              contents,
              generationConfig: { temperature: 0.55, maxOutputTokens: 800 },
            }),
            signal: AbortSignal.timeout(12000),
          }
        );

        if (res.ok) {
          const data = await res.json();
          const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
          if (text) {
            const smart = buildSmartResponse(message, effectiveLang, liveContext, history);
            return NextResponse.json(
              {
                success: true,
                reply: text,
                suggestedActions: smart.suggestedActions,
                provider: "gemini",
                model,
              },
              { headers: { "Cache-Control": "private, no-store", Vary: "Cookie" } }
            );
          }
        } else {
          fallbackReason = `gemini_${res.status}`;
          const errBody = await res.text().catch(() => "");
          console.warn(`Gemini ${model} failed (${res.status}):`, errBody.slice(0, 200));
        }
      } catch (err) {
        fallbackReason = "gemini_network_error";
        console.warn(`Gemini ${model} request error:`, err);
      }
    }
  }

  if (openAiKey) {
    try {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${openAiKey}`,
        },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          temperature: 0.55,
          max_tokens: 750,
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            ...history.map((h) => ({ role: h.role, content: h.content })),
            {
              role: "user",
              content: `${langInstruction}\nCurrent page: ${currentPath || "unknown"}\nLIVE_USER_CONTEXT: ${JSON.stringify(liveContext)}\n\nUser Message: ${message}`,
            },
          ],
        }),
        signal: AbortSignal.timeout(12000),
      });
      if (res.ok) {
        const data = await res.json();
        const text = data?.choices?.[0]?.message?.content?.trim();
        if (text) {
          const smart = buildSmartResponse(message, effectiveLang, liveContext, history);
          return NextResponse.json(
            {
              success: true,
              reply: text,
              suggestedActions: smart.suggestedActions,
              provider: "openai",
            },
            { headers: { "Cache-Control": "private, no-store", Vary: "Cookie" } }
          );
        }
      }
    } catch (err) {
      console.warn("OpenAI fallback request error:", err);
    }
  }

  const smart = buildSmartResponse(message, effectiveLang, liveContext, history);
  return NextResponse.json(
    {
      success: true,
      reply: smart.reply,
      suggestedActions: smart.suggestedActions,
      provider: "guided-assistant",
      fallbackReason: liveContext.role === "admin" ? fallbackReason : undefined,
    },
    { headers: { "Cache-Control": "private, no-store", Vary: "Cookie" } }
  );
}
