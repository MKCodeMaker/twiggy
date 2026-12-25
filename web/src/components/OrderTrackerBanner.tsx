"use client";

import { CheckCircle2, ChefHat, PackageCheck, Truck, XCircle } from "lucide-react";
import type { OrderUpdateEvent } from "@/lib/api";

const STEPS = [
  { key: "PLACED", label: "Placed", icon: PackageCheck },
  { key: "ACCEPTED", label: "Accepted", icon: CheckCircle2 },
  { key: "PREPARING", label: "Preparing", icon: ChefHat },
  { key: "OUT_FOR_DELIVERY", label: "On the way", icon: Truck },
  { key: "DELIVERED", label: "Delivered", icon: CheckCircle2 },
] as const;

export function OrderTrackerBanner({ event }: { event: OrderUpdateEvent }) {
  if (event.status === "CANCELLED") {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-900">
        <div className="flex items-center gap-2 font-semibold">
          <XCircle className="h-4 w-4 text-red-600" />
          <span>Order {event.orderId} — Cancelled</span>
        </div>
        <p className="mt-1 text-red-700">{event.message}</p>
      </div>
    );
  }

  const currentIdx = STEPS.findIndex((s) => s.key === event.status);

  return (
    <div className="rounded-xl border border-orange-200 bg-gradient-to-r from-orange-50 to-amber-50 p-3.5 text-xs shadow-sm">
      <div className="flex items-center justify-between">
        <span className="font-semibold text-slate-900">
          Live Order <span className="font-mono text-orange-700">{event.orderId}</span>
        </span>
        <span className="rounded-full bg-orange-600 px-2 py-0.5 text-[10px] font-bold text-white">
          {event.status.replace(/_/g, " ")}
        </span>
      </div>
      <p className="mt-1 text-slate-600">{event.message}</p>

      <div className="mt-3 grid grid-cols-5 gap-1">
        {STEPS.map((step, idx) => {
          const Icon = step.icon;
          const active = idx <= currentIdx;
          return (
            <div key={step.key} className="flex flex-col items-center gap-1 text-center">
              <div
                className={`flex h-6 w-6 items-center justify-center rounded-full ${
                  active ? "bg-orange-500 text-white" : "bg-white text-slate-300"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
              </div>
              <span
                className={`text-[10px] leading-tight ${
                  active ? "font-semibold text-orange-900" : "text-slate-400"
                }`}
              >
                {step.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
