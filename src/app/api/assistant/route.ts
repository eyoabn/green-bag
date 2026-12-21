import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit } from "@/utils/rateLimit";
import { requireUser } from "@/utils/roles";
import { pool } from "@/utils/db";
import { settlementSummary } from "@/utils/settlement";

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
}

interface LiveContext {
  signedIn: boolean;
  role?: string;
  fullName?: string;
  orders: UserOrderRow[];
  designs: Array<UserDesignRow & { outstanding?: number | null; received?: number }>;
  adminCounts?: { pendingDesigns: number; pendingOrders: number; pendingBalances: number };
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
    .max(10)
    .optional(),
});

const SYSTEM_PROMPT = `You are the friendly, deeply knowledgeable AI Packaging & Craft Assistant for Ethiopia Arenguade Paper Product (Arenguade Packaging & Craft Academy), based in Addis Ababa, Ethiopia.
You speak naturally, warmly, and conversationally in English, Amharic (አማርኛ), and Afaan Oromo — NEVER sound robotic or repeat canned menus. Always match the language the user actually wrote in (if they write in Amharic script, reply in natural Amharic; if Afaan Oromo, reply in Afaan Oromo; if English, reply in English).

You have live access to the signed-in user's orders, design briefs, production stages, and balances in LIVE_USER_CONTEXT.

Complete knowledge of Arenguade:
1. Who We Are & What This Project Does:
   - Arenguade manufactures eco-friendly custom paper packaging in Ethiopia: Kraft & luxury Paper Bags, Corrugated Shipping Boxes (E/B/C/BC flutes), and Biohazard/Medical Safety Boxes (1L, 5L, 10L, 15L, 20L).
   - We also run the Arenguade Craft Academy offering hands-on Addis Ababa studio classes and live online LiveKit workshops (/learn, /learn/schedule).
2. Packaging Catalog (/products):
   - Showcase-only gallery of real client packaging built for specific partner companies (carrying their logos/branding).
   - There is intentionally NO shopping cart because you cannot buy another company's branded packaging off-the-shelf. Customers click "Customize Similar" to configure their own branded batch in the Design Studio.
3. Custom 3D Design Studio (/design-submission):
   - Customers choose Paper Bag, Corrugated Box, or Safety Box, customize dimensions, GSM paper weight, colors, handle types, print finishes, quantity, and turnaround, or upload ready artwork (.AI, .PDF, .EPS, .PNG).
   - Live price estimates update automatically based on Admin settings (/admin/settings).
4. Order Lifecycle, Payments & Tracking (/dashboard/designs & /dashboard/orders):
   - Submit brief (new) -> Admin reviews & sends price quote (quoted) -> Customer accepts & uploads bank/Telebirr deposit receipt -> Admin verifies payment -> Production stages (Platemaking -> Printing & Cutting -> QC -> Ready for Delivery -> Delivered) -> If an outstanding balance remains, customer uploads final balance receipt and Admin verifies bank statement before handoff.
   - Both customer and admin receive email notifications with direct tracking links.
5. Profile & Password (/profile):
   - Update full name, phone, avatar, or change password under "Security & Password". Forgot-password recovery sends a reset link to /reset-password.

Rules:
- When asked about orders, designs, status, or balances, ALWAYS cite exact order numbers, design titles, statuses, stages, and ETB balances from LIVE_USER_CONTEXT.
- If the user asks a greeting ("hey", "ሰላም ነሽ", "እንዴት ነሽ", "akkam"), reply warmly and ask how you can help today.
- Keep responses concise (2–5 sentences unless explaining steps) and directly helpful.`;

function detectEffectiveLang(message: string, uiLang: Lang): Lang {
  if (/[\u1200-\u137F]/.test(message)) return "am";
  const lower = message.toLowerCase();
  if (/\b(akkam|nagaa|fayyaa|galatoomi|maali|eessa|ajaja|kaffaltii|dizaayinii|istudiyoo|kaataaloogii)\b/.test(lower)) {
    return "om";
  }
  return uiLang;
}

async function fetchLiveUserContext(): Promise<LiveContext> {
  const user = await requireUser().catch(() => null);
  if (!user) {
    return { signedIn: false, orders: [], designs: [] };
  }

  try {
    const [ordersRes, designsRes] = await Promise.all([
      pool.query<UserOrderRow>(
        `SELECT id, order_number, status, total_price, updated_at
         FROM public.orders
         WHERE buyer_id = $1
         ORDER BY updated_at DESC
         LIMIT 5`,
        [user.id]
      ),
      pool.query<UserDesignRow>(
        `SELECT id, title, product_type, status, quoted_price, linked_order_id, specs_json, updated_at
         FROM public.designs
         WHERE submitted_by = $1
         ORDER BY updated_at DESC
         LIMIT 5`,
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

    let adminCounts: LiveContext["adminCounts"] | undefined;
    if (user.role === "admin") {
      const [dCount, oCount, bCount] = await Promise.all([
        pool.query<{ c: string }>(`SELECT count(*)::text AS c FROM public.designs WHERE status IN ('new', 'under_review', 'payment_submitted')`),
        pool.query<{ c: string }>(`SELECT count(*)::text AS c FROM public.orders WHERE status = 'pending_verification'`),
        pool.query<{ c: string }>(`SELECT count(*)::text AS c FROM public.designs WHERE specs_json->'balance_receipt'->>'status' = 'pending'`),
      ]);
      adminCounts = {
        pendingDesigns: Number(dCount.rows[0]?.c || 0),
        pendingOrders: Number(oCount.rows[0]?.c || 0),
        pendingBalances: Number(bCount.rows[0]?.c || 0),
      };
    }

    return {
      signedIn: true,
      role: user.role,
      fullName: user.full_name,
      orders: ordersRes.rows,
      designs: enrichedDesigns,
      adminCounts,
    };
  } catch (err) {
    console.error("Assistant context lookup failed:", err);
    return { signedIn: true, role: user.role, fullName: user.full_name, orders: [], designs: [] };
  }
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

  // 0. Greetings & conversational check-ins (EN / AM / OM)
  const isGreeting =
    /^(hey|hi|hello|hola|selam|salam|akkam|good\s*(morning|afternoon|evening)|how are you|are you (there|here)|you there|anyone there|testing|test)[\s!?.]*$/i.test(q) ||
    /(ሰላም|እንዴት|እንደት|ደህና|ነሽ|ነህ|ነስህ|akkam|nagaa|fayyaa)/.test(q) && q.length < 40;

  if (isGreeting) {
    const greetings: Record<Lang, string> = {
      en: ctx.signedIn
        ? `Hey ${firstName || "there"}! I'm doing great and ready to help. You currently have ${ctx.designs.length} design brief(s) and ${ctx.orders.length} order(s) on your account — would you like to check an order status, start a custom packaging design, or learn how Arenguade works?`
        : "Hey! I'm right here and ready to help. Ask me about Arenguade's eco-friendly packaging, how to use the 3D Design Studio, why our Catalog is showcase-only, or sign in to check your live orders!",
      am: ctx.signedIn
        ? `ሰላም ${firstName}! በጣም ደህና ነኝ፣ እንኳን ደህና መጡ። በአካውንትዎ ላይ ${ctx.designs.length} የዲዛይን ጥያቄ(ዎች) እና ${ctx.orders.length} ትዕዛዝ(ዎች) አሉ። ስለ ትዕዛዝዎ ሁኔታ ማወቅ ይፈልጋሉ ወይስ አዲስ ብጁ ማሸጊያ መስራት?`
        : "ሰላም! በጣም ደህና ነኝ፣ እንኳን ደህና መጡ። ስለ አረንጓዴ የወረቀት ማሸጊያ ፕሮጀክት፣ ስለ ዲዛይን ስቱዲዮ ወይም ስለ ትዕዛዝ አሰራር ማንኛውንም ጥያቄ ይጠይቁኝ!",
      om: ctx.signedIn
        ? `Akkam ${firstName}! Fayyaa koo ti, baga nagaan dhuftan. Akkaawuntii keessan irratti dizaayinii ${ctx.designs.length} fi ajaja ${ctx.orders.length} qabdu. Haala ajaja keessanii ilaaluu barbaaddu moo paakeejingii haaraa hojjechuu?`
        : "Akkam! Fayyaa koo ti, baga nagaan dhuftan. Waa'ee pirojektii Arenguade, Istudiyoo Dizaayinii ykn adeemsa ajajaa waan barbaaddan na gaafadhaa!",
    };
    return {
      reply: greetings[lang],
      suggestedActions: ctx.signedIn
        ? [
            { label: lang === "am" ? "ዲዛይኖቼ" : lang === "om" ? "Dizaayinii Koo" : "My Custom Designs", href: "/dashboard/designs" },
            { label: lang === "am" ? "ዲዛይን ስቱዲዮ" : lang === "om" ? "Istudiyoo Dizaayinii" : "Design Studio", href: "/design-submission" },
          ]
        : [
            { label: lang === "am" ? "ዲዛይን ስቱዲዮ" : lang === "om" ? "Istudiyoo Dizaayinii" : "Design Studio", href: "/design-submission" },
            { label: lang === "am" ? "ካታሎግ ይመልከቱ" : lang === "om" ? "Kaataaloogii Ilaali" : "Showcase Catalog", href: "/products" },
          ],
    };
  }

  // 1. Live Order / Design Tracking questions
  if (/(where|order|track|status|my design|balance|outstanding|paid|payment|receipt|delivery|arn-|ትዕዛዝ|የት|ሁኔታ|ክፍያ|ደረሰኝ|ajaja|eessa|haala|kaffaltii)/.test(q)) {
    if (!ctx.signedIn) {
      const msg: Record<Lang, string> = {
        en: "Sign in first and I can immediately check your live orders, production stages, delivery location, and any remaining ETB balance.",
        am: "የእርስዎን ትዕዛዞች፣ የምርት ደረጃ እና ቀሪ ክፍያ ለማየት እባክዎ መጀመሪያ ይግቡ።",
        om: "Ajaja keessan, sadarkaa oomishaa fi kaffaltii hafe ilaaluuf jalqaba seenaa.",
      };
      return {
        reply: msg[lang],
        suggestedActions: [{ label: lang === "am" ? "ይግቡ" : lang === "om" ? "Seeni" : "Sign In", href: "/login?returnTo=/dashboard/designs" }],
      };
    }

    if (ctx.role === "admin" && ctx.adminCounts && /(admin|queue|pending|verify|review)/.test(q)) {
      const { pendingDesigns, pendingOrders, pendingBalances } = ctx.adminCounts;
      return {
        reply: `Admin Queue Summary: ${pendingDesigns} design brief(s) awaiting review/quote, ${pendingOrders} order(s) pending deposit verification, and ${pendingBalances} final balance receipt(s) waiting for your verification.`,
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
          ? `የቅርብ ጊዜ ትዕዛዝዎ ${latest.order_number} አሁን "${latest.status.replaceAll("_", " ")}" ደረጃ ላይ ነው (ጠቅላላ: ${Number(latest.total_price).toLocaleString()} ETB)።`
          : lang === "om"
          ? `Ajajni keessan dhihoo ${latest.order_number} sadarkaa "${latest.status.replaceAll("_", " ")}" irra jira (Waliigala: ${Number(latest.total_price).toLocaleString()} ETB).`
          : `Your latest order ${latest.order_number} is currently "${latest.status.replaceAll("_", " ")}" (Total: ${Number(latest.total_price).toLocaleString()} ETB).`
      );
      actions.push({
        label: lang === "am" ? `ትዕዛዝ ${latest.order_number}` : lang === "om" ? `Ajaja ${latest.order_number}` : `Track ${latest.order_number}`,
        href: `/dashboard/orders/${latest.id}`,
      });
    }

    if (ctx.designs.length > 0) {
      const d = ctx.designs[0];
      const stage = d.specs_json?.production_stage ? ` · Stage: ${String(d.specs_json.production_stage).replaceAll("_", " ")}` : "";
      const loc = d.specs_json?.current_location ? ` · Location: ${d.specs_json.current_location}` : "";
      const bal =
        typeof d.outstanding === "number" && d.outstanding > 0
          ? ` · Remaining balance: ${d.outstanding.toLocaleString()} ETB`
          : d.outstanding === 0
          ? " · Paid in full"
          : "";
      lines.push(
        lang === "am"
          ? `የዲዛይን ጥያቄ "${d.title}": ሁኔታ ${d.status.replaceAll("_", " ")}${stage}${loc}${bal}`
          : lang === "om"
          ? `Dizaayinii "${d.title}": haala ${d.status.replaceAll("_", " ")}${stage}${loc}${bal}`
          : `Design brief "${d.title}": status ${d.status.replaceAll("_", " ")}${stage}${loc}${bal}.`
      );
      actions.push({
        label: lang === "am" ? "ዲዛይኖቼን ክፈት" : lang === "om" ? "Dizaayinii Koo" : "Open Design Tracker",
        href: `/dashboard/designs?id=${d.id}`,
      });
    }

    if (lines.length === 0) {
      const empty: Record<Lang, string> = {
        en: "You don't have any submitted design briefs or orders on this account yet. Whenever you're ready, open the Design Studio to configure your first custom packaging batch!",
        am: "በዚህ አካውንት እስካሁን ምንም የዲዛይን ጥያቄ ወይም ትዕዛዝ አላስገቡም። የመጀመሪያውን ትዕዛዝ ለመጀመር ዲዛይን ስቱዲዮን ይክፈቱ!",
        om: "Akkaawuntii kana irratti hanga ammaatti dizaayinii ykn ajaja hin ergine. Ajaja jalqabaa eegaluuf Istudiyoo Dizaayinii banaa!",
      };
      return {
        reply: empty[lang],
        suggestedActions: [{ label: lang === "am" ? "ዲዛይን ስቱዲዮ" : lang === "om" ? "Istudiyoo Dizaayinii" : "Open Design Studio", href: "/design-submission" }],
      };
    }

    return { reply: lines.join(" "), suggestedActions: actions };
  }

  // 2. Project Overview ("about this project", "know about", "what is arenguade", "how does this work")
  if (/(project|about|arenguade|what is|who are|explain|know about|help me|how it works|ፕሮጀክት|ስለ|ምንድነው|አረንጓዴ|እንዴት ይሰራል|waa'ee|maali|akkamitti)/.test(q)) {
    const about: Record<Lang, string> = {
      en: "Welcome to Ethiopia Arenguade Paper Product! This platform connects businesses in Ethiopia directly to our Addis Ababa packaging factory. You can: 1) Browse our Showcase Catalog (/products) to see real client-branded Paper Bags, Corrugated Boxes, and Safety Boxes, 2) Customize your own packaging with live pricing in the 3D Design Studio (/design-submission), 3) Track quotes, bank deposit/balance verification, and delivery stages in real time (/dashboard/designs), and 4) Join hands-on or live online packaging workshops in our Craft Academy (/learn).",
      am: "ወደ ኢትዮጵያ አረንጓዴ የወረቀት ምርት እንኳን ደህና መጡ! ይህ ፕላትፎርም በአዲስ አበባ ከሚገኘው የማሸጊያ ፋብሪካችን ጋር በቀጥታ ያገናኝዎታል። 1) በካታሎጋችን (/products) ለተለያዩ ድርጅቶች የተሰሩ የወረቀት ቦርሳዎችን፣ ካርቶኖችን እና የሴፍቲ ቦክሶችን ማየት፣ 2) በ3D ዲዛይን ስቱዲዮ (/design-submission) የራስዎን መጠን፣ ቀለም እና ሎጎ መርጠው ዋጋ ማስላት፣ 3) የትዕዛዝ፣ የክፍያ ማረጋገጫ እና የማድረሻ ሂደቱን በቀጥታ መከታተል፣ እንዲሁም 4) በዕደ ጥበብ አካዳሚ ስልጠና መውሰድ ይችላሉ።",
      om: "Baga gara Oomisha Waraqaa Arenguade Itoophiyaatti nagaan dhuftan! Weebsaayitiin kun warshaa paakeejingii keenya Finfinnee jiru waliin kallattiin isin wal qunnamsiisa. 1) Kaataaloogii (/products) keessatti hojiiwwan dhaabbilee biroof hojjetaman ilaaluu, 2) Istudiyoo Dizaayinii 3D (/design-submission) keessatti boorsaa waraqaa, kaartonii ykn safety box dizaayinii gochuu, 3) Sadarkaa oomishaa fi kaffaltii hordofuu, akkasumas 4) Akaadaamii Ogummaa irratti leenjii fudhachuu dandeessu.",
    };
    return {
      reply: about[lang],
      suggestedActions: [
        { label: lang === "am" ? "3D ዲዛይን ስቱዲዮ" : lang === "om" ? "Istudiyoo Dizaayinii" : "Open Design Studio", href: "/design-submission" },
        { label: lang === "am" ? "የማሳያ ካታሎግ" : lang === "om" ? "Kaataaloogii Ilaali" : "View Showcase Catalog", href: "/products" },
        { label: lang === "am" ? "ሙሉ መመሪያ" : lang === "om" ? "Qajeelfama Guutuu" : "Full Help Guide", href: "/help" },
      ],
    };
  }

  // 3. Catalog / Showcase / Cart
  if (/(catalog|showcase|cart|buy|direct|sample|ካታሎግ|ጋሪ|ሾውኬዝ|kaataaloogii|agarsiisa)/.test(q)) {
    const replies: Record<Lang, string> = {
      en: "Our Packaging Catalog (/products) is a showcase of custom packaging built for specific partner companies with their own brand names and logos. Because those items belong to other brands, there is no shopping cart—instead, click 'Customize Similar' on any item to open the Design Studio with your own branding.",
      am: "የማሸጊያ ካታሎጋችን ለተወሰኑ ድርጅቶች በራሳቸው ስምና ሎጎ የተሰሩ የማሳያ ናሙናዎችን ያሳያል። እነዚህ ምርቶች በሌላ ድርጅት ስም የተሰሩ ስለሆኑ የግዢ ጋሪ የለም። በምትኩ 'ተመሳሳይ ይዘዙ' የሚለውን በመጫን በራስዎ ስም ማዘዝ ይችላሉ።",
      om: "Kaataaloogiin keenya agarsiisa paakeejingii dhaabbilee biroof maqaa fi loogoo isaaniitiin hojjetaman qofa dha. Kanaafuu kaartiin bittaa hin jiru—'Kan Fakkaatu Ajaji' tuquun maqaa keessaniin ajajuu dandeessu.",
    };
    return {
      reply: replies[lang],
      suggestedActions: [
        { label: lang === "am" ? "ካታሎግ ይመልከቱ" : lang === "om" ? "Kaataaloogii Ilaali" : "Browse Showcase", href: "/products" },
        { label: lang === "am" ? "ዲዛይን ስቱዲዮ" : lang === "om" ? "Istudiyoo Dizaayinii" : "Open Design Studio", href: "/design-submission" },
      ],
    };
  }

  // 4. Design Studio / Pricing / Products / GSM
  if (/(design|studio|quote|custom|bag|box|corrugated|safety|gsm|price|cost|moq|ዲዛይን|ስቱዲዮ|ዋጋ|ቦርሳ|ካርቶን|dizaayinii|istudiyoo|gatii)/.test(q)) {
    const replies: Record<Lang, string> = {
      en: "In the Design Studio (/design-submission), you can configure Paper Bags, Corrugated Boxes, or Biohazard Safety Boxes. Choose dimensions, paper GSM weight, handle/closure style, print finish, and quantity to see an instant price estimate—or upload your own .AI/.PDF/.PNG artwork. Once submitted, our engineers review and send your official quote.",
      am: "በዲዛይን ስቱዲዮ (/design-submission) የወረቀት ቦርሳ፣ ኮሩጌትድ ካርቶን ወይም ሴፍቲ ቦክስ ማዘዝ ይችላሉ። መጠን፣ የወረቀት ክብደት (GSM)፣ መያዣ፣ ህትመት እና ብዛት ሲመርጡ ግምታዊ ዋጋ ወዲያውኑ ይታያል። ከላኩ በኋላ መሐንዲሶቻችን ገምግመው ትክክለኛ ዋጋ ይልኩልዎታል።",
      om: "Istudiyoo Dizaayinii (/design-submission) keessatti boorsaa waraqaa, kaartonii ykn safety box qopheessuu dandeessu. Safartuu, ulfaatina GSM, qabannaa, maxxansa fi baay'ina yoo filattan gatiin tilmaamaa battalumatti mul'ata.",
    };
    return {
      reply: replies[lang],
      suggestedActions: [{ label: lang === "am" ? "ዲዛይን ስቱዲዮ ክፈት" : lang === "om" ? "Istudiyoo Dizaayinii" : "Go to Design Studio", href: "/design-submission" }],
    };
  }

  // 5. Password / Profile / Account
  if (/(password|profile|account|security|login|reset|የይለፍ|መገለጫ|መለያ|jecha darbii|piroofaayilii|herrega)/.test(q)) {
    const replies: Record<Lang, string> = {
      en: "You can update your name, phone number, or change your password anytime on the Profile page (/profile) under 'Security & Password'. If you forgot your password on the login page, use 'Forgot Password' and the email link will take you straight to the reset form.",
      am: "ስምዎን፣ ስልክዎን ወይም የይለፍ ቃልዎን ለመቀየር ወደ መገለጫ ገጽ (/profile) ይሂዱ እና 'ደህንነት እና የይለፍ ቃል' ክፍልን ይጠቀሙ። የይለፍ ቃል ከረሱ ደግሞ የመግቢያ ገጹ ላይ 'Forgot Password' ይጫኑ።",
      om: "Maqaa, bilbila ykn jecha darbii keessan jijjiiruuf fuula Piroofaayilii (/profile) banaatii kutaa 'Nageenya fi Jecha Darbii' fayyadamaa.",
    };
    return {
      reply: replies[lang],
      suggestedActions: [{ label: lang === "am" ? "መገለጫ ክፈት" : lang === "om" ? "Piroofaayilii Bani" : "Open Profile Settings", href: "/profile" }],
    };
  }

  // 6. Academy / Workshops
  if (/(learn|academy|class|workshop|live|አካዳሚ|ስልጠና|akaadaamii|leenjii)/.test(q)) {
    const replies: Record<Lang, string> = {
      en: "Our Craft Academy offers hands-on Addis Ababa studio classes and live online LiveKit workshops on packaging design and paper craft. Check upcoming sessions on /learn/schedule.",
      am: "የዕደ ጥበብ አካዳሚያችን በአዲስ አበባ በአካል የሚሰጡ እና በኦንላይን በLiveKit የሚተላለፉ የማሸጊያ ስልጠናዎችን ይሰጣል። መርሃ ግብሩን /learn/schedule ላይ ይመልከቱ።",
      om: "Akaadaamiin Ogummaa keenya leenjii qaamaan Finfinnee fi toora interneetii LiveKit tiin kennama. Sagantaa isaa /learn/schedule irratti ilaalaa.",
    };
    return {
      reply: replies[lang],
      suggestedActions: [{ label: lang === "am" ? "ስልጠናዎችን ይመልከቱ" : lang === "om" ? "Leenjii Ilaali" : "View Workshops", href: "/learn/schedule" }],
    };
  }

  // Varied conversational fallback that avoids repeating the exact previous message
  const defaults: Record<Lang, string> = {
    en: "I'm here to help with anything on Arenguade! You can ask me things like 'Where is my latest order?', 'How much does 1,000 paper bags cost?', 'Why is there no cart?', or 'How do I change my password?'",
    am: "በአረንጓዴ ፕላትፎርም ላይ በማንኛውም ነገር ልረዳዎት እችላለሁ! ለምሳሌ 'ትዕዛዜ የት ደረሰ?'፣ 'ስለ ፕሮጀክቱ ንገረኝ'፣ 'ብጁ ቦርሳ እንዴት ልዘዝ?' ወይም 'የይለፍ ቃል እንዴት ልቀይር?' ብለው ይጠይቁኝ።",
    om: "Waa'ee Arenguade irratti waan barbaaddan isin gargaaruu nan danda'a! Fakkeenyaaf 'Ajajni koo eessa gahe?', 'Waa'ee pirojektichaa natti himi', ykn 'Akkamittan boorsaa ajaja?' jedhaa na gaafadhaa.",
  };

  const altDefaults: Record<Lang, string> = {
    en: "Tell me what you're looking to do today — whether it's designing custom packaging, checking a quote or balance, or learning about our Addis Ababa factory!",
    am: "ዛሬ ምን መስራት ይፈልጋሉ? ብጁ ማሸጊያ ማዘዝ፣ የዋጋ ግምት ማየት ወይም የትዕዛዝዎን ሁኔታ ማወቅ ከፈለጉ ይንገሩኝ።",
    om: "Har'a maal hojjechuu barbaaddu? Paakeejingii ajajuu, gatii tilmaamuu ykn haala ajajaa ilaaluu yoo barbaaddan natti himaa.",
  };

  const reply = lastAssistantMsg === defaults[lang] ? altDefaults[lang] : defaults[lang];

  return {
    reply,
    suggestedActions: [
      { label: lang === "am" ? "ዲዛይን ስቱዲዮ" : lang === "om" ? "Istudiyoo Dizaayinii" : "Design Studio", href: "/design-submission" },
      { label: lang === "am" ? "ትዕዛዞቼ" : lang === "om" ? "Ajaja Koo" : "Track Orders", href: ctx.signedIn ? "/dashboard/designs" : "/login" },
      { label: lang === "am" ? "ሙሉ መመሪያ" : lang === "om" ? "Qajeelfama" : "Full Help Guide", href: "/help" },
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
  const liveContext = await fetchLiveUserContext();
  const geminiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY)?.trim();
  const openAiKey = process.env.OPENAI_API_KEY?.trim();

  const langInstruction =
    effectiveLang === "am"
      ? "Respond in natural, warm, accurate Amharic (አማርኛ)."
      : effectiveLang === "om"
      ? "Respond in natural, warm, accurate Afaan Oromo."
      : "Respond in clear, warm, conversational English.";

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

    const models = ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-1.5-flash"];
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
              generationConfig: { temperature: 0.55, maxOutputTokens: 750 },
            }),
            signal: AbortSignal.timeout(12000),
          }
        );

        if (res.ok) {
          const data = await res.json();
          const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
          if (text) {
            const fallback = buildSmartResponse(message, effectiveLang, liveContext, history);
            return NextResponse.json(
              {
                success: true,
                reply: text,
                suggestedActions: fallback.suggestedActions,
                provider: "gemini",
                model,
              },
              { headers: { "Cache-Control": "private, no-store", Vary: "Cookie" } }
            );
          }
        } else {
          const errBody = await res.text().catch(() => "");
          console.warn(`Gemini ${model} failed (${res.status}):`, errBody.slice(0, 200));
        }
      } catch (err) {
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
          max_tokens: 700,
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
          const fallback = buildSmartResponse(message, effectiveLang, liveContext, history);
          return NextResponse.json(
            {
              success: true,
              reply: text,
              suggestedActions: fallback.suggestedActions,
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
    },
    { headers: { "Cache-Control": "private, no-store", Vary: "Cookie" } }
  );
}
