import type { Pool } from "pg";
import type { AuthenticatedUser } from "@/utils/roles";
import { mergeStudioConfig } from "@/utils/designPricing";
import { settlementSummary } from "@/utils/settlement";

export type RagLang = "en" | "am" | "om";

export interface RagChunk {
  id: string;
  source: string;
  title: string;
  content: string;
  content_am?: string;
  content_om?: string;
  href?: string;
  tags: string[];
  roleScope: "public" | "authenticated" | "admin";
  isLiveDb?: boolean;
}

export interface RetrievedChunk extends RagChunk {
  score: number;
}

export const COMPANY_KNOWLEDGE_CHUNKS: RagChunk[] = [
  {
    id: "doc-company-overview",
    source: "Company Docs · Overview",
    title: "About Ethiopia Arenguade Paper Product",
    content:
      "Ethiopia Arenguade Paper Product (Arenguade Packaging & Craft Academy) is a custom eco-friendly paper packaging manufacturer in Addis Ababa, Ethiopia. We produce Kraft & luxury Paper Bags, Corrugated Shipping Boxes, and Medical/Biohazard Safety Boxes using recycled fibers and soy-based inks, alongside hands-on and live online packaging workshops.",
    content_am:
      "ኢትዮጵያ አረንጓዴ የወረቀት ምርት በአዲስ አበባ የሚገኝ ዘመናዊ እና ለአካባቢ ተስማሚ የሆነ የወረቀት ማሸጊያ ፋብሪካ እና የዕደ ጥበብ አካዳሚ ነው። ብጁ የወረቀት ቦርሳዎችን፣ ኮሩጌትድ ካርቶኖችን እና የህክምና ሴፍቲ ቦክሶችን ያመርታል።",
    content_om:
      "Oomisha Waraqaa Arenguade Itoophiyaa warshaa paakeejingii Finfinnee keessatti argamu yoo ta'u, boorsaa waraqaa, kaartonii fi safety box naannoo hin miine oomisha; akkasumas Akaadaamii Ogummaa qaba.",
    href: "/help",
    tags: ["about", "project", "company", "arenguade", "factory", "ethiopia", "addis", "eco", "overview", "what", "who", "ፕሮጀክት", "ስለ", "አረንጓዴ", "ምንድነው", "waa'ee", "maali"],
    roleScope: "public",
  },
  {
    id: "doc-showcase-catalog",
    source: "Company Docs · Catalog Policy",
    title: "Why the Packaging Catalog is Showcase-Only (No Cart)",
    content:
      "The Packaging Catalog (/products) displays real custom packaging manufactured for specific partner companies with their own brand names and logos. Because those items carry another company's branding, there is intentionally no shopping cart or direct checkout. Instead, click 'Customize Similar' on any item to open the Design Studio with your own branding and quantity.",
    content_am:
      "የማሸጊያ ካታሎጋችን (/products) ለተወሰኑ ድርጅቶች በራሳቸው ስምና ሎጎ የተሰሩ የማሳያ ናሙናዎችን ብቻ ያሳያል። የሌላ ድርጅት ምርት ስለሆነ የግዢ ጋሪ የለም፤ 'ተመሳሳይ ይዘዙ' የሚለውን በመጫን በራስዎ ስም በዲዛይን ስቱዲዮ ማዘዝ ይችላሉ።",
    content_om:
      "Kaataaloogiin (/products) agarsiisa paakeejingii dhaabbilee biroof maqaa isaaniitiin hojjetaman qofa agarsiisa. Kanaafuu kaartiin bittaa hin jiru—'Kan Fakkaatu Ajaji' tuquun maqaa keessaniin Istudiyoo Dizaayinii keessatti ajajuu dandeessu.",
    href: "/products",
    tags: ["catalog", "showcase", "cart", "basket", "buy", "order", "brand", "logo", "sample", "ካታሎግ", "ጋሪ", "ሾውኬዝ", "kaataaloogii", "kaartii", "agarsiisa"],
    roleScope: "public",
  },
  {
    id: "doc-design-studio",
    source: "Company Docs · Design Studio",
    title: "3D Design Studio: Paper Bags, Corrugated & Safety Boxes",
    content:
      "In the Design Studio (/design-submission), customers configure three packaging lines: 1) Paper Bags (custom dimensions, 120–300+ GSM paper weight, twisted/flat/ribbon handles, soy screenprint, lamination, hot foil), 2) Corrugated Boxes (L×W×H in mm, E/B/C/BC flute grades, self-locking/RSC/mailer closures), and 3) Medical Safety Boxes (1L, 5L, 10L, 15L, 20L capacities with certification docs). Live pricing updates instantly, and you can also upload ready artwork (.AI, .PDF, .EPS, .PNG).",
    content_am:
      "በ3D ዲዛይን ስቱዲዮ (/design-submission) የወረቀት ቦርሳ (መጠን፣ GSM፣ መያዣ፣ ህትመት)፣ ኮሩጌትድ ካርቶን (L×W×H mm፣ flute፣ closure) ወይም የህክምና ሴፍቲ ቦክስ (1L–20L) ማዘጋጀትና ወዲያውኑ የዋጋ ግምት ማየት ይችላሉ። የራስዎን አርትዎርክ (.AI, .PDF, .PNG) መጫንም ይችላሉ።",
    content_om:
      "Istudiyoo Dizaayinii 3D (/design-submission) keessatti boorsaa waraqaa, kaartonii (L×W×H mm, flute, closure) ykn safety box yaalaa (1L–20L) qopheessuun gatii tilmaamaa battalumatti argachuu dandeessu.",
    href: "/design-submission",
    tags: ["design", "studio", "custom", "bag", "box", "corrugated", "safety", "gsm", "flute", "handle", "print", "artwork", "price", "estimate", "quote", "ዲዛይን", "ስቱዲዮ", "ቦርሳ", "ካርቶን", "ዋጋ", "dizaayinii", "istudiyoo", "gatii"],
    roleScope: "public",
  },
  {
    id: "doc-order-lifecycle",
    source: "Company Docs · Order & Payment Workflow",
    title: "Order Lifecycle, Quotes, Deposits & Balance Verification",
    content:
      "Custom order steps: 1) Submit brief in Design Studio (status: new), 2) Admin reviews & sends an official quote with deposit amount and production lead time (quoted), 3) Accept quote and upload bank transfer or Telebirr deposit receipt with transaction reference, 4) Admin verifies deposit and starts manufacturing (Platemaking -> Printing & Cutting -> QC -> Ready for Delivery), 5) If an outstanding balance remains, upload the final balance receipt in Design Settlement and Admin verifies the bank statement before final handoff. Email notifications with tracking links are sent to both customer and admin at each milestone.",
    content_am:
      "የትዕዛዝ ሂደት፡ 1) በዲዛይን ስቱዲዮ ጥያቄ ያስገቡ፣ 2) አድሚን ገምግሞ ዋጋና ቀብድ ይልካል፣ 3) ዋጋውን ተቀብለው የባንክ/ቴሌብር ደረሰኝ ይጫኑ፣ 4) አድሚን ሲያረጋግጥ ምርት ይጀመራል (Platemaking -> Printing -> QC -> Delivery)፣ 5) ቀሪ ክፍያ ካለ ደረሰኝ ሲጫን አድሚን የባንክ ሂሳብ አረጋግጦ ያስረክባል። በየደረጃው የኢሜይል ማሳወቂያ ይላካል።",
    content_om:
      "Adeemsa ajajaa: 1) Dizaayinii ergaa, 2) Admin gatii isiniif erga, 3) Nagahee baankii/Telebirr olkaa'aa, 4) Oomishni ni eegala, 5) Kaffaltiin hafe yoo jiraate nagahee erguun mirkanaa'ee isiniif dhufa.",
    href: "/dashboard/designs",
    tags: ["order", "track", "quote", "deposit", "balance", "payment", "bank", "telebirr", "receipt", "verify", "delivery", "production", "stage", "email", "ትዕዛዝ", "ክፍያ", "ደረሰኝ", "ማድረሻ", "ajaja", "kaffaltii"],
    roleScope: "public",
  },
  {
    id: "doc-account-security",
    source: "Company Docs · Account & Security",
    title: "Profile Management, Password Change & Password Recovery",
    content:
      "Signed-in users can edit their full name, phone number, and avatar or change their password on the Profile page (/profile) under 'Security & Password'. If you forgot your password, click 'Forgot Password' on /login to receive a recovery email that opens /reset-password directly.",
    content_am:
      "ስም፣ ስልክ፣ ፎቶ ወይም የይለፍ ቃል ለመቀየር ወደ መገለጫ ገጽ (/profile) ገብተው 'Security & Password' ይጠቀሙ። የይለፍ ቃል ከረሱ /login ላይ 'Forgot Password' ይጫኑ።",
    content_om:
      "Maqaa, bilbila ykn jecha darbii jijjiiruuf fuula Piroofaayilii (/profile) fayyadamaa. Yoo dagattan immoo /login irraatti 'Forgot Password' tuqaa.",
    href: "/profile",
    tags: ["profile", "password", "change", "reset", "forgot", "account", "security", "login", "signup", "የይለፍ", "መገለጫ", "መለያ", "jecha darbii", "piroofaayilii"],
    roleScope: "public",
  },
  {
    id: "doc-craft-academy",
    source: "Company Docs · Craft Academy",
    title: "Arenguade Craft Academy & LiveKit Workshops",
    content:
      "The Arenguade Craft Academy offers hands-on Addis Ababa studio training and live online LiveKit masterclasses on paper bag making, structural packaging, and sustainable craft. View schedules and enroll on /learn and /learn/schedule.",
    content_am:
      "የአረንጓዴ የዕደ ጥበብ አካዳሚ በአዲስ አበባ በአካል የሚሰጡ እና በኦንላይን በLiveKit የሚተላለፉ የማሸጊያ ስልጠናዎችን ይሰጣል። መርሃ ግብሩን /learn/schedule ላይ ይመልከቱ።",
    content_om:
      "Akaadaamiin Ogummaa Arenguade leenjii qaamaan Finfinnee fi LiveKit toora interneetiin kenna. Sagantaa /learn/schedule irratti ilaalaa.",
    href: "/learn/schedule",
    tags: ["academy", "learn", "class", "workshop", "livekit", "training", "student", "teacher", "አካዳሚ", "ስልጠና", "ትምህርት", "akaadaamii", "leenjii"],
    roleScope: "public",
  },
  {
    id: "doc-privacy-policy",
    source: "Company Docs · Privacy & Access Policy",
    title: "Customer Data Privacy & Role-Based Access Policy",
    content:
      "Every customer account is strictly isolated: customers can only view their own submitted designs, orders, payment receipts, and balances. Only verified plant Administrators can access cross-customer orders, design queues, and user management.",
    content_am:
      "የእያንዳንዱ ደንበኛ መረጃ በጥብቅ የተጠበቀ ነው፤ ደንበኞች የራሳቸውን ትዕዛዞች እና ዲዛይኖች ብቻ ማየት ይችላሉ። የሌሎች ደንበኞችን መረጃ ማየት የሚችሉት አስተዳዳሪዎች (Admin) ብቻ ናቸው።",
    content_om:
      "Odeeffannoon maamilaa iccitiin eegama; maamiltoonni ajaja fi dizaayinii isaanii qofa argu. Admin qofti akkaawuntii biroo ilaaluu danda'a.",
    href: "/dashboard/designs",
    tags: ["privacy", "permission", "role", "admin", "customer", "other", "account", "access", "ግላዊነት", "ፍቃድ"],
    roleScope: "public",
  },
  {
    id: "doc-admin-operations",
    source: "Admin Docs · Operations & Controls",
    title: "Admin Console: Studio Settings, Design Review, Balance Verification",
    content:
      "Administrators manage all Design Studio product listings, EN/AM/OM labels, corrugated & safety box pricing, and UI/UX themes in /admin/settings; quote & advance production stages in /admin/designs; verify bank deposit/balance receipts against bank statements in /admin/payments & DesignSettlement; manage orders in /admin/orders; and manage roles in /admin/users.",
    href: "/admin/settings",
    tags: ["admin", "settings", "control", "pricing", "verify", "statement", "queue", "users", "payments", "designs"],
    roleScope: "admin",
  },
];

const SYNONYM_MAP: Record<string, string[]> = {
  "ትዕዛዝ": ["order", "orders", "track", "status"],
  "ትዕዛዜ": ["order", "orders", "track", "status"],
  "ዲዛይን": ["design", "studio", "custom"],
  "ስቱዲዮ": ["studio", "design", "custom"],
  "ካታሎግ": ["catalog", "showcase", "products"],
  "ጋሪ": ["cart", "catalog", "showcase"],
  "ዋጋ": ["price", "quote", "pricing", "estimate"],
  "ክፍያ": ["payment", "deposit", "balance", "bank", "receipt"],
  "ደረሰኝ": ["receipt", "payment", "verify"],
  "የይለፍ": ["password", "profile", "reset"],
  "መገለጫ": ["profile", "account"],
  "አካዳሚ": ["academy", "learn", "workshop"],
  "ስልጠና": ["workshop", "academy", "learn"],
  "ስለ": ["about", "project", "company", "overview"],
  "ፕሮጀክት": ["project", "about", "arenguade", "overview"],
  "ajaja": ["order", "orders", "track", "status"],
  "dizaayinii": ["design", "studio", "custom"],
  "kaataaloogii": ["catalog", "showcase", "products"],
  "kaartii": ["cart", "catalog"],
  "gatii": ["price", "quote", "pricing"],
  "kaffaltii": ["payment", "deposit", "balance", "bank"],
  "piroofaayilii": ["profile", "account"],
  "akaadaamii": ["academy", "learn", "workshop"],
};

function tokenize(text: string): string[] {
  const raw = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}_-]+/gu, " ")
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
  const expanded = new Set<string>();
  for (const tok of raw) {
    expanded.add(tok);
    for (const [k, syns] of Object.entries(SYNONYM_MAP)) {
      if (tok.includes(k)) {
        syns.forEach((s) => expanded.add(s));
      }
    }
  }
  return Array.from(expanded);
}

export async function buildLiveDbChunks(
  pool: Pool,
  user: AuthenticatedUser | null,
  query: string
): Promise<RagChunk[]> {
  const chunks: RagChunk[] = [];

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
      pool.query<{
        id: string;
        name: string;
        category: string;
        product_type: string | null;
        client_name: string | null;
        description: string | null;
      }>(
        `SELECT id, name, category, product_type, client_name, description
         FROM public.products
         WHERE is_active = true
         ORDER BY created_at DESC
         LIMIT 15`
      ),
      pool.query<{
        id: string;
        title: string;
        type: string;
        starts_at: string;
        location: string | null;
        price: string | number;
      }>(
        `SELECT id, title, type, starts_at, location, price
         FROM public.class_sessions
         WHERE status IN ('scheduled', 'upcoming', 'live')
         ORDER BY starts_at ASC
         LIMIT 8`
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
    const enabledTypes = studio.product_types.filter((p) => p.enabled !== false).map((p) => p.name);

    chunks.push({
      id: "db-settings",
      source: "Live Database · Company & Studio Config",
      title: s?.company_name || "Ethiopia Arenguade Paper Product",
      content: `Contact phone: ${s?.contact_phone || "+251 911 223 344"}, Email: ${s?.contact_email || "info@arenguadepaper.com"}, Address: ${s?.address || "Addis Ababa, Ethiopia"}. Enabled Design Studio product types: ${enabledTypes.join(", ")}. Active paper bag GSM options: ${studio.gsm_options.filter((g) => g.enabled !== false).map((g) => g.label).join(", ")}.`,
      href: "/design-submission",
      tags: ["contact", "phone", "email", "address", "studio", "gsm", "corrugated", "safety", "bag", "settings", "price"],
      roleScope: "public",
      isLiveDb: true,
    });

    if (banksRes.rows.length > 0) {
      chunks.push({
        id: "db-banks",
        source: "Live Database · Bank Accounts",
        title: "Active Deposit & Balance Bank Accounts",
        content: `Active company bank accounts for deposits and balance transfers: ${banksRes.rows
          .map((b) => `${b.bank_name} — Account Name: ${b.account_name}, Account #: ${b.account_number}`)
          .join(" | ")}.`,
        href: "/dashboard/designs",
        tags: ["bank", "account", "transfer", "deposit", "payment", "pay", "telebirr", "ባንክ", "ክፍያ"],
        roleScope: "public",
        isLiveDb: true,
      });
    }

    if (productsRes.rows.length > 0) {
      chunks.push({
        id: "db-products",
        source: "Live Database · Showcase Catalog",
        title: `Active Showcase Catalog (${productsRes.rows.length} items)`,
        content: `Live showcase products (client-branded samples, non-cart): ${productsRes.rows
          .map((p) => `${p.name} (${p.category}${p.client_name ? `, client: ${p.client_name}` : ""})`)
          .join("; ")}.`,
        href: "/products",
        tags: ["products", "catalog", "showcase", "samples", "client", ...productsRes.rows.map((p) => p.name.toLowerCase())],
        roleScope: "public",
        isLiveDb: true,
      });
    }

    if (classesRes.rows.length > 0) {
      chunks.push({
        id: "db-classes",
        source: "Live Database · Craft Academy",
        title: `Upcoming Workshops (${classesRes.rows.length})`,
        content: `Upcoming Craft Academy sessions: ${classesRes.rows
          .map((c) => `${c.title} (${c.type}, ${new Date(c.starts_at).toLocaleDateString()}, ${Number(c.price || 0).toLocaleString()} ETB, ${c.location || "Online"})`)
          .join("; ")}.`,
        href: "/learn/schedule",
        tags: ["academy", "class", "classes", "workshop", "workshops", "livekit", "schedule"],
        roleScope: "public",
        isLiveDb: true,
      });
    }
  } catch (err) {
    console.warn("RAG public DB retrieval warning:", err);
  }

  if (user) {
    try {
      const [ordersRes, designsRes, notifRes] = await Promise.all([
        pool.query<any>(
          `SELECT id, order_number, status, total_price, delivery_address, updated_at
           FROM public.orders
           WHERE buyer_id = $1
           ORDER BY updated_at DESC
           LIMIT 8`,
          [user.id]
        ),
        pool.query<any>(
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

      const unreadCount = Number(notifRes.rows[0]?.c || 0);
      chunks.push({
        id: "db-my-account",
        source: "Live Database · My Account",
        title: `My Account (${user.full_name}, role: ${user.role})`,
        content: `Signed in as ${user.full_name} (${user.email}), role: ${user.role}. Unread notifications: ${unreadCount}. Total own orders: ${ordersRes.rows.length}. Total own design briefs: ${designsRes.rows.length}.`,
        href: "/profile",
        tags: ["account", "me", "my", "profile", "notification", "notifications", "unread"],
        roleScope: "authenticated",
        isLiveDb: true,
      });

      for (const o of ordersRes.rows) {
        chunks.push({
          id: `db-my-order-${o.id}`,
          source: "Live Database · My Orders",
          title: `Order ${o.order_number}`,
          content: `Order ${o.order_number} is currently "${o.status}" · Total: ${Number(o.total_price).toLocaleString()} ETB · Delivery: ${o.delivery_address || "not specified"}.`,
          href: `/dashboard/orders/${o.id}`,
          tags: ["order", "orders", "track", "status", "delivery", "payment", o.order_number.toLowerCase()],
          roleScope: "authenticated",
          isLiveDb: true,
        });
      }

      for (const d of designsRes.rows) {
        let balText = "";
        if (d.linked_order_id) {
          const payRes = await pool.query<{ kind: string; amount: string }>(
            `SELECT kind, amount FROM public.product_payments WHERE order_id = $1`,
            [d.linked_order_id]
          );
          const linkedOrd = ordersRes.rows.find((o: any) => o.id === d.linked_order_id);
          const total = linkedOrd ? Number(linkedOrd.total_price) : Number(d.quoted_price || 0);
          if (total > 0) {
            const summary = settlementSummary(
              { total_price: total, product_payments: payRes.rows },
              d.specs_json?.balance_receipt?.status
            );
            balText =
              typeof summary.due === "number" && summary.due > 0
                ? ` · Outstanding balance: ${summary.due.toLocaleString()} ETB (received: ${summary.received.toLocaleString()} ETB)`
                : summary.due === 0
                ? " · Paid in full"
                : "";
          }
        }
        const stage = d.specs_json?.production_stage ? ` · Stage: ${String(d.specs_json.production_stage).replaceAll("_", " ")}` : "";
        const loc = d.specs_json?.current_location ? ` · Location: ${d.specs_json.current_location}` : "";
        chunks.push({
          id: `db-my-design-${d.id}`,
          source: "Live Database · My Custom Designs",
          title: `Design "${d.title}"`,
          content: `Custom design "${d.title}" (${d.product_type}) is "${d.status}"${d.quoted_price ? ` · Quoted: ${Number(d.quoted_price).toLocaleString()} ETB` : ""}${stage}${loc}${balText}.`,
          href: `/dashboard/designs?id=${d.id}`,
          tags: ["design", "designs", "order", "track", "status", "balance", "stage", "delivery", d.title.toLowerCase()],
          roleScope: "authenticated",
          isLiveDb: true,
        });
      }

      // Admin-only live database retrieval across all customers
      if (user.role === "admin") {
        const [dCount, oCount, bCount, uCount, recentD, recentO] = await Promise.all([
          pool.query<{ c: string }>(`SELECT count(*)::text AS c FROM public.designs WHERE status IN ('new', 'under_review', 'reviewing', 'payment_submitted')`),
          pool.query<{ c: string }>(`SELECT count(*)::text AS c FROM public.orders WHERE status = 'pending_verification'`),
          pool.query<{ c: string }>(`SELECT count(*)::text AS c FROM public.designs WHERE specs_json->'balance_receipt'->>'status' = 'pending'`),
          pool.query<{ c: string }>(`SELECT count(*)::text AS c FROM public.profiles WHERE role = 'customer'`),
          pool.query<any>(
            `SELECT d.id, d.title, d.status, d.quoted_price, d.specs_json, p.full_name, p.email
             FROM public.designs d
             LEFT JOIN public.profiles p ON p.id = d.submitted_by
             ORDER BY d.updated_at DESC
             LIMIT 10`
          ),
          pool.query<any>(
            `SELECT o.id, o.order_number, o.status, o.total_price, p.full_name, p.email
             FROM public.orders o
             LEFT JOIN public.profiles p ON p.id = o.buyer_id
             ORDER BY o.updated_at DESC
             LIMIT 10`
          ),
        ]);

        chunks.push({
          id: "db-admin-queue",
          source: "Live Database · Admin Queue",
          title: "Live Admin Operations Summary",
          content: `Total customers: ${uCount.rows[0]?.c || 0}. Pending design briefs/payments: ${dCount.rows[0]?.c || 0}. Orders pending verification: ${oCount.rows[0]?.c || 0}. Final balance receipts awaiting verification: ${bCount.rows[0]?.c || 0}.`,
          href: "/admin",
          tags: ["admin", "queue", "pending", "verify", "count", "summary", "overview", "customers", "designs", "orders"],
          roleScope: "admin",
          isLiveDb: true,
        });

        for (const r of recentD.rows) {
          chunks.push({
            id: `db-admin-design-${r.id}`,
            source: "Live Database · All Customer Designs (Admin)",
            title: `Customer Design: "${r.title}" (${r.full_name || "Customer"})`,
            content: `Design "${r.title}" submitted by ${r.full_name || "Customer"} (${r.email || "no email"}) — status: ${r.status}${r.quoted_price ? `, quoted: ${Number(r.quoted_price).toLocaleString()} ETB` : ""}${r.specs_json?.production_stage ? `, stage: ${r.specs_json.production_stage}` : ""}${r.specs_json?.balance_receipt?.status ? `, balance receipt: ${r.specs_json.balance_receipt.status}` : ""}.`,
            href: `/admin/designs?focus=${r.id}`,
            tags: ["admin", "customer", "design", r.title.toLowerCase(), (r.full_name || "").toLowerCase(), (r.email || "").toLowerCase()],
            roleScope: "admin",
            isLiveDb: true,
          });
        }

        for (const r of recentO.rows) {
          chunks.push({
            id: `db-admin-order-${r.id}`,
            source: "Live Database · All Customer Orders (Admin)",
            title: `Customer Order ${r.order_number} (${r.full_name || "Customer"})`,
            content: `Order ${r.order_number} for ${r.full_name || "Customer"} (${r.email || "no email"}) — status: ${r.status}, total: ${Number(r.total_price || 0).toLocaleString()} ETB.`,
            href: "/admin/orders",
            tags: ["admin", "customer", "order", r.order_number.toLowerCase(), (r.full_name || "").toLowerCase(), (r.email || "").toLowerCase()],
            roleScope: "admin",
            isLiveDb: true,
          });
        }

        // Dynamic keyword search across all profiles/designs/orders for admin queries
        const searchTerms = tokenize(query).filter((t) => t.length >= 3).slice(0, 4);
        for (const term of searchTerms) {
          const pattern = `%${term}%`;
          const matchedUsers = await pool.query<any>(
            `SELECT id, full_name, email, phone, role, is_active
             FROM public.profiles
             WHERE full_name ILIKE $1 OR email ILIKE $1
             LIMIT 3`,
            [pattern]
          );
          for (const u of matchedUsers.rows) {
            chunks.push({
              id: `db-admin-user-${u.id}`,
              source: "Live Database · Customer Directory (Admin)",
              title: `User Account: ${u.full_name} (${u.role})`,
              content: `Account ${u.full_name}, email: ${u.email}, phone: ${u.phone || "none"}, role: ${u.role}, active: ${u.is_active}.`,
              href: "/admin/users",
              tags: ["admin", "user", "account", (u.full_name || "").toLowerCase(), (u.email || "").toLowerCase()],
              roleScope: "admin",
              isLiveDb: true,
            });
          }
        }
      }
    } catch (err) {
      console.warn("RAG private DB retrieval warning:", err);
    }
  }

  return chunks;
}

export function retrieveRelevantChunks(
  query: string,
  allChunks: RagChunk[],
  userRole: string | null,
  topK = 5
): RetrievedChunk[] {
  const queryTokens = tokenize(query);
  const qLower = query.toLowerCase();

  const visibleChunks = allChunks.filter((c) => {
    if (c.roleScope === "public") return true;
    if (c.roleScope === "authenticated") return Boolean(userRole);
    if (c.roleScope === "admin") return userRole === "admin";
    return false;
  });

  const scored: RetrievedChunk[] = visibleChunks.map((chunk) => {
    let score = 0;
    const haystackTitle = chunk.title.toLowerCase();
    const haystackContent = `${chunk.content} ${chunk.content_am || ""} ${chunk.content_om || ""}`.toLowerCase();

    for (const tok of queryTokens) {
      if (chunk.tags.some((t) => t === tok || t.includes(tok))) score += 4;
      if (haystackTitle.includes(tok)) score += 3;
      if (haystackContent.includes(tok)) score += 1.5;
    }

    if (chunk.isLiveDb && /(my|order|design|status|balance|price|bank|product|class|workshop|pending|customer|bethel)/.test(qLower)) {
      score += 2;
    }
    if (userRole === "admin" && chunk.roleScope === "admin" && /(admin|customer|user|pending|verify|all|bethel)/.test(qLower)) {
      score += 2.5;
    }

    return { ...chunk, score };
  });

  return scored
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}
