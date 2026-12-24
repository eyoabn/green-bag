"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Sparkles,
  X,
  Send,
  ArrowRight,
  Bot,
  MessageCircle,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useLanguage, type Language } from "@/context/LanguageContext";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  actions?: Array<{ label: string; href: string }>;
  sources?: Array<{ title: string; source: string; href?: string }>;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

const QUICK_PROMPTS: Record<Language, string[]> = {
  en: [
    "Tell me about this project",
    "Where is my order?",
    "Why is there no cart?",
    "How do I order custom packaging?",
  ],
  am: [
    "ስለዚህ ፕሮጀክት ንገረኝ",
    "ትዕዛዜ የት ደረሰ?",
    "ካታሎጉ ውስጥ ለምን ጋሪ የለም?",
    "ብጁ ማሸጊያ እንዴት ልዘዝ?",
  ],
  om: [
    "Waa'ee pirojektichaa natti himi",
    "Ajajni koo eessa gahe?",
    "Kaataaloogii keessa maaliif kaartiin hin jiru?",
    "Paakeejingii akkamittan ajaja?",
  ],
};

function getSpeechLocale(lang: Language, text?: string): string {
  if (text && /[\u1200-\u137F]/.test(text)) return "am-ET";
  if (lang === "am") return "am-ET";
  if (lang === "om") return "om-ET";
  return "en-US";
}

function cleanTextForSpeech(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*_`#]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export default function HelpAssistant({ embedded = false }: { embedded?: boolean }) {
  const { t, lang } = useLanguage();
  const pathname = usePathname();
  const [open, setOpen] = useState(embedded);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [listening, setListening] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [aiModeLabel, setAiModeLabel] = useState<string | null>(null);
  const [voiceSupported] = useState(() => {
    if (typeof window === "undefined") return false;
    const w = window as unknown as {
      SpeechRecognition?: SpeechRecognitionConstructor;
      webkitSpeechRecognition?: SpeechRecognitionConstructor;
    };
    return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
  });

  const scrollRef = useRef<HTMLDivElement>(null);
  const nextIdRef = useRef(1);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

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

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const stopSpeaking = useCallback(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingId(null);
  }, []);

  const speakText = useCallback(
    (msgId: string, rawText: string) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
      if (speakingId === msgId) {
        stopSpeaking();
        return;
      }
      window.speechSynthesis.cancel();
      const cleaned = cleanTextForSpeech(rawText);
      if (!cleaned) return;

      const utterance = new SpeechSynthesisUtterance(cleaned);
      const locale = getSpeechLocale(lang, cleaned);
      utterance.lang = locale;
      utterance.rate = 1.0;

      const voices = window.speechSynthesis.getVoices();
      const matchedVoice =
        voices.find((v) => v.lang.toLowerCase().startsWith(locale.split("-")[0])) ||
        voices.find((v) => v.lang.toLowerCase().startsWith("en"));
      if (matchedVoice) utterance.voice = matchedVoice;

      utterance.onend = () => setSpeakingId(null);
      utterance.onerror = () => setSpeakingId(null);
      setSpeakingId(msgId);
      window.speechSynthesis.speak(utterance);
    },
    [lang, speakingId, stopSpeaking]
  );

  const sendMessage = useCallback(
    async (text: string, options?: { viaVoice?: boolean }) => {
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
            history: messages.slice(-8).map((m) => ({
              role: m.role,
              content: m.content,
            })),
          }),
        });
        const data = await res.json();
        const replyText = data.reply || t.help_ai_welcome;
        const assistantId = `a-${nextIdRef.current++}`;
        if (data.provider === "gemini-rag" || data.provider === "openai-rag") {
          setAiModeLabel("RAG + Live LLM");
        } else if (data.fallbackReason) {
          setAiModeLabel(`RAG (${data.fallbackReason})`);
        } else {
          setAiModeLabel("RAG Mode");
        }
        setMessages((prev) => [
          ...prev,
          {
            id: assistantId,
            role: "assistant",
            content: replyText,
            actions: Array.isArray(data.suggestedActions) ? data.suggestedActions : [],
            sources: Array.isArray(data.retrievedSources) ? data.retrievedSources : [],
          },
        ]);
        if (autoSpeak || options?.viaVoice) {
          speakText(assistantId, replyText);
        }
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
    },
    [autoSpeak, lang, messages, pathname, sending, speakText, t.help_ai_welcome]
  );

  const toggleVoiceInput = () => {
    if (typeof window === "undefined") return;
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const w = window as unknown as {
      SpeechRecognition?: SpeechRecognitionConstructor;
      webkitSpeechRecognition?: SpeechRecognitionConstructor;
    };
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) return;

    stopSpeaking();
    const rec = new SpeechRec();
    rec.lang = getSpeechLocale(lang);
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.continuous = false;

    let finalTranscript = "";
    rec.onresult = (event) => {
      let combined = "";
      for (let i = 0; i < event.results.length; i++) {
        const res = event.results[i];
        combined += res[0].transcript;
        if (res.isFinal) {
          finalTranscript = combined.trim();
        }
      }
      setInput(combined);
    };

    rec.onerror = () => {
      setListening(false);
    };

    rec.onend = () => {
      setListening(false);
      if (finalTranscript) {
        void sendMessage(finalTranscript, { viaVoice: true });
      }
    };

    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const chatBody = (
    <div
      className={`flex flex-col bg-white border border-stone-200 overflow-hidden ${
        embedded
          ? "rounded-3xl shadow-xl h-[540px]"
          : "rounded-3xl shadow-2xl w-[calc(100vw-1.5rem)] sm:w-96 h-[520px] max-h-[80dvh]"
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
            <p className="text-[10px] text-emerald-200/80">
              {aiModeLabel ? `${aiModeLabel} · ` : ""}Voice & Chat · EN · አማ · OM
            </p>
          </div>
        </div>
        {speakingId && (
          <button
            type="button"
            onClick={stopSpeaking}
            className="inline-flex items-center gap-1 rounded-full bg-red-500/90 hover:bg-red-600 px-2.5 py-1 text-[10px] font-bold text-white cursor-pointer"
          >
            <VolumeX size={12} />
            <span>Stop</span>
          </button>
        )}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              const next = !autoSpeak;
              setAutoSpeak(next);
              if (!next) stopSpeaking();
            }}
            title={autoSpeak ? "Mute auto-voice replies" : "Enable auto-voice replies"}
            aria-label={autoSpeak ? "Mute auto-voice replies" : "Enable auto-voice replies"}
            className={`p-1.5 rounded-full transition-colors cursor-pointer ${
              autoSpeak ? "bg-[#E0B382] text-[#1E3B2E]" : "bg-white/10 text-white/80 hover:bg-white/20"
            }`}
          >
            {autoSpeak ? <Volume2 size={14} /> : <VolumeX size={14} />}
          </button>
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
              onClick={() => {
                stopSpeaking();
                setOpen(false);
              }}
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
              <p className="whitespace-pre-wrap">{m.content}</p>
              {m.role === "assistant" && (
                <div className="mt-1.5 flex items-center justify-between gap-2">
                  {m.sources && m.sources.length > 0 ? (
                    <span className="text-[9px] text-stone-400 truncate">
                      Sources: {m.sources.map((s) => s.source.replace("Live Database · ", "DB: ").replace("Company Docs · ", "Doc: ")).join(" · ")}
                    </span>
                  ) : (
                    <span />
                  )}
                  <button
                    type="button"
                    onClick={() => speakText(m.id, m.content)}
                    className="inline-flex items-center gap-1 text-[10px] font-semibold text-stone-500 hover:text-[#1E3B2E] cursor-pointer shrink-0"
                    aria-label={speakingId === m.id ? "Stop speaking" : "Listen to reply"}
                  >
                    {speakingId === m.id ? <VolumeX size={11} /> : <Volume2 size={11} />}
                    <span>{speakingId === m.id ? "Stop" : "Listen"}</span>
                  </button>
                </div>
              )}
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
              Thinking...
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

      {/* Input + Voice */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage(input);
        }}
        className="p-3 border-t border-stone-200 bg-white flex items-center gap-2 shrink-0"
      >
        {voiceSupported && (
          <button
            type="button"
            onClick={toggleVoiceInput}
            title={listening ? "Stop listening" : "Speak your question"}
            aria-label={listening ? "Stop voice input" : "Start voice input"}
            className={`p-2.5 rounded-full transition-colors cursor-pointer shrink-0 ${
              listening
                ? "bg-red-600 text-white animate-pulse"
                : "bg-stone-100 hover:bg-stone-200 text-stone-700"
            }`}
          >
            {listening ? <MicOff size={14} /> : <Mic size={14} />}
          </button>
        )}
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={listening ? "Listening..." : t.help_ai_placeholder}
          className="flex-1 text-xs px-3.5 py-2.5 rounded-full bg-[#FAF7F2] border border-stone-300 focus:outline-none focus:ring-2 focus:ring-[#1E3B2E]/30 text-stone-900"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          className="px-3.5 py-2.5 rounded-full bg-[#1E3B2E] hover:bg-[#8C4B31] disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer shrink-0"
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
