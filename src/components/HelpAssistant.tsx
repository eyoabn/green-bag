"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Sparkles,
  X,
  Send,
  ArrowRight,
  MessageCircle,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Database,
  FileText,
  Crown,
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
          setAiModeLabel("Concierge RAG · Live");
        } else if (data.fallbackReason) {
          setAiModeLabel(`Concierge RAG (${data.fallbackReason})`);
        } else {
          setAiModeLabel("Concierge RAG");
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
      className={`flex flex-col bg-[#FAF7F2] border border-[#E0B382]/35 overflow-hidden ${
        embedded
          ? "rounded-[28px] shadow-2xl shadow-stone-900/10 h-[580px]"
          : "rounded-[28px] shadow-2xl shadow-stone-950/25 w-[calc(100vw-1.5rem)] sm:w-[410px] h-[560px] max-h-[82dvh]"
      }`}
    >
      {/* Luxury Concierge Header */}
      <div className="relative bg-gradient-to-br from-[#162C22] via-[#1E3B2E] to-[#274B3A] px-5 py-4 text-white shrink-0 border-b border-[#E0B382]/25">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="relative w-10 h-10 rounded-full bg-gradient-to-br from-[#E0B382] to-[#B6824E] p-[1.5px] shrink-0 shadow-md">
              <div className="w-full h-full rounded-full bg-[#162C22] flex items-center justify-center text-[#E0B382]">
                <Crown size={17} />
              </div>
              <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#162C22]" />
            </div>
            <div className="min-w-0">
              <h3 className="font-serif text-[15px] font-bold tracking-wide text-[#FAF7F2] truncate">
                {t.help_ai_title}
              </h3>
              <p className="text-[10px] tracking-wider uppercase text-[#E0B382]/90 truncate">
                {aiModeLabel || "Concierge RAG"} · EN · አማ · OM
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {speakingId && (
              <button
                type="button"
                onClick={stopSpeaking}
                className="inline-flex items-center gap-1 rounded-full bg-red-500/90 hover:bg-red-600 px-2.5 py-1 text-[10px] font-bold text-white cursor-pointer shadow-xs"
              >
                <VolumeX size={11} />
                <span>Stop</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                const next = !autoSpeak;
                setAutoSpeak(next);
                if (!next) stopSpeaking();
              }}
              title={autoSpeak ? "Mute auto-voice replies" : "Enable auto-voice replies"}
              aria-label={autoSpeak ? "Mute auto-voice replies" : "Enable auto-voice replies"}
              className={`p-1.5 rounded-full border transition-all cursor-pointer ${
                autoSpeak
                  ? "bg-[#E0B382] border-[#E0B382] text-[#162C22]"
                  : "bg-white/10 border-white/15 text-white/80 hover:bg-white/20"
              }`}
            >
              {autoSpeak ? <Volume2 size={13} /> : <VolumeX size={13} />}
            </button>
            {!embedded && (
              <Link
                href="/help"
                onClick={() => setOpen(false)}
                className="text-[10px] font-semibold px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-[#FAF7F2] transition-colors"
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
                <X size={15} />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Editorial Conversation Feed */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto px-4 py-4 space-y-4 bg-[radial-gradient(circle_at_top_right,rgba(224,179,130,0.09),transparent_55%),linear-gradient(to_bottom,#FAF7F2,#F4EFE6)]"
      >
        {[welcomeMessage, ...messages].map((m) => (
          <div
            key={m.id}
            className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
          >
            <div
              className={`flex items-start gap-2 max-w-[90%] ${
                m.role === "user" ? "flex-row-reverse" : ""
              }`}
            >
              {m.role === "assistant" && (
                <div className="w-6 h-6 rounded-full bg-[#1E3B2E] text-[#E0B382] flex items-center justify-center text-[10px] font-serif font-bold shrink-0 mt-1 shadow-xs">
                  A
                </div>
              )}

              <div
                className={`rounded-2xl px-4 py-3 text-[12.5px] leading-relaxed ${
                  m.role === "user"
                    ? "bg-gradient-to-br from-[#1E3B2E] to-[#162C22] text-[#FAF7F2] rounded-tr-xs shadow-md border border-[#E0B382]/25"
                    : "bg-white/95 backdrop-blur-sm border border-stone-200/90 text-stone-800 rounded-tl-xs shadow-sm"
                }`}
              >
                <p className="whitespace-pre-wrap">{m.content}</p>

                {m.role === "assistant" && (
                  <div className="mt-2.5 pt-2 border-t border-stone-100 flex items-center justify-between gap-2">
                    {m.sources && m.sources.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1 min-w-0">
                        {m.sources.slice(0, 2).map((s, idx) => {
                          const isDb = s.source.includes("Database");
                          return (
                            <span
                              key={`${m.id}-src-${idx}`}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-stone-100 text-stone-600 text-[9.5px] font-medium max-w-[165px] truncate"
                              title={`${s.source}: ${s.title}`}
                            >
                              {isDb ? <Database size={9} className="text-[#1E3B2E] shrink-0" /> : <FileText size={9} className="text-[#8C4B31] shrink-0" />}
                              <span className="truncate">{s.title}</span>
                            </span>
                          );
                        })}
                      </div>
                    ) : (
                      <span className="text-[9.5px] uppercase tracking-wider text-stone-400 font-semibold">
                        Arenguade Concierge
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() => speakText(m.id, m.content)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FAF7F2] hover:bg-[#E0B382]/20 border border-stone-200 text-[10px] font-semibold text-stone-700 hover:text-[#1E3B2E] cursor-pointer shrink-0 transition-colors"
                      aria-label={speakingId === m.id ? "Stop speaking" : "Listen to reply"}
                    >
                      {speakingId === m.id ? <VolumeX size={10} /> : <Volume2 size={10} />}
                      <span>{speakingId === m.id ? "Stop" : "Listen"}</span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            {m.actions && m.actions.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2 pl-8">
                {m.actions.map((act) => (
                  <Link
                    key={act.href + act.label}
                    href={act.href}
                    onClick={() => !embedded && setOpen(false)}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-white hover:bg-[#1E3B2E] border border-[#E0B382]/60 text-[#1E3B2E] hover:text-white text-[11px] font-semibold shadow-2xs transition-all"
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
          <div className="flex items-center gap-2 pl-8">
            <div className="bg-white/95 border border-stone-200 rounded-2xl px-4 py-2.5 text-xs text-stone-500 shadow-xs flex items-center gap-2">
              <span className="inline-flex gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-[#E0B382] animate-bounce" />
                <span className="w-1.5 h-1.5 rounded-full bg-[#1E3B2E] animate-bounce [animation-delay:120ms]" />
                <span className="w-1.5 h-1.5 rounded-full bg-[#8C4B31] animate-bounce [animation-delay:240ms]" />
              </span>
              <span className="text-[11px] italic">Checking records & docs...</span>
            </div>
          </div>
        )}
      </div>

      {/* Quick Inquiries Bar */}
      <div className="px-3.5 py-2.5 border-t border-stone-200/70 bg-white/90 flex gap-1.5 overflow-x-auto shrink-0">
        {QUICK_PROMPTS[lang].map((prompt) => (
          <button
            key={prompt}
            type="button"
            onClick={() => sendMessage(prompt)}
            className="shrink-0 text-[10.5px] font-semibold px-3 py-1.5 rounded-full bg-[#FAF7F2] hover:bg-[#1E3B2E] hover:text-white border border-stone-200/90 text-stone-700 transition-all cursor-pointer"
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* Composer + Voice Mic */}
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
            className={`p-2.5 rounded-full transition-all cursor-pointer shrink-0 border ${
              listening
                ? "bg-red-600 border-red-600 text-white animate-pulse shadow-md"
                : "bg-[#FAF7F2] border-stone-200 hover:border-[#1E3B2E] text-stone-700"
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
          className="flex-1 text-xs px-4 py-2.5 rounded-full bg-[#FAF7F2] border border-stone-200 focus:outline-none focus:ring-2 focus:ring-[#1E3B2E]/25 focus:border-[#1E3B2E] text-stone-900 placeholder:text-stone-400"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          className="p-2.5 px-3.5 rounded-full bg-gradient-to-r from-[#1E3B2E] to-[#284E3D] hover:from-[#8C4B31] hover:to-[#A25A3C] disabled:opacity-45 text-[#FAF7F2] text-xs font-bold flex items-center gap-1 transition-all cursor-pointer shrink-0 shadow-sm"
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
          className="group flex items-center gap-2.5 px-4 py-3 rounded-full bg-gradient-to-r from-[#162C22] via-[#1E3B2E] to-[#274B3A] hover:from-[#8C4B31] hover:to-[#A25A3C] text-[#FAF7F2] shadow-xl shadow-stone-950/25 border border-[#E0B382]/45 text-xs font-bold tracking-wide transition-all cursor-pointer"
          aria-label={t.help_ai_title}
        >
          <Sparkles size={15} className="text-[#E0B382] group-hover:rotate-12 transition-transform" />
          <span className="hidden sm:inline">{t.help_ai_title}</span>
          <MessageCircle size={15} className="sm:hidden" />
        </button>
      )}
    </div>
  );
}
