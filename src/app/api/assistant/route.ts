import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit } from "@/utils/rateLimit";
import { requireUser } from "@/utils/roles";
import { pool } from "@/utils/db";
import {
  COMPANY_KNOWLEDGE_CHUNKS,
  buildLiveDbChunks,
  retrieveRelevantChunks,
  type RagLang,
  type RetrievedChunk,
} from "@/utils/ragKnowledge";

interface SuggestedAction {
  label: string;
  href: string;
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

const SYSTEM_PROMPT = `You are the RAG-Based AI Assistant for Ethiopia Arenguade Paper Product (Arenguade Packaging & Craft Academy) in Addis Ababa, Ethiopia.
Before answering, the system retrieves relevant chunks from Arenguade's own company documents and live PostgreSQL database (provided in RETRIEVED_RAG_CONTEXT).

GROUNDING & PRIVACY RULES (CRITICAL):
1. Base your factual answers on RETRIEVED_RAG_CONTEXT. Cite specific order numbers, design titles, ETB amounts, bank accounts, workshop dates, or policy rules directly from the retrieved context.
2. Role-Based Access Control:
   - "guest": Only public docs and public catalog/academy/bank info are retrieved. Tell guests to sign in to check personal orders.
   - "customer" or "teacher": Only their OWN orders, designs, and balances are retrieved. If they ask for another person's or company's account/orders, refuse politely and explain that only Administrators can access other customers' accounts.
   - "admin": Full cross-customer database search is retrieved. Never expose passwords, password hashes, API keys, or internal tokens.
3. Out-of-scope requests (alarms, weather, unrelated topics): Politely explain you are the Arenguade Packaging & Craft Academy assistant and cannot perform external device actions.
4. Language: Reply warmly and naturally in the requested language (English, Amharic አማርኛ, or Afaan Oromo). Never repeat canned menus.`;

function detectEffectiveLang(message: string, uiLang: RagLang): RagLang {
  if (/[\u1200-\u137F]/.test(message)) return "am";
  const lower = message.toLowerCase();
  if (/\b(amharic|amharich|amharinya|amarigna)\b/.test(lower)) return "am";
  if (/\b(oromo|afaan oromo|afan oromo|oromiffa)\b/.test(lower)) return "om";
  if (/\b(akkam|nagaa|fayyaa|galatoomi|maali|eessa|ajaja|kaffaltii|dizaayinii|istudiyoo|kaataaloogii)\b/.test(lower)) {
    return "om";
  }
  return uiLang;
}

async function maybeExecuteSafeAction(message: string, userId: string | null): Promise<string | null> {
  if (!userId) return null;
  const q = message.toLowerCase();
  if (/(mark|clear).*(notification|notifications).*read/.test(q)) {
    try {
      await pool.query(
        `UPDATE public.notifications SET is_read = true WHERE user_id = $1 AND is_read = false`,
        [userId]
      );
      return "Done — I've marked all of your unread notifications as read.";
    } catch {
      return null;
    }
  }
  return null;
}

function synthesizeRagFallback(
  message: string,
  lang: RagLang,
  userRole: string | null,
  fullName: string | null,
  retrieved: RetrievedChunk[],
  history: Array<{ role: "user" | "assistant"; content: string }>
): { reply: string; suggestedActions: SuggestedAction[] } {
  const q = message.toLowerCase().trim();
  const firstName = fullName?.split(" ")[0] || "";
  const lastAssistantMsg = [...history].reverse().find((h) => h.role === "assistant")?.content || "";

  // Language switch
  if (/\b(amharic|amharich|amharinya|amarigna|speak amharic|in amharic)\b/.test(q) || /\b(afaan oromo|afan oromo|oromiffa|in oromo)\b/.test(q)) {
    if (lang === "om") {
      return {
        reply: `Eeyyee ${firstName}! Afaan Oromootiin isin gargaaruu nan danda'a. Waa'ee Istudiyoo Dizaayinii, kaataaloogii, ykn ajaja keessanii na gaafadhaa.`,
        suggestedActions: [{ label: "Istudiyoo Dizaayinii", href: "/design-submission" }],
      };
    }
    return {
      reply: `አዎ ${firstName}! በአማርኛ መነጋገርና መርዳት እችላለሁ። ስለ ትዕዛዝዎ ሁኔታ፣ 3D ዲዛይን ስቱዲዮ፣ ካታሎግ ወይም ክፍያ ይጠይቁኝ!`,
      suggestedActions: [
        { label: "ዲዛይን ስቱዲዮ", href: "/design-submission" },
        { label: "የማሳያ ካታሎግ", href: "/products" },
      ],
    };
  }

  // Out-of-scope
  if (/\b(alarm|timer|weather|volcano|medication|medicine|football|soccer|recipe|joke|music)\b/.test(q)) {
    const msg: Record<RagLang, string> = {
      en: "I'm Arenguade's RAG assistant, grounded in our packaging factory documents and database — so I can't set device alarms or check external topics. Ask me about custom bags/boxes, your orders & balances, bank accounts, or Craft Academy classes!",
      am: "እኔ በአረንጓዴ ፋብሪካ ሰነዶችና ዳታቤዝ ላይ የተመሰረተ ረዳት ነኝ፤ ስለዚህ አላርም ማስተካከል አልችልም። ስለ ብጁ ማሸጊያ፣ ትዕዛዞችዎ፣ የባንክ ሂሳብ ወይም አካዳሚ ይጠይቁኝ!",
      om: "Ani gargaaraa Arenguade RAG ragaalee fi daataabeezii warshaa irratti hundaa'e waanan ta'eef alaarmii dhaabuu hin danda'u. Waa'ee paakeejingii, ajajaa fi akaadaamii na gaafadhaa!",
    };
    return { reply: msg[lang], suggestedActions: [{ label: "Design Studio", href: "/design-submission" }] };
  }

  // Cross-account privacy check for non-admins
  const asksOtherAccount =
    /\b(other|another|someone|anyone|all users|all customers|customer's|bethel|company's)\b.*\b(account|order|orders|design|designs|email|phone|balance)\b/.test(q) ||
    /\b(list|show|get|access)\b.*\b(all|other)\b.*\b(orders|designs|users|accounts)\b/.test(q);
  if (asksOtherAccount && userRole !== "admin") {
    const denied: Record<RagLang, string> = {
      en: "For customer privacy and security, I can only retrieve your own orders, designs, and balances. Only Administrators have permission to access other customers' accounts.",
      am: "ለደንበኞች ግላዊነት ሲባል የእርስዎን ትዕዛዞችና ዲዛይኖች ብቻ ማየት እችላለሁ። የሌሎች ደንበኞችን አካውንት ማየት የሚችሉት አስተዳዳሪዎች (Admin) ብቻ ናቸው።",
      om: "Iccitii maamiltootaa eeguuf ajajaa fi dizaayinii keessan qofa arguu nan danda'a. Akkaawuntii nama biraa ilaaluu kan danda'an Admin qofa.",
    };
    return { reply: denied[lang], suggestedActions: [{ label: "My Designs", href: "/dashboard/designs" }] };
  }

  // Greeting
  const isGreeting =
    /^(hey|hi|hello|hola|selam|salam|akkam|good\s*(morning|afternoon|evening)|how are you|are you (there|here)|you there|anyone there)[\s!?.]*$/i.test(q) ||
    (/(ሰላም|እንዴት|እንደት|ደህና|ነሽ|ነህ|ነስህ|akkam|nagaa|fayyaa)/.test(q) && q.length < 40);
  if (isGreeting) {
    const greet: Record<RagLang, string> = {
      en: userRole
        ? `Hey ${firstName || "there"}! I'm connected to Arenguade's live database and company knowledge base. Ask me anything about your orders, quotes, Design Studio, or catalog!`
        : "Hey! I'm Arenguade's RAG assistant, connected to our live packaging catalog, Design Studio specs, and factory docs. How can I help you today?",
      am: userRole
        ? `ሰላም ${firstName}! ከአረንጓዴ ቀጥታ ዳታቤዝና መረጃ ጋር ተገናኝቻለሁ። ስለ ትዕዛዝዎ፣ ዋጋ ወይም ዲዛይን ስቱዲዮ ይጠይቁኝ!`
        : "ሰላም! ከአረንጓዴ ፋብሪካ መረጃና ዳታቤዝ ጋር ተገናኝቻለሁ። ዛሬ በምን ልረዳዎት?",
      om: userRole
        ? `Akkam ${firstName}! Daataabeezii Arenguade waliin wal qabatee jira. Waa'ee ajajaa, gatii ykn Istudiyoo Dizaayinii na gaafadhaa!`
        : "Akkam! Ragaalee fi daataabeezii Arenguade waliin wal qabatee jira. Har'a maaliin isin gargaaru?",
    };
    return {
      reply: greet[lang],
      suggestedActions: [
        { label: "Design Studio", href: "/design-submission" },
        { label: "Showcase Catalog", href: "/products" },
      ],
    };
  }

  // Synthesize directly from retrieved RAG chunks!
  if (retrieved.length > 0) {
    const top = retrieved.slice(0, 3);
    const pickText = (c: RetrievedChunk) =>
      lang === "am" && c.content_am ? c.content_am : lang === "om" && c.content_om ? c.content_om : c.content;

    const synthesized = top.map((c) => pickText(c)).join("\n\n");
    const actions: SuggestedAction[] = [];
    const seenHref = new Set<string>();
    for (const c of top) {
      if (c.href && !seenHref.has(c.href)) {
        seenHref.add(c.href);
        actions.push({ label: c.title.slice(0, 28), href: c.href });
      }
    }

    return { reply: synthesized, suggestedActions: actions.slice(0, 3) };
  }

  const fallback: Record<RagLang, string> = {
    en: "I searched our company docs and live database, and I'm ready to help! Try asking about your orders, Design Studio pricing, Showcase Catalog, bank accounts, or Craft Academy.",
    am: "ከኩባንያው ሰነዶችና ዳታቤዝ ፈልጌ ልረዳዎት ዝግጁ ነኝ! ስለ ትዕዛዝዎ፣ ዲዛይን ስቱዲዮ፣ ካታሎግ ወይም የባንክ ሂሳብ ይጠይቁኝ።",
    om: "Ragaalee fi daataabeezii keenya irraa isin gargaaruuf qophiidha! Waa'ee ajaja keessanii, Istudiyoo Dizaayinii ykn kaataaloogii na gaafadhaa.",
  };
  const altFallback: Record<RagLang, string> = {
    en: "Ask me a specific question about Arenguade Packaging — for example, 'Where is my order?', 'Which banks do you accept?', or 'What sizes of safety boxes do you make?'",
    am: "ስለ አረንጓዴ ፓኬጂንግ ግልጽ ጥያቄ ይጠይቁኝ — ለምሳሌ 'ትዕዛዜ የት ደረሰ?' ወይም 'የትኞቹን ባንኮች ትቀበላላችሁ?'",
    om: "Gaaffii addaa waa'ee Arenguade na gaafadhaa — fakkeenyaaf 'Ajajni koo eessa gahe?' ykn 'Baankii kamtu fudhatama?'",
  };

  return {
    reply: lastAssistantMsg === fallback[lang] ? altFallback[lang] : fallback[lang],
    suggestedActions: [
      { label: "Design Studio", href: "/design-submission" },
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
  const user = await requireUser().catch(() => null);

  // Execute safe user action if requested
  const actionReply = await maybeExecuteSafeAction(message, user?.id || null);
  if (actionReply) {
    return NextResponse.json(
      {
        success: true,
        reply: actionReply,
        suggestedActions: [{ label: "View Notifications", href: "/dashboard/notifications" }],
        retrievedSources: [{ title: "User Notifications", source: "Live Database · Action", href: "/dashboard/notifications" }],
        provider: "rag-action",
      },
      { headers: { "Cache-Control": "private, no-store", Vary: "Cookie" } }
    );
  }

  // RAG Step 1: Retrieve from Company Documents + Live PostgreSQL Database (role-scoped)
  const dbChunks = await buildLiveDbChunks(pool, user, message);
  const allChunks = [...COMPANY_KNOWLEDGE_CHUNKS, ...dbChunks];
  const retrieved = retrieveRelevantChunks(message, allChunks, user?.role || null, 6);

  const retrievedSources = retrieved.slice(0, 4).map((c) => ({
    title: c.title,
    source: c.source,
    href: c.href,
  }));

  const ragContextPayload = {
    accessLevel: user?.role || "guest",
    signedIn: Boolean(user),
    userName: user?.full_name || null,
    retrievedChunks: retrieved.map((c) => ({
      source: c.source,
      title: c.title,
      content: c.content,
      href: c.href || null,
    })),
  };

  const geminiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY)?.trim();
  const openAiKey = process.env.OPENAI_API_KEY?.trim();

  const langInstruction =
    effectiveLang === "am"
      ? "Respond in natural, warm, accurate Amharic (አማርኛ)."
      : effectiveLang === "om"
      ? "Respond in natural, warm, accurate Afaan Oromo."
      : "Respond in clear, warm, conversational English.";

  let fallbackReason = !geminiKey && !openAiKey ? "missing_api_key" : "provider_error";

  // RAG Step 2: Grounded Generation via Gemini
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
            text: `${langInstruction}\nCurrent page: ${currentPath || "unknown"}\nRETRIEVED_RAG_CONTEXT: ${JSON.stringify(ragContextPayload)}\n\nUser Question: ${message}`,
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
              generationConfig: { temperature: 0.45, maxOutputTokens: 800 },
            }),
            signal: AbortSignal.timeout(12000),
          }
        );

        if (res.ok) {
          const data = await res.json();
          const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
          if (text) {
            const synth = synthesizeRagFallback(message, effectiveLang, user?.role || null, user?.full_name || null, retrieved, history);
            return NextResponse.json(
              {
                success: true,
                reply: text,
                suggestedActions: synth.suggestedActions,
                retrievedSources,
                provider: "gemini-rag",
                model,
              },
              { headers: { "Cache-Control": "private, no-store", Vary: "Cookie" } }
            );
          }
        } else {
          fallbackReason = `gemini_${res.status}`;
        }
      } catch {
        fallbackReason = "gemini_network_error";
      }
    }
  }

  // OpenAI RAG fallback if configured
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
          temperature: 0.45,
          max_tokens: 750,
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            ...history.map((h) => ({ role: h.role, content: h.content })),
            {
              role: "user",
              content: `${langInstruction}\nCurrent page: ${currentPath || "unknown"}\nRETRIEVED_RAG_CONTEXT: ${JSON.stringify(ragContextPayload)}\n\nUser Question: ${message}`,
            },
          ],
        }),
        signal: AbortSignal.timeout(12000),
      });
      if (res.ok) {
        const data = await res.json();
        const text = data?.choices?.[0]?.message?.content?.trim();
        if (text) {
          const synth = synthesizeRagFallback(message, effectiveLang, user?.role || null, user?.full_name || null, retrieved, history);
          return NextResponse.json(
            {
              success: true,
              reply: text,
              suggestedActions: synth.suggestedActions,
              retrievedSources,
              provider: "openai-rag",
            },
            { headers: { "Cache-Control": "private, no-store", Vary: "Cookie" } }
          );
        }
      }
    } catch {
      // fall through to local RAG synthesis
    }
  }

  // Local RAG synthesis from retrieved DB & document chunks
  const synth = synthesizeRagFallback(
    message,
    effectiveLang,
    user?.role || null,
    user?.full_name || null,
    retrieved,
    history
  );
  return NextResponse.json(
    {
      success: true,
      reply: synth.reply,
      suggestedActions: synth.suggestedActions,
      retrievedSources,
      provider: "local-rag",
      fallbackReason: user?.role === "admin" ? fallbackReason : undefined,
    },
    { headers: { "Cache-Control": "private, no-store", Vary: "Cookie" } }
  );
}
