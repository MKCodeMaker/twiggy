"use client";

import { AlertTriangle, Clock, ShoppingBag, Trash2 } from "lucide-react";
import type { CartView } from "@/lib/api";

interface CartPanelProps {
  cart: CartView | null;
  loading?: boolean;
  onClearCart: () => void;
}

export function CartPanel({ cart, loading, onClearCart }: CartPanelProps) {
  return (
    <aside className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3.5">
        <div className="flex items-center gap-2">
          <ShoppingBag className="h-4 w-4 text-orange-500" />
          <h2 className="text-sm font-semibold text-slate-900">Live Cart</h2>
        </div>
        {cart && !cart.is_empty && (
          <button
            type="button"
            onClick={onClearCart}
            className="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-slate-500 hover:bg-red-50 hover:text-red-600"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        {loading && !cart ? (
          <p className="text-xs text-slate-400">Syncing cart...</p>
        ) : !cart || cart.is_empty ? (
          <div className="flex h-44 flex-col items-center justify-center text-center">
            <ShoppingBag className="mb-2 h-8 w-8 text-slate-200" />
            <p className="text-sm font-medium text-slate-500">Your cart is empty</p>
            <p className="mt-1 text-xs text-slate-400">
              Ask Genie to search dishes or add items—guardrails run automatically.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {cart.restaurant && (
              <div className="rounded-xl bg-orange-50/70 p-3">
                <div className="text-sm font-semibold text-slate-900">{cart.restaurant.name}</div>
                <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-600">
                  <span>{cart.restaurant.cuisine}</span>
                  <span>•</span>
                  <span className="flex items-center gap-1 font-medium text-orange-700">
                    <Clock className="h-3 w-3" />
                    {cart.eta_minutes} mins
                  </span>
                </div>
              </div>
            )}

            <ul className="divide-y divide-slate-100">
              {cart.items.map((item) => (
                <li key={item.dish_id} className="flex items-start justify-between gap-2 py-2.5">
                  <div>
                    <div className="flex items-center gap-1.5 text-sm font-medium text-slate-800">
                      <span
                        className={`inline-block h-2.5 w-2.5 rounded-sm border ${
                          item.veg_type === "veg"
                            ? "border-emerald-600 bg-emerald-500"
                            : item.veg_type === "egg"
                              ? "border-amber-600 bg-amber-500"
                              : "border-red-600 bg-red-500"
                        }`}
                      />
                      <span>{item.name}</span>
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500">
                      ₹{item.unit_price} × {item.quantity}
                      {item.jain_friendly ? " • Jain" : ""}
                    </div>
                  </div>
                  <div className="text-sm font-semibold text-slate-900">₹{item.line_total}</div>
                </li>
              ))}
            </ul>

            {cart.budget_check.warnings.length > 0 && (
              <div className="space-y-1.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                {cart.budget_check.warnings.map((w, idx) => (
                  <div key={idx} className="flex items-start gap-1.5">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {cart && !cart.is_empty && (
        <div className="border-t border-slate-100 bg-slate-50/70 p-4 text-sm">
          <div className="flex justify-between text-xs text-slate-500">
            <span>Subtotal</span>
            <span>₹{cart.subtotal}</span>
          </div>
          <div className="mt-1 flex justify-between text-xs text-slate-500">
            <span>Delivery</span>
            <span className="font-medium text-emerald-600">
              {cart.delivery_fee === 0 ? "FREE" : `₹${cart.delivery_fee}`}
            </span>
          </div>
          <div className="mt-2 flex justify-between border-t border-slate-200 pt-2 text-base font-bold text-slate-900">
            <span>Total</span>
            <span>₹{cart.total_amount}</span>
          </div>
          <p className="mt-2 text-[11px] text-slate-500">
            Tell Genie &quot;preview my order&quot; or &quot;yes, place it&quot; to confirm safely.
          </p>
        </div>
      )}
    </aside>
  );
}
