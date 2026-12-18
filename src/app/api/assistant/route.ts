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

const SYSTEM_PROMPT = `You are the expert AI Assistant for Ethiopia Arenguade Paper Product (Arenguade Packaging & Craft Academy).
You have deep knowledge of the entire platform AND live access to the signed-in user's orders, design briefs, production stages, and balances (provided in LIVE_USER_CONTEXT).

Platform architecture & rules:
1. Packaging Catalog (/products): Client showcase ONLY (custom packaging built for specific partner companies with their brand names). There is NO shopping cart because branded client packaging cannot be ordered off-the-shelf. Customers click "Customize Similar" to open the Design Studio.
2. Design Studio (/design-submission): Supports Paper Bags, Corrugated Boxes, and Safety Boxes. Customers configure dimensions, GSM, colors, handles, finishes, quantity, turnaround, or upload artwork (.AI, .PDF, .EPS, .PNG). Admin controls all listings, option prices, and UI/UX settings from /admin/settings.
3. Custom Order Lifecycle & Tracking:
   - Customer submits brief (status: new) -> Admin reviews & quotes deposit + total price (quoted) -> Customer accepts & uploads deposit bank transfer receipt -> Admin verifies deposit (approved / in production) -> Admin advances production stages (printing, cutting, assembly, quality_check, ready_for_delivery, delivered) -> If an outstanding balance remains, customer submits balance receipt in DesignSettlement and Admin verifies the bank receipt before marking fully paid/delivered.
   - Customer tracks everything in /dashboard/designs and /dashboard/orders/[id].
4. Profile & Security (/profile): Users can update name, phone, avatar, and change password under "Security & Password".
5. Craft Academy (/learn, /learn/schedule): Hands-on & LiveKit live classes.
6. Languages: English (EN), Amharic (አማ), Afaan Oromo (OM).

When the user asks "where is my order", "what is my status", "how much do I owe", etc., ALWAYS cite their exact order numbers, design titles, statuses, stages, and remaining balances from LIVE_USER_CONTEXT. If not signed in, politely direct them to /login. Always answer in the requested language.`;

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
  ctx: LiveContext
): { reply: string; suggestedActions: SuggestedAction[] } {
  const q = message.toLowerCase();

  // 0. Greetings & conversational check-ins
  if (/^(hey|hi|hello|hola|selam|salam|akkam|good\s*(morning|afternoon|evening)|are you (there|here)|you there|anyone there|testing|test)[\s!?.]*$/i.test(q.trim())) {
    const greetings: Record<Lang, string> = {
      en: ctx.signedIn
        ? `Hey ${ctx.fullName?.split(" ")[0] || "there"}! Yes, I'm right here and ready to help. You can ask me about your orders, remaining balances, how to design custom packaging, or anything else on the site.`
        : "Hey! Yes, I'm here and ready to help. Ask me how to design custom packaging, why the catalog is showcase-only, or sign in to check your live order status.",
      am: ctx.signedIn
        ? `ሰላም ${ctx.fullName?.split(" ")[0] || ""}! አዎ እዚህ ነኝ። ስለ ትዕዛዝዎ ሁኔታ፣ ቀሪ ክፍያ፣ ዲዛይን ስቱዲዮ ወይም ስለ ማንኛውም ነገር ይጠይቁኝ።`
        : "ሰላም! አዎ እዚህ ነኝ። ስለ ዲዛይን ስቱዲዮ፣ ስለ ካታሎጉ ወይም ስለ ትዕዛዝ አሰራር ማንኛውንም ጥያቄ ይጠይቁኝ።",
      om: ctx.signedIn
        ? `Akkam ${ctx.fullName?.split(" ")[0] || ""}! Eeyyee, asuma jira. Waa'ee haala ajaja keessanii, kaffaltii hafe ykn Istudiyoo Dizaayinii na gaafachuu dandeessu.`
        : "Akkam! Eeyyee, asuma jira. Waa'ee Istudiyoo Dizaayinii, kaataaloogii ykn adeemsa ajajaa waan barbaaddan na gaafadhaa.",
    };
    return {
      reply: greetings[lang],
      suggestedActions: ctx.signedIn
        ? [
            { label: lang === "am" ? "ትዕዛዞቼ" : lang === "om" ? "Ajaja Koo" : "My Orders", href: "/dashboard/orders" },
            { label: lang === "am" ? "ዲዛይን ስቱዲዮ" : lang === "om" ? "Istudiyoo Dizaayinii" : "Design Studio", href: "/design-submission" },
          ]
        : [
            { label: lang === "am" ? "ዲዛይን ስቱዲዮ" : lang === "om" ? "Istudiyoo Dizaayinii" : "Design Studio", href: "/design-submission" },
            { label: lang === "am" ? "ይግቡ" : lang === "om" ? "Seeni" : "Sign In", href: "/login" },
          ],
    };
  }

  // 1. Live Order / Design Tracking questions ("where is my order", "my order", "status", "track", "balance", "payment")
  if (/(where|order|track|status|my design|balance|outstanding|paid|payment|receipt|arn-|ትዕዛዜ|የት|ሁኔታ|ክፍያ|ajaja koo|eessa|haala|kaffaltii)/.test(q)) {
    if (!ctx.signedIn) {
      const msg: Record<Lang, string> = {
        en: "Please sign in first so I can look up your live orders, production stages, and remaining balances.",
        am: "የእርስዎን ትዕዛዞች፣ የምርት ደረጃ እና ቀሪ ክፍያ ለማየት እባክዎ መጀመሪያ ይግቡ።",
        om: "Ajaja keessan, sadarkaa oomishaa fi kaffaltii hafe ilaaluuf jalqaba seenaa.",
      };
      return {
        reply: msg[lang],
        suggestedActions: [{ label: lang === "am" ? "ይግቡ" : lang === "om" ? "Seeni" : "Sign In", href: "/login?returnTo=/dashboard/orders" }],
      };
    }

    // Admin asking about queues/orders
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
          ? ` · Outstanding balance: ${d.outstanding.toLocaleString()} ETB`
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
        en: "You don't have any submitted design briefs or orders yet. Open the Design Studio to start your first custom packaging order!",
        am: "እስካሁን ምንም የዲዛይን ጥያቄ ወይም ትዕዛዝ አላስገቡም። የመጀመሪያውን ትዕዛዝ ለመጀመር ዲዛይን ስቱዲዮን ይክፈቱ!",
        om: "Hanga ammaatti dizaayinii ykn ajaja hin ergine. Ajaja jalqabaa eegaluuf Istudiyoo Dizaayinii banaa!",
      };
      return {
        reply: empty[lang],
        suggestedActions: [{ label: "Open Design Studio", href: "/design-submission" }],
      };
    }

    return { reply: lines.join(" "), suggestedActions: actions };
  }

  // 2. Catalog / Showcase / Cart
  if (/(catalog|showcase|cart|buy|direct|sample|ካታሎግ|ጋሪ|ሾውኬዝ|kaataaloogii|agarsiisa)/.test(q)) {
    const replies: Record<Lang, string> = {
      en: "Our Packaging Catalog (/products) is a showcase of custom packaging built for specific partner brands with their logos. Because those items carry another company's branding, there is no shopping cart—click 'Customize Similar' on any showcase piece or open the Design Studio to order your own branded batch.",
      am: "የማሸጊያ ካታሎጋችን ለተወሰኑ ድርጅቶች በስማቸው የተሰሩ የማሳያ ናሙናዎችን ያሳያል። እነዚህ ምርቶች በሌላ ድርጅት ሎጎ የተሰሩ ስለሆኑ የግዢ ጋሪ የለም። በምትኩ 'ተመሳሳይ ይዘዙ' የሚለውን በመጫን ወይም ዲዛይን ስቱዲዮን በመክፈት የራስዎን ብጁ ማሸጊያ ማዘዝ ይችላሉ።",
      om: "Kaataaloogiin keenya agarsiisa paakeejingii dhaabbilee biroof maqaa isaaniitiin hojjetaman qofa dha. Kanaafuu kaartiin bittaa hin jiru. 'Kan Fakkaatu Ajaji' tuquun ykn Istudiyoo Dizaayinii banuun paakeejingii maqaa keessaniin ajajuu dandeessu.",
    };
    return {
      reply: replies[lang],
      suggestedActions: [
        { label: lang === "am" ? "ካታሎግ ይመልከቱ" : lang === "om" ? "Kaataaloogii Ilaali" : "Browse Showcase", href: "/products" },
        { label: lang === "am" ? "ዲዛይን ስቱዲዮ" : lang === "om" ? "Istudiyoo Dizaayinii" : "Open Design Studio", href: "/design-submission" },
      ],
    };
  }

  // 3. Design Studio / Pricing / How to order
  if (/(design|studio|quote|custom|bag|box|gsm|price|ዲዛይን|ስቱዲዮ|ዋጋ|dizaayinii|istudiyoo|gatii)/.test(q)) {
    const replies: Record<Lang, string> = {
      en: "To order custom packaging: 1) Open Design Studio (/design-submission), 2) Choose Paper Bag, Corrugated Box, or Safety Box, 3) Configure size, GSM weight, color, handle & print finish (or upload artwork), and 4) Submit. Our engineers review and quote within 1 business day.",
      am: "ብጁ ማሸጊያ ለማዘዝ፡ 1) ዲዛይን ስቱዲዮን ይክፈቱ፣ 2) የማሸጊያ አይነት ይምረጡ፣ 3) መጠን፣ GSM፣ ቀለም እና ማተሚያ ይምረጡ ወይም አርትዎርክ ይጫኑ፣ 4) ያስገቡ። ፋብሪካችን ገምግሞ ዋጋ ይልክልዎታል።",
      om: "Paakeejingii ajajuuf: 1) Istudiyoo Dizaayinii banaa, 2) Gosa paakeejingii filadhaa, 3) Safartuu, ulfaatina GSM, halluu fi maxxansa filadhaa ykn faayilii dizaayinii olkaa'aa, 4) Ergaa. Warshaan keenya ilaalee gatii isiniif erga.",
    };
    return {
      reply: replies[lang],
      suggestedActions: [{ label: "Go to Design Studio", href: "/design-submission" }],
    };
  }

  // 4. Password / Profile
  if (/(password|profile|account|security|login|የይለፍ|መገለጫ|መለያ|jecha darbii|piroofaayilii|herrega)/.test(q)) {
    const replies: Record<Lang, string> = {
      en: "To update your contact details or change your password, open Your Profile (/profile) and use the 'Security & Password' section at the bottom of the page.",
      am: "መገለጫዎን ለማስተካከል ወይም የይለፍ ቃልዎን ለመቀየር ወደ መገለጫ ገጽ (/profile) ይሂዱ እና 'ደህንነት እና የይለፍ ቃል' ክፍል ላይ የአሁኑን እና አዲሱን የይለፍ ቃል ያስገቡ።",
      om: "Odeeffannoo keessan jijjiiruuf ykn jecha darbii haaromsuuf fuula Piroofaayilii (/profile) banaatii kutaa 'Nageenya fi Jecha Darbii' fayyadamaa.",
    };
    return {
      reply: replies[lang],
      suggestedActions: [{ label: "Open Profile Settings", href: "/profile" }],
    };
  }

  // 5. Academy / Workshops
  if (/(learn|academy|class|workshop|live|አካዳሚ|ስልጠና|akaadaamii|leenjii)/.test(q)) {
    const replies: Record<Lang, string> = {
      en: "Our Craft Academy offers hands-on Addis Ababa studio classes and live online LiveKit masterclasses. Visit /learn/schedule to register.",
      am: "የዕደ ጥበብ አካዳሚያችን በአዲስ አበባ በአካል የሚሰጡ እና በኦንላይን በLiveKit የሚተላለፉ ስልጠናዎችን ይሰጣል።",
      om: "Akaadaamiin Ogummaa keenya leenjii qaamaan Finfinnee fi toora interneetii LiveKit tiin kennama.",
    };
    return {
      reply: replies[lang],
      suggestedActions: [{ label: "View Workshops", href: "/learn/schedule" }],
    };
  }

  const defaults: Record<Lang, string> = {
    en: "I can help you track your live orders & balances, configure custom packaging in the Design Studio, explain why the Catalog is showcase-only, or guide you to Profile & Password settings.",
    am: "ትዕዛዝዎን እና ቀሪ ክፍያዎን መከታተል፣ በዲዛይን ስቱዲዮ ብጁ ትዕዛዝ መስራት፣ ስለ ካታሎጉ ማወቅ ወይም የይለፍ ቃል መቀየር ላይ ልረዳዎት እችላለሁ።",
    om: "Ajaja keessan hordofuu, Istudiyoo Dizaayinii keessatti ajajuu, waa'ee kaataaloogii baruuf ykn jecha darbii jijjiiruuf isin gargaaruu nan danda'a.",
  };

  return {
    reply: defaults[lang],
    suggestedActions: [
      { label: "Design Studio", href: "/design-submission" },
      { label: "Track Orders", href: "/dashboard/orders" },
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
  const liveContext = await fetchLiveUserContext();
  const geminiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY)?.trim();

  if (geminiKey) {
    const langInstruction =
      lang === "am"
        ? "Respond in natural, accurate Amharic."
        : lang === "om"
        ? "Respond in natural, accurate Afaan Oromo."
        : "Respond in clear, concise, friendly English.";

    // Normalize history so it strictly alternates user -> model and starts with user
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
    // Ensure last history item isn't 'user' before appending the new 'user' turn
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
              generationConfig: { temperature: 0.45, maxOutputTokens: 700 },
            }),
            signal: AbortSignal.timeout(12000),
          }
        );

        if (res.ok) {
          const data = await res.json();
          const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
          if (text) {
            const fallback = buildSmartResponse(message, lang, liveContext);
            return NextResponse.json({
              success: true,
              reply: text,
              suggestedActions: fallback.suggestedActions,
              provider: "gemini",
              model,
            });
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

  const smart = buildSmartResponse(message, lang, liveContext);
  return NextResponse.json({
    success: true,
    reply: smart.reply,
    suggestedActions: smart.suggestedActions,
    provider: "guided-assistant",
  });
}
