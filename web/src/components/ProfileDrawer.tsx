"use client";

import { useEffect, useState } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import type { UserProfile } from "@/lib/api";

const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
const DIETS: Array<UserProfile["diet"]> = ["veg", "jain", "eggetarian", "nonveg"];
const ALLERGENS = ["peanut", "dairy", "egg", "gluten", "shellfish", "soy", "tree_nut"];

interface ProfileDrawerProps {
  open: boolean;
  user: UserProfile;
  onClose: () => void;
  onSave: (updates: Partial<UserProfile>) => Promise<void>;
}

export function ProfileDrawer({ open, user, onClose, onSave }: ProfileDrawerProps) {
  const [city, setCity] = useState(user.city);
  const [address, setAddress] = useState(user.address);
  const [diet, setDiet] = useState<UserProfile["diet"]>(user.diet);
  const [allergens, setAllergens] = useState<string[]>(user.allergens);
  const [budget, setBudget] = useState(String(user.budget));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setCity(user.city);
      setAddress(user.address);
      setDiet(user.diet);
      setAllergens(user.allergens);
      setBudget(String(user.budget));
    }
  }, [open, user]);

  if (!open) return null;

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave({
        city,
        address,
        diet,
        allergens,
        budget: Math.max(50, Number(budget) || 500),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/30 backdrop-blur-xs">
      <div className="flex h-full w-full max-w-md flex-col bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <SlidersHorizontal className="h-4 w-4 text-orange-500" />
            Dietary & Delivery Profile
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1 hover:bg-slate-100">
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-4 overflow-y-auto p-5 text-sm">
          <div>
            <label className="mb-1 block font-medium text-slate-700">City</label>
            <select
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2"
            >
              {CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block font-medium text-slate-700">Delivery Address</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2"
              required
            />
          </div>

          <div>
            <label className="mb-1 block font-medium text-slate-700">Diet (Hard Guardrail)</label>
            <div className="grid grid-cols-2 gap-2">
              {DIETS.map((d) => (
                <button
                  type="button"
                  key={d}
                  onClick={() => setDiet(d)}
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold capitalize ${
                    diet === d
                      ? "border-orange-500 bg-orange-50 text-orange-700"
                      : "border-slate-200 text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1 block font-medium text-slate-700">
              Allergens (Hard Blocked in Code)
            </label>
            <div className="flex flex-wrap gap-2">
              {ALLERGENS.map((a) => {
                const selected = allergens.includes(a);
                return (
                  <button
                    type="button"
                    key={a}
                    onClick={() => toggleAllergen(a)}
                    className={`rounded-full border px-3 py-1 text-xs font-medium ${
                      selected
                        ? "border-red-500 bg-red-50 text-red-700"
                        : "border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {a.replace("_", " ")}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="mb-1 block font-medium text-slate-700">Default Budget (₹)</label>
            <input
              type="number"
              min={50}
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-xl bg-orange-500 py-2.5 font-semibold text-white hover:bg-orange-600 disabled:opacity-60"
          >
            {saving ? "Saving..." : "Save Profile"}
          </button>
        </form>
      </div>
    </div>
  );
}
