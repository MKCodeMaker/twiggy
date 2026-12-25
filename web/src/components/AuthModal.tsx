"use client";

import { useState } from "react";
import { Sparkles, UtensilsCrossed } from "lucide-react";
import { createQuickDemoToken, login, signup, type UserProfile } from "@/lib/api";

const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
const DIETS = ["veg", "jain", "eggetarian", "nonveg"] as const;
const ALLERGENS = ["peanut", "dairy", "egg", "gluten", "shellfish", "soy", "tree_nut"];

interface AuthModalProps {
  onAuthenticated: (token: string, user: UserProfile) => void;
}

export function AuthModal({ onAuthenticated }: AuthModalProps) {
  const [mode, setMode] = useState<"demo" | "login" | "signup">("demo");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [city, setCity] = useState("Bengaluru");
  const [diet, setDiet] = useState<(typeof DIETS)[number]>("veg");
  const [allergens, setAllergens] = useState<string[]>(["peanut"]);
  const [budget, setBudget] = useState("500");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === "demo") {
        const res = await createQuickDemoToken({
          city,
          diet,
          allergens,
          budget: Number(budget) || 500,
        });
        onAuthenticated(res.token, {
          ...res.user,
          name: "Demo Foodie",
        });
      } else if (mode === "login") {
        const res = await login({ email, password });
        onAuthenticated(res.token, res.user);
      } else {
        const res = await signup({
          email,
          password,
          name,
          city,
          diet,
          allergens,
          budget: Number(budget) || 500,
        });
        onAuthenticated(res.token, res.user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#FDF6EC] p-4">
      <div className="mb-6 w-full max-w-md text-center">
        <div className="relative inline-block">
          <span
            style={{ "--sticker-rot": "-8deg", animationDelay: "380ms" } as React.CSSProperties}
            className="animate-sticker-pop absolute -left-10 -top-4 hidden rounded-full bg-[#181210] px-2.5 py-1 text-[10px] font-extrabold tracking-wide text-[#FDF6EC] shadow-md sm:inline-block"
          >
            6 CITIES
          </span>
          <h1 className="animate-hero-slide text-4xl font-black tracking-tight text-[#D91E18] sm:text-5xl">
            THE TWIGGY
          </h1>
          <span
            style={{ "--sticker-rot": "7deg", animationDelay: "560ms" } as React.CSSProperties}
            className="animate-sticker-pop absolute -right-12 -top-3 hidden rounded-full bg-[#FBBF24] px-2.5 py-1 text-[10px] font-extrabold tracking-wide text-[#181210] shadow-md sm:inline-block"
          >
            FROM ₹92
          </span>
        </div>
        <p
          style={{ animationDelay: "200ms" }}
          className="animate-hero-slide mt-2 text-xs font-medium leading-relaxed text-[#181210]/75"
        >
          Crave it, say it, eat it. Safe, fast food delivery across 6 Indian cities with Genie, or
          straight from Claude &amp; ChatGPT.
        </p>
      </div>

      <div
        style={{ animationDelay: "320ms" }}
        className="animate-card-reveal relative z-10 w-full max-w-md overflow-hidden rounded-3xl border-2 border-[#181210] bg-white p-6 shadow-[6px_6px_0px_#181210]"
      >
        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#D91E18] text-white shadow-xs">
            <UtensilsCrossed className="h-6 w-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-lg font-extrabold text-[#181210]">Twiggy</span>
              <span className="rounded-full bg-[#D91E18]/10 px-2 py-0.5 text-[11px] font-bold text-[#D91E18]">
                with Genie AI
              </span>
            </div>
            <p className="text-[11px] text-[#181210]/65">
              120+ kitchens • Allergen &amp; diet safe by code
            </p>
          </div>
        </div>

        <div className="mb-5 grid grid-cols-3 rounded-xl bg-[#FDF6EC] p-1 text-xs font-bold">
          {(["demo", "login", "signup"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => {
                setMode(tab);
                setError(null);
              }}
              className={`rounded-lg py-2 capitalize transition ${
                mode === tab
                  ? "bg-[#D91E18] text-white shadow-xs"
                  : "text-[#181210]/70 hover:text-[#181210]"
              }`}
            >
              {tab === "demo" ? "Instant Demo" : tab === "login" ? "Log In" : "Sign Up"}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 text-sm">
          {mode === "signup" && (
            <input
              type="text"
              placeholder="Your name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl border border-[#181210]/20 bg-[#FDF6EC]/40 px-3 py-2 outline-none focus:border-[#D91E18]"
              required
            />
          )}

          {mode !== "demo" && (
            <>
              <input
                type="email"
                placeholder="Email address"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-[#181210]/20 bg-[#FDF6EC]/40 px-3 py-2 outline-none focus:border-[#D91E18]"
                required
              />
              <input
                type="password"
                placeholder="Password (min 6 chars)"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-[#181210]/20 bg-[#FDF6EC]/40 px-3 py-2 outline-none focus:border-[#D91E18]"
                required
              />
            </>
          )}

          {mode !== "login" && (
            <>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#181210]/70">City</label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full rounded-xl border border-[#181210]/20 bg-[#FDF6EC]/40 px-2.5 py-2 text-xs outline-none focus:border-[#D91E18]"
                  >
                    {CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#181210]/70">Diet</label>
                  <select
                    value={diet}
                    onChange={(e) => setDiet(e.target.value as (typeof DIETS)[number])}
                    className="w-full rounded-xl border border-[#181210]/20 bg-[#FDF6EC]/40 px-2.5 py-2 text-xs capitalize outline-none focus:border-[#D91E18]"
                  >
                    {DIETS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#181210]/70">
                  Allergens (hard-blocked in code)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {ALLERGENS.map((a) => (
                    <button
                      type="button"
                      key={a}
                      onClick={() => toggleAllergen(a)}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                        allergens.includes(a)
                          ? "border-[#D91E18] bg-[#D91E18] text-white"
                          : "border-[#181210]/20 bg-[#FDF6EC]/60 text-[#181210]/75 hover:border-[#D91E18]"
                      }`}
                    >
                      {a.replace("_", " ")}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#181210]/70">
                  Default Budget (₹)
                </label>
                <input
                  type="number"
                  min={50}
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  className="w-full rounded-xl border border-[#181210]/20 bg-[#FDF6EC]/40 px-3 py-2 text-xs outline-none focus:border-[#D91E18]"
                />
              </div>
            </>
          )}

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#D91E18] py-2.5 font-bold text-white shadow-xs transition hover:bg-[#B31611] disabled:opacity-60"
          >
            {mode === "demo" && <Sparkles className="h-4 w-4" />}
            {loading
              ? "Starting..."
              : mode === "demo"
                ? "Start Ordering with Genie"
                : mode === "login"
                  ? "Log In"
                  : "Create Account"}
          </button>
        </form>
      </div>

      {/* Signature wavy bottom strip */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 h-8 overflow-hidden">
        <svg viewBox="0 0 1200 40" preserveAspectRatio="none" className="h-full w-full">
          <path
            d="M0,20 Q30,0 60,20 T120,20 T180,20 T240,20 T300,20 T360,20 T420,20 T480,20 T540,20 T600,20 T660,20 T720,20 T780,20 T840,20 T900,20 T960,20 T1020,20 T1080,20 T1140,20 T1200,20 L1200,40 L0,40 Z"
            fill="#D91E18"
          />
        </svg>
      </div>
    </div>
  );
}
