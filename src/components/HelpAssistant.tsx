"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Sparkles,
  X,
  Send,
  HelpCircle,
  ArrowRight,
  Bot,
  MessageCircle,
} from "lucide-react";
import { useLanguage, type Language } from "@/context/LanguageContext";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  actions?: Array<{ label: string; href: string }>;
}

const QUICK_PROMPTS: Record<Language, string[]> = {
  en: [
    "Why is there no cart in the catalog?",
    "How do I order custom packaging?",
    "How do I track my order?",
    "How do I change my password?",
  ],
  am: [
    "ካታሎጉ ውስጥ ለምን የግዢ ጋሪ የለም?",
    "ብጁ ማሸጊያ እንዴት ማዘዝ እችላለሁ?",
    "ትዕዛዜን እንዴት መከታተል እችላለሁ?",
    "የይለፍ ቃሌን እንዴት መቀየር እችላለሁ?",
  ],
  om: [
    "Kaataaloogii keessa maaliif kaartiin hin jiru?",
    "Paakeejingii akkamittan ajajachuu danda'a?",
    "Ajaja koo akkamittan hordofa?",
    "Jecha darbii koo akkamittan jijjiira?",
  ],
};

export default function HelpAssistant({ embedded = false }: { embedded?: boolean }) {
  const { t, lang } = useLanguage();
  const pathname = usePathname();
  const [open, setOpen] = useState(embedded);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const nextIdRef = useRef(1);

  const welcomeMessage: ChatMessage = {
    id: "welcome",
    role: "assistant",
    content: t.help_ai_welcome,
    actions: [
      { label: t.nav_design_studio, href: "/design-submission" },
      { label: t.nav_portfolio, href: "/products" },
    ],
  };

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, open]);

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    const userMsg: ChatMessage = {
      id: `u-${nextIdRef.current++}`,
      role: "user",
      content: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setSending(true);

    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: trimmed,
          lang,
          currentPath: pathname,
          history: messages.slice(-6).map((m) => ({
            role: m.role,
            content: m.content,
          })),
        }),
      });
      const data = await res.json();
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${nextIdRef.current++}`,
          role: "assistant",
          content: data.reply || t.help_ai_welcome,
          actions: Array.isArray(data.suggestedActions) ? data.suggestedActions : [],
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${nextIdRef.current++}`,
          role: "assistant",
          content: t.help_ai_welcome,
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const chatBody = (
    <div
      className={`flex flex-col bg-white border border-stone-200 overflow-hidden ${
        embedded
          ? "rounded-3xl shadow-xl h-[540px]"
          : "rounded-3xl shadow-2xl w-[calc(100vw-1.5rem)] sm:w-96 h-[500px] max-h-[78dvh]"
      }`}
    >
      {/* Header */}
      <div className="bg-[#1E3B2E] px-5 py-4 text-white flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-full bg-white/15 flex items-center justify-center text-[#E0B382]">
            <Bot size={18} />
          </div>
          <div>
            <h3 className="font-serif text-sm font-bold leading-tight">{t.help_ai_title}</h3>
            <p className="text-[10px] text-emerald-200/80">EN · አማርኛ · Afaan Oromo</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {!embedded && (
            <Link
              href="/help"
              onClick={() => setOpen(false)}
              className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
            >
              {t.nav_help}
            </Link>
          )}
          {!embedded && (
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="p-1.5 rounded-full hover:bg-white/10 text-white/80 hover:text-white cursor-pointer"
              aria-label="Close assistant"
            >
              <X size={16} />
            </button>
          )}
        </div>
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#FAF7F2]/60">
        {[welcomeMessage, ...messages].map((m) => (
          <div
            key={m.id}
            className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
          >
            <div
              className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                m.role === "user"
                  ? "bg-[#1E3B2E] text-white rounded-br-xs"
                  : "bg-white border border-stone-200 text-stone-800 rounded-bl-xs shadow-2xs"
              }`}
            >
              {m.content}
            </div>
            {m.actions && m.actions.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-1.5">
                {m.actions.map((act) => (
                  <Link
                    key={act.href + act.label}
                    href={act.href}
                    onClick={() => !embedded && setOpen(false)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#8C4B31]/10 hover:bg-[#8C4B31] text-[#8C4B31] hover:text-white text-[11px] font-bold transition-colors"
                  >
                    <span>{act.label}</span>
                    <ArrowRight size={11} />
                  </Link>
                ))}
              </div>
            )}
          </div>
        ))}

        {sending && (
          <div className="flex items-start">
            <div className="bg-white border border-stone-200 rounded-2xl px-3.5 py-2 text-xs text-stone-500">
              ...
            </div>
          </div>
        )}
      </div>

      {/* Quick Prompts */}
      <div className="px-3 py-2 border-t border-stone-100 bg-white flex gap-1.5 overflow-x-auto shrink-0">
        {QUICK_PROMPTS[lang].map((prompt) => (
          <button
            key={prompt}
            type="button"
            onClick={() => sendMessage(prompt)}
            className="shrink-0 text-[10px] font-semibold px-2.5 py-1 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-700 transition-colors cursor-pointer"
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage(input);
        }}
        className="p-3 border-t border-stone-200 bg-white flex items-center gap-2 shrink-0"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={t.help_ai_placeholder}
          className="flex-1 text-xs px-3.5 py-2.5 rounded-full bg-[#FAF7F2] border border-stone-300 focus:outline-none focus:ring-2 focus:ring-[#1E3B2E]/30 text-stone-900"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          className="px-3.5 py-2.5 rounded-full bg-[#1E3B2E] hover:bg-[#8C4B31] disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer"
          aria-label={t.help_ai_send}
        >
          <Send size={13} />
        </button>
      </form>
    </div>
  );

  if (embedded) {
    return chatBody;
  }

  return (
    <div className="fixed bottom-20 md:bottom-6 right-4 sm:right-6 z-40">
      {open ? (
        chatBody
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex items-center gap-2 px-4 py-3 rounded-full bg-[#1E3B2E] hover:bg-[#8C4B31] text-white shadow-xl border border-white/20 text-xs font-bold transition-all cursor-pointer"
          aria-label={t.help_ai_title}
        >
          <Sparkles size={15} className="text-[#E0B382]" />
          <span className="hidden sm:inline">{t.help_ai_title}</span>
          <MessageCircle size={15} className="sm:hidden" />
        </button>
      )}
    </div>
  );
}
