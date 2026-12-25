"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  Copy,
  LogOut,
  Plug,
  SlidersHorizontal,
  UtensilsCrossed,
  X,
} from "lucide-react";
import {
  API_BASE,
  clearCartApi,
  fetchCart,
  fetchProfile,
  subscribeOrderStream,
  updateProfile,
  type CartView,
  type OrderUpdateEvent,
  type UserProfile,
} from "@/lib/api";
import { AuthModal } from "@/components/AuthModal";
import { GenieChat } from "@/components/GenieChat";
import { CartPanel } from "@/components/CartPanel";
import { ProfileDrawer } from "@/components/ProfileDrawer";

const TOKEN_KEY = "twiggy_genie_token";

function playButtonPop(ctxRef: React.MutableRefObject<AudioContext | null>) {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!ctxRef.current) {
      ctxRef.current = new AudioCtx();
    }
    const ctx = ctxRef.current;
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.045);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  } catch {
    // Ignore audio errors when autoplay is blocked
  }
}

export default function HomePage() {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [cart, setCart] = useState<CartView | null>(null);
  const [cartLoading, setCartLoading] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [mcpOpen, setMcpOpen] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [liveOrderEvent, setLiveOrderEvent] = useState<OrderUpdateEvent | null>(null);
  const sseCleanupRef = useRef<(() => void) | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  // Subtle interactive click sound for every button across the app
  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("button")) {
        playButtonPop(audioCtxRef);
      }
    };
    window.addEventListener("pointerdown", handlePointerDown);
    return () => window.removeEventListener("pointerdown", handlePointerDown);
  }, []);

  const loadCart = useCallback(async (authToken: string) => {
    setCartLoading(true);
    try {
      const data = await fetchCart(authToken);
      setCart(data);
    } catch {
      // ignore transient errors
    } finally {
      setCartLoading(false);
    }
  }, []);

  useEffect(() => {
    const saved = typeof window !== "undefined" ? localStorage.getItem(TOKEN_KEY) : null;
    if (!saved) return;
    fetchProfile(saved)
      .then((res) => {
        setToken(saved);
        setUser(res.user);
        loadCart(saved);
      })
      .catch(() => {
        localStorage.removeItem(TOKEN_KEY);
      });
  }, [loadCart]);

  useEffect(() => {
    return () => {
      sseCleanupRef.current?.();
    };
  }, []);

  const handleAuthenticated = (newToken: string, newUser: UserProfile) => {
    localStorage.setItem(TOKEN_KEY, newToken);
    setToken(newToken);
    setUser(newUser);
    loadCart(newToken);
  };

  const handleLogout = () => {
    sseCleanupRef.current?.();
    localStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setUser(null);
    setCart(null);
    setLiveOrderEvent(null);
  };

  const handleSaveProfile = async (updates: Partial<UserProfile>) => {
    if (!token) return;
    const res = await updateProfile(token, updates);
    setUser(res.user);
    loadCart(token);
  };

  const handleClearCart = async () => {
    if (!token) return;
    const updated = await clearCartApi(token);
    setCart(updated);
  };

  const handleOrderPlaced = useCallback(
    (orderId: string) => {
      if (!token) return;
      sseCleanupRef.current?.();
      sseCleanupRef.current = subscribeOrderStream(orderId, token, (evt) => {
        setLiveOrderEvent(evt);
      });
    },
    [token]
  );

  const copyText = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(label);
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  if (!token || !user) {
    return <AuthModal onAuthenticated={handleAuthenticated} />;
  }

  const mcpUrl = `${API_BASE}/mcp`;
  const mcpClientConfig = JSON.stringify(
    {
      mcpServers: {
        twiggy: {
          url: mcpUrl,
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      },
    },
    null,
    2
  );

  return (
    <div className="flex h-screen flex-col bg-[#FDF6EC]">
      <header className="flex items-center justify-between border-b-2 border-[#181210]/10 bg-[#181210] px-5 py-3 text-[#FDF6EC]">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#D91E18] text-white shadow-xs">
            <UtensilsCrossed className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-base font-black tracking-wide text-[#FDF6EC]">TWIGGY</span>
              <span className="rounded-full bg-[#D91E18] px-2 py-0.5 text-[10px] font-bold text-white">
                with Genie
              </span>
            </div>
            <div className="text-[11px] text-[#FDF6EC]/70">
              {user.city} • Budget ₹{user.budget} • Order via Genie or any MCP assistant
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMcpOpen(true)}
            className="flex items-center gap-1.5 rounded-xl bg-[#D91E18] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-[#B31611]"
          >
            <Plug className="h-3.5 w-3.5" />
            Connect MCP
          </button>
          <button
            type="button"
            onClick={() => setProfileOpen(true)}
            className="flex items-center gap-1.5 rounded-xl border border-[#FDF6EC]/20 bg-[#FDF6EC]/10 px-3 py-1.5 text-xs font-semibold text-[#FDF6EC] transition hover:bg-[#FDF6EC]/20"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-[#FBBF24]" />
            Profile ({user.diet})
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="flex items-center gap-1 rounded-xl border border-[#FDF6EC]/20 px-3 py-1.5 text-xs font-semibold text-[#FDF6EC]/80 transition hover:border-[#D91E18] hover:bg-[#D91E18]/20 hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" />
            Logout
          </button>
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 gap-4 overflow-hidden p-4 lg:grid-cols-12">
        <div className="h-full min-h-0 lg:col-span-8">
          <GenieChat
            token={token}
            user={user}
            liveOrderEvent={liveOrderEvent}
            onCartChanged={() => loadCart(token)}
            onOrderPlaced={handleOrderPlaced}
          />
        </div>
        <div className="h-full min-h-0 lg:col-span-4">
          <CartPanel cart={cart} loading={cartLoading} onClearCart={handleClearCart} />
        </div>
      </main>

      <ProfileDrawer
        open={profileOpen}
        user={user}
        onClose={() => setProfileOpen(false)}
        onSave={handleSaveProfile}
      />

      {mcpOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#181210]/60 p-4 backdrop-blur-[2px]">
          <div className="animate-card-reveal w-full max-w-2xl rounded-3xl border-2 border-[#181210] bg-white p-7 shadow-[8px_8px_0px_#181210]">
            <div className="mb-5 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#D91E18] text-white">
                  <Plug className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-lg font-extrabold text-[#181210]">Connect Twiggy over MCP</h2>
                  <p className="text-xs text-[#181210]/70">
                    Connect Claude, ChatGPT, Cursor, or MCP Inspector to your live cart, orders, and
                    allergen guardrails.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMcpOpen(false)}
                className="rounded-xl p-2 text-[#181210]/60 hover:bg-[#FDF6EC] hover:text-[#181210]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 text-sm">
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="font-bold text-[#181210]">
                    1. Remote MCP Endpoint (Streamable HTTP)
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText("url", mcpUrl)}
                    className="flex items-center gap-1.5 rounded-lg bg-[#D91E18]/10 px-2.5 py-1 text-xs font-bold text-[#D91E18] hover:bg-[#D91E18] hover:text-white"
                  >
                    {copiedField === "url" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedField === "url" ? "Copied" : "Copy URL"}
                  </button>
                </div>
                <div className="rounded-xl border border-[#181210]/15 bg-[#FDF6EC] px-4 py-3 font-mono text-xs text-[#181210]">
                  {mcpUrl}
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="font-bold text-[#181210]">2. Your Personal Bearer Token</span>
                  <button
                    type="button"
                    onClick={() => copyText("token", `Bearer ${token}`)}
                    className="flex items-center gap-1.5 rounded-lg bg-[#D91E18]/10 px-2.5 py-1 text-xs font-bold text-[#D91E18] hover:bg-[#D91E18] hover:text-white"
                  >
                    {copiedField === "token" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedField === "token" ? "Copied" : "Copy Bearer Header"}
                  </button>
                </div>
                <div className="break-all rounded-xl border border-[#181210]/15 bg-[#FDF6EC] px-4 py-3 font-mono text-xs text-[#181210]/80">
                  Bearer {token}
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="font-bold text-[#181210]">
                    3. Cursor / Claude Desktop / Client Config
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText("config", mcpClientConfig)}
                    className="flex items-center gap-1.5 rounded-lg bg-[#D91E18]/10 px-2.5 py-1 text-xs font-bold text-[#D91E18] hover:bg-[#D91E18] hover:text-white"
                  >
                    {copiedField === "config" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedField === "config" ? "Copied" : "Copy JSON"}
                  </button>
                </div>
                <pre className="max-h-60 overflow-y-auto whitespace-pre-wrap break-all rounded-xl bg-[#181210] p-4 font-mono text-xs leading-relaxed text-[#FDF6EC]">
                  {mcpClientConfig}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
