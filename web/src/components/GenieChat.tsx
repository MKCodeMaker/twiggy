"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { useChat } from "@ai-sdk/react";
import { Mic, MicOff, Receipt, Send, Square, Volume2, VolumeX } from "lucide-react";
import { API_BASE, type OrderUpdateEvent, type UserProfile } from "@/lib/api";
import { ToolCallCard } from "./ToolCallCard";
import { OrderTrackerBanner } from "./OrderTrackerBanner";

interface BrowserSpeechRecognitionResult {
  isFinal: boolean;
  0: { transcript: string };
}

interface BrowserSpeechRecognitionEvent {
  results: ArrayLike<BrowserSpeechRecognitionResult>;
}

interface BrowserSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface ReceiptItem {
  name: string;
  quantity: number;
  unit_price?: number;
  price?: number;
  line_total?: number;
}

interface ReceiptData {
  kind: "preview" | "placed";
  order_id?: string;
  restaurant_name: string;
  items: ReceiptItem[];
  subtotal: number;
  delivery_fee: number;
  total_amount: number;
  eta_minutes: number;
  delivery_address: string;
}

const QUICK_PROMPTS = [
  "Order something spicy under ₹300 that arrives in 30 minutes",
  "Yaar kuch tasty veg mangwa do 350 ke andar",
  "I'm hungry, suggest something good",
  "Show me my cart",
];

function CuteGenieRobot({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
      <line x1="24" y1="5" x2="24" y2="11" stroke="#181210" strokeWidth="3" strokeLinecap="round" />
      <circle cx="24" cy="4.5" r="3" fill="#FBBF24" stroke="#181210" strokeWidth="1.5" />
      <rect x="8" y="11" width="32" height="27" rx="11" fill="#D91E18" stroke="#181210" strokeWidth="2.5" />
      <rect x="13" y="17" width="22" height="14" rx="6.5" fill="#181210" />
      <circle cx="19" cy="24" r="2.7" fill="#FDF6EC" />
      <circle cx="29" cy="24" r="2.7" fill="#FDF6EC" />
      <circle cx="19.8" cy="23.2" r="1" fill="#FBBF24" />
      <circle cx="29.8" cy="23.2" r="1" fill="#FBBF24" />
      <path d="M19.5 33.5C21.5 35.6 26.5 35.6 28.5 33.5" stroke="#FDF6EC" strokeWidth="2.4" strokeLinecap="round" />
      <rect x="4" y="21" width="4" height="8" rx="2" fill="#181210" />
      <rect x="40" y="21" width="4" height="8" rx="2" fill="#181210" />
    </svg>
  );
}

function extractReceipt(invocations: Array<{ toolName: string; state: string; result?: unknown }>): ReceiptData | null {
  for (let i = invocations.length - 1; i >= 0; i--) {
    const inv = invocations[i];
    if (inv.state !== "result") continue;
    if (inv.toolName !== "place_order" && inv.toolName !== "preview_order") continue;
    const r = inv.result as Record<string, unknown> | undefined;
    if (!r || r.ok !== true || !Array.isArray(r.items)) continue;
    const rest = r.restaurant as { name?: string } | undefined;
    return {
      kind: inv.toolName === "place_order" ? "placed" : "preview",
      order_id: typeof r.order_id === "string" ? r.order_id : undefined,
      restaurant_name: rest?.name || "Twiggy Kitchen",
      items: r.items as ReceiptItem[],
      subtotal: Number(r.subtotal ?? r.total_amount ?? 0),
      delivery_fee: Number(r.delivery_fee ?? 0),
      total_amount: Number(r.total_amount ?? 0),
      eta_minutes: Number(r.eta_minutes ?? 0),
      delivery_address: String(r.delivery_address ?? ""),
    };
  }
  return null;
}

function OrderReceiptCard({ receipt }: { receipt: ReceiptData }) {
  const isPlaced = receipt.kind === "placed";
  return (
    <div className="mb-2 w-full max-w-xl overflow-hidden rounded-2xl border-2 border-[#181210] bg-white shadow-[4px_4px_0px_#181210]">
      <div className="flex items-center justify-between bg-[#181210] px-4 py-2.5 text-[#FDF6EC]">
        <div className="flex items-center gap-2">
          <Receipt className="h-4 w-4 text-[#FBBF24]" />
          <span className="text-xs font-extrabold tracking-wide">
            {isPlaced ? "TWIGGY ORDER RECEIPT" : "TWIGGY ORDER SUMMARY"}
          </span>
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold tracking-wide ${
            isPlaced ? "bg-emerald-500 text-white" : "bg-[#FBBF24] text-[#181210]"
          }`}
        >
          {isPlaced ? "CONFIRMED" : "AWAITING YOUR YES"}
        </span>
      </div>

      <div className="p-4 text-xs text-[#181210]">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <div className="text-sm font-black text-[#D91E18]">{receipt.restaurant_name}</div>
            {receipt.order_id && (
              <div className="mt-0.5 font-mono text-[11px] font-semibold text-[#181210]/65">
                Order No: {receipt.order_id}
              </div>
            )}
          </div>
          <div className="rounded-lg bg-[#FDF6EC] px-2.5 py-1 text-[11px] font-bold text-[#181210]">
            ETA: ~{receipt.eta_minutes} mins
          </div>
        </div>

        <div className="my-3 border-t border-dashed border-[#181210]/25" />

        <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-[#181210]/55">
          Order Details
        </div>
        <ol className="space-y-2">
          {receipt.items.map((item, idx) => {
            const unit = item.unit_price ?? item.price ?? 0;
            const lineTotal = item.line_total ?? unit * item.quantity;
            return (
              <li key={`${item.name}-${idx}`} className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#FDF6EC] text-[11px] font-extrabold text-[#D91E18]">
                    {idx + 1}
                  </span>
                  <div>
                    <div className="font-bold text-[#181210]">{item.name}</div>
                    <div className="text-[11px] text-[#181210]/60">
                      Qty: {item.quantity} {unit > 0 ? `(₹${unit} each)` : ""}
                    </div>
                  </div>
                </div>
                <div className="shrink-0 font-bold text-[#181210]">₹{lineTotal}</div>
              </li>
            );
          })}
        </ol>

        <div className="my-3 border-t border-dashed border-[#181210]/25" />

        <div className="space-y-1">
          <div className="flex justify-between text-[#181210]/70">
            <span>Subtotal</span>
            <span>₹{receipt.subtotal}</span>
          </div>
          <div className="flex justify-between text-[#181210]/70">
            <span>Delivery Fee</span>
            <span className="font-semibold text-emerald-700">
              {receipt.delivery_fee === 0 ? "FREE" : `₹${receipt.delivery_fee}`}
            </span>
          </div>
          <div className="flex justify-between pt-1 text-sm font-black text-[#181210]">
            <span>Payable Amount</span>
            <span className="text-[#D91E18]">₹{receipt.total_amount}</span>
          </div>
        </div>

        {receipt.delivery_address && (
          <>
            <div className="my-3 border-t border-dashed border-[#181210]/25" />
            <div className="text-[11px] text-[#181210]/70">
              <span className="font-bold text-[#181210]">Delivering to: </span>
              {receipt.delivery_address}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function pickNaturalVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  if (!voices.length) return null;
  const preferredMatchers = [
    (v: SpeechSynthesisVoice) => /neerja.*natural|prabhat.*natural/i.test(v.name),
    (v: SpeechSynthesisVoice) => /aria.*natural|jenny.*natural|sonia.*natural/i.test(v.name),
    (v: SpeechSynthesisVoice) => /natural|neural/i.test(v.name) && /^en/i.test(v.lang),
    (v: SpeechSynthesisVoice) => /google/i.test(v.name) && /en-IN|en-GB|en-US/i.test(v.lang),
    (v: SpeechSynthesisVoice) => /en-IN/i.test(v.lang),
    (v: SpeechSynthesisVoice) => /^en/i.test(v.lang),
  ];
  for (const match of preferredMatchers) {
    const found = voices.find(match);
    if (found) return found;
  }
  return voices[0];
}

function stripMarkdownForSpeech(text: string): string {
  return text
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^[-*•]\s+/gm, "")
    .replace(/[🎉⚠️🍽️✨🛵🔥🤖—]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function renderInlineFormatting(line: string) {
  const cleanedLine = line.replace(/\s+—\s+/g, " · ");
  const parts = cleanedLine.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={idx} className="font-semibold text-[#181210]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={idx}
          className="rounded bg-[#181210]/10 px-1 py-0.5 font-mono text-xs text-[#181210]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

function FormattedMessage({ content }: { content: string }) {
  const lines = content.split("\n");
  return (
    <div className="space-y-1">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim();
        if (!line) return <div key={idx} className="h-1" />;
        if (line.startsWith("- ") || line.startsWith("* ")) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#D91E18]" />
              <span>{renderInlineFormatting(line.slice(2))}</span>
            </div>
          );
        }
        return <p key={idx}>{renderInlineFormatting(line)}</p>;
      })}
    </div>
  );
}

interface GenieChatProps {
  token: string;
  user: UserProfile;
  liveOrderEvent: OrderUpdateEvent | null;
  onCartChanged: () => void;
  onOrderPlaced: (orderId: string) => void;
}

export function GenieChat({
  token,
  user,
  liveOrderEvent,
  onCartChanged,
  onOrderPlaced,
}: GenieChatProps) {
  const [voiceOut, setVoiceOut] = useState(false);
  const [listening, setListening] = useState(false);
  const trackedOrdersRef = useRef<Set<string>>(new Set());
  const syncedToolCallsRef = useRef<Set<string>>(new Set());
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestTranscriptRef = useRef("");
  const voiceSentRef = useRef(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.getVoices();
    }
    return () => {
      if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
      recognitionRef.current?.stop();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const {
    messages,
    input,
    setInput,
    handleInputChange,
    handleSubmit,
    isLoading,
    stop,
    append,
    error,
  } = useChat({
    api: `${API_BASE}/api/chat`,
    headers: {
      Authorization: `Bearer ${token}`,
    },
    onFinish: (message) => {
      onCartChanged();
      if (voiceOut && typeof window !== "undefined" && "speechSynthesis" in window) {
        const cleanText = stripMarkdownForSpeech(message.content);
        if (!cleanText) return;
        const utterance = new SpeechSynthesisUtterance(cleanText);
        const voices = window.speechSynthesis.getVoices();
        const bestVoice = pickNaturalVoice(voices);
        if (bestVoice) {
          utterance.voice = bestVoice;
          utterance.lang = bestVoice.lang;
        } else {
          utterance.lang = "en-IN";
        }
        utterance.rate = 1.02;
        utterance.pitch = 1.0;
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(utterance);
      }
    },
  });

  useEffect(() => {
    for (const m of messages) {
      const invocations = m.toolInvocations || [];
      for (const inv of invocations) {
        if (inv.state !== "result" || syncedToolCallsRef.current.has(inv.toolCallId)) {
          continue;
        }
        syncedToolCallsRef.current.add(inv.toolCallId);

        if (
          inv.toolName === "place_order" &&
          inv.result &&
          typeof inv.result === "object" &&
          "order_id" in inv.result
        ) {
          const orderId = String((inv.result as { order_id: string }).order_id);
          if (orderId && !trackedOrdersRef.current.has(orderId)) {
            trackedOrdersRef.current.add(orderId);
            onOrderPlaced(orderId);
          }
          onCartChanged();
        } else if (inv.toolName === "add_to_cart" || inv.toolName === "preview_order") {
          onCartChanged();
        }
      }
    }
  }, [messages, onCartChanged, onOrderPlaced]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, liveOrderEvent, isLoading]);

  const handleStopAgent = () => {
    stop();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  };

  const toggleVoiceOutput = () => {
    setVoiceOut((prev) => {
      const next = !prev;
      if (!next && typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      return next;
    });
  };

  const stopVoiceInput = () => {
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    recognitionRef.current?.stop();
    recognitionRef.current = null;
    setListening(false);
  };

  const submitSpokenText = (rawText: string) => {
    if (voiceSentRef.current) return;
    const cleaned = rawText.replace(/\s*\b(send|sent|bhejo)[.!?]*$/i, "").trim();
    if (!cleaned) {
      stopVoiceInput();
      return;
    }
    voiceSentRef.current = true;
    latestTranscriptRef.current = "";
    stopVoiceInput();
    setInput("");
    append({ role: "user", content: cleaned });
  };

  const toggleVoiceInput = () => {
    if (typeof window === "undefined") return;
    if (listening) {
      stopVoiceInput();
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    const SpeechRecognitionApi = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRecognitionApi) {
      alert("Voice input requires Chrome or Edge Web Speech API.");
      return;
    }

    const recognition = new SpeechRecognitionApi();
    recognition.lang = "en-IN";
    recognition.continuous = true;
    recognition.interimResults = true;
    recognitionRef.current = recognition;
    latestTranscriptRef.current = "";
    voiceSentRef.current = false;
    setListening(true);

    const resetSilenceTimer = () => {
      if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = setTimeout(() => {
        if (latestTranscriptRef.current.trim()) {
          submitSpokenText(latestTranscriptRef.current);
        } else {
          stopVoiceInput();
        }
      }, 2500);
    };

    silenceTimerRef.current = setTimeout(() => {
      stopVoiceInput();
    }, 6000);

    recognition.onresult = (event) => {
      let combined = "";
      for (let i = 0; i < event.results.length; i++) {
        combined += event.results[i][0].transcript;
      }
      const trimmed = combined.trim();
      if (!trimmed) return;

      latestTranscriptRef.current = trimmed;

      if (/\b(send|sent|bhejo)[.!?]*$/i.test(trimmed)) {
        submitSpokenText(trimmed);
        return;
      }

      setInput(trimmed);
      resetSilenceTimer();
    };

    recognition.onerror = () => stopVoiceInput();
    recognition.onend = () => {
      if (silenceTimerRef.current) {
        clearTimeout(silenceTimerRef.current);
        silenceTimerRef.current = null;
      }
      recognitionRef.current = null;
      setListening(false);
    };

    recognition.start();
  };

  const lastMessage = messages[messages.length - 1];
  const showTypingIndicator =
    isLoading && (!lastMessage || lastMessage.role === "user" || !lastMessage.content);

  return (
    <section className="flex h-full flex-col overflow-hidden rounded-3xl border-2 border-[#181210]/15 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-[#181210]/10 bg-[#FDF6EC]/70 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <CuteGenieRobot className="h-8 w-8 shrink-0" />
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-extrabold text-[#181210]">Genie</span>
              <span className="h-2 w-2 rounded-full bg-emerald-500" title="Online" />
              <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-[#181210]/75 shadow-2xs">
                {user.city} • {user.diet}
                {user.allergens.length > 0 ? ` • No ${user.allergens.join(", ")}` : ""}
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={toggleVoiceOutput}
          title={voiceOut ? "Mute voice immediately" : "Enable voice read-aloud"}
          className={`flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-bold transition ${
            voiceOut
              ? "bg-[#D91E18] text-white"
              : "border border-[#181210]/15 bg-white text-[#181210]/70 hover:bg-[#FDF6EC]"
          }`}
        >
          {voiceOut ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
          {voiceOut ? "Voice On" : "Muted"}
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto bg-white p-4">
        {messages.length === 0 && (
          <div className="relative mx-auto my-3 max-w-xl overflow-hidden rounded-3xl border-2 border-[#181210] bg-[#FDF6EC] text-center shadow-[5px_5px_0px_#181210]">
            <div className="px-6 pb-8 pt-7">
              <div className="relative mx-auto mb-3 inline-flex items-center justify-center">
                <span
                  style={{ "--sticker-rot": "-8deg", animationDelay: "320ms" } as React.CSSProperties}
                  className="animate-sticker-pop absolute -left-24 top-1 hidden rounded-full bg-[#181210] px-2.5 py-1 text-[10px] font-extrabold text-[#FDF6EC] sm:inline-block"
                >
                  ZERO ALLERGY RISK
                </span>
                <CuteGenieRobot className="animate-hero-slide h-14 w-14" />
                <span
                  style={{ "--sticker-rot": "7deg", animationDelay: "480ms" } as React.CSSProperties}
                  className="animate-sticker-pop absolute -right-24 top-1 hidden rounded-full bg-[#FBBF24] px-2.5 py-1 text-[10px] font-extrabold text-[#181210] sm:inline-block"
                >
                  120+ KITCHENS
                </span>
              </div>

              <h2
                style={{ animationDelay: "120ms" }}
                className="animate-hero-slide text-2xl font-black tracking-tight text-[#D91E18] sm:text-3xl"
              >
                CRAVE IT. SAY IT. EAT IT.
              </h2>

              <p
                style={{ animationDelay: "220ms" }}
                className="animate-hero-slide mx-auto mt-2 max-w-md text-xs leading-relaxed text-[#181210]/75"
              >
                Tell Genie what you&apos;re craving in <strong>{user.city}</strong>. I check live
                menus, enforce your <strong>{user.diet}</strong> diet
                {user.allergens.length > 0 ? ` & block ${user.allergens.join(", ")}` : ""} in
                server code, and always preview before ordering.
              </p>

              <p className="mt-2 text-[11px] font-bold text-[#D91E18]">
                Tip: Tap the mic, speak your order, and pause 2.5s (or say &ldquo;send&rdquo;) for
                hands-free ordering.
              </p>

              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {QUICK_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => append({ role: "user", content: prompt })}
                    className="rounded-full border border-[#181210]/20 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#181210] transition hover:border-[#D91E18] hover:bg-[#D91E18] hover:text-white"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>

            <svg viewBox="0 0 600 26" preserveAspectRatio="none" className="block h-5 w-full">
              <path
                d="M0,13 Q15,0 30,13 T60,13 T90,13 T120,13 T150,13 T180,13 T210,13 T240,13 T270,13 T300,13 T330,13 T360,13 T390,13 T420,13 T450,13 T480,13 T510,13 T540,13 T570,13 T600,13 L600,26 L0,26 Z"
                fill="#D91E18"
              />
            </svg>
          </div>
        )}

        {messages.map((m) => {
          const receipt =
            m.role === "assistant" && m.toolInvocations
              ? extractReceipt(
                  m.toolInvocations as unknown as Array<{
                    toolName: string;
                    state: string;
                    result?: unknown;
                  }>
                )
              : null;

          return (
            <div
              key={m.id}
              className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
            >
              {m.role === "assistant" && m.toolInvocations && m.toolInvocations.length > 0 && (
                <div className="mb-1 w-full max-w-xl">
                  {m.toolInvocations.map((inv) => (
                    <ToolCallCard
                      key={inv.toolCallId}
                      invocation={
                        inv as unknown as {
                          toolCallId: string;
                          toolName: string;
                          args: Record<string, unknown>;
                          state: "partial-call" | "call" | "result";
                          result?: Record<string, unknown>;
                        }
                      }
                    />
                  ))}
                </div>
              )}

              {receipt && <OrderReceiptCard receipt={receipt} />}

              {m.content && (
                <div
                  className={`max-w-xl rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                    m.role === "user"
                      ? "whitespace-pre-wrap bg-[#D91E18] font-medium text-white shadow-xs"
                      : "border border-[#181210]/10 bg-[#FDF6EC]/80 text-[#181210]"
                  }`}
                >
                  {m.role === "user" ? m.content : <FormattedMessage content={m.content} />}
                </div>
              )}
            </div>
          );
        })}

        {showTypingIndicator && (
          <div className="flex items-center gap-2">
            <CuteGenieRobot className="h-7 w-7 shrink-0" />
            <div className="flex items-center gap-1.5 rounded-2xl rounded-bl-sm border border-[#181210]/10 bg-[#FDF6EC] px-4 py-3 shadow-2xs">
              <span
                className="typing-dot h-2 w-2 rounded-full bg-[#D91E18]"
                style={{ animationDelay: "0ms" }}
              />
              <span
                className="typing-dot h-2 w-2 rounded-full bg-[#D91E18]"
                style={{ animationDelay: "180ms" }}
              />
              <span
                className="typing-dot h-2 w-2 rounded-full bg-[#D91E18]"
                style={{ animationDelay: "360ms" }}
              />
            </div>
          </div>
        )}

        {liveOrderEvent && (
          <div className="max-w-xl">
            <OrderTrackerBanner event={liveOrderEvent} />
          </div>
        )}

        {error && (
          <div className="max-w-xl rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
            Genie could not respond: {error.message}
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      <form onSubmit={handleSubmit} className="border-t border-[#181210]/10 bg-[#FDF6EC]/60 p-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleVoiceInput}
            title={listening ? "Stop listening (keeps text for editing)" : "Voice ordering"}
            disabled={isLoading}
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition disabled:opacity-50 ${
              listening
                ? "border-[#D91E18] bg-[#D91E18] text-white animate-pulse"
                : "border-[#181210]/20 bg-white text-[#181210] hover:border-[#D91E18] hover:text-[#D91E18]"
            }`}
          >
            {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>

          <input
            value={input}
            onChange={handleInputChange}
            placeholder={
              listening
                ? "Listening... pause 2.5s or say 'send' to auto-submit"
                : isLoading
                  ? "Genie is working... click Stop to cancel"
                  : "Ask Genie in English or Hinglish... (e.g., 'spicy veg under ₹300 in 30 mins')"
            }
            className="flex-1 rounded-xl border border-[#181210]/20 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#D91E18]"
            disabled={isLoading}
          />

          {isLoading ? (
            <button
              type="button"
              onClick={handleStopAgent}
              title="Stop Genie immediately"
              className="flex h-10 items-center gap-1.5 rounded-xl bg-[#181210] px-4 text-sm font-bold text-[#FDF6EC] transition hover:bg-[#D91E18]"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              Stop
            </button>
          ) : (
            <button
              type="submit"
              disabled={!input.trim()}
              className="flex h-10 items-center gap-1.5 rounded-xl bg-[#D91E18] px-4 text-sm font-bold text-white transition hover:bg-[#B31611] disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              Send
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
