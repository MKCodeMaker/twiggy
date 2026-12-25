"use client";

import { useState } from "react";
import { CheckCircle2, ChevronDown, ChevronRight, ShieldAlert, Wrench } from "lucide-react";

interface ToolInvocationPart {
  toolCallId: string;
  toolName: string;
  args: Record<string, unknown>;
  state: "partial-call" | "call" | "result";
  result?: Record<string, unknown>;
}

export function ToolCallCard({ invocation }: { invocation: ToolInvocationPart }) {
  const [expanded, setExpanded] = useState(false);

  const isDone = invocation.state === "result";
  const isBlocked = isDone && invocation.result && invocation.result.ok === false;
  const errorCode =
    isBlocked && typeof invocation.result?.error_code === "string"
      ? invocation.result.error_code
      : null;

  return (
    <div
      className={`my-1.5 rounded-lg border text-xs transition-colors ${
        isBlocked
          ? "border-red-200 bg-red-50/80 text-red-900"
          : isDone
            ? "border-emerald-200 bg-emerald-50/60 text-slate-800"
            : "border-amber-200 bg-amber-50/70 text-amber-900"
      }`}
    >
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left font-medium"
      >
        <div className="flex items-center gap-2">
          {isBlocked ? (
            <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-red-600" />
          ) : isDone ? (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
          ) : (
            <Wrench className="h-3.5 w-3.5 shrink-0 animate-pulse text-amber-600" />
          )}
          <span className="font-mono font-semibold">{invocation.toolName}</span>
          {errorCode && (
            <span className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
              {errorCode}
            </span>
          )}
          {!isDone && <span className="text-[11px] text-amber-700">Running...</span>}
        </div>
        {expanded ? (
          <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-60" />
        )}
      </button>

      {expanded && (
        <div className="space-y-2 border-t border-black/5 px-3 py-2 font-mono text-[11px]">
          <div>
            <div className="mb-0.5 font-sans text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              Input
            </div>
            <pre className="overflow-x-auto rounded bg-white/80 p-2 text-slate-700">
              {JSON.stringify(invocation.args, null, 2)}
            </pre>
          </div>
          {isDone && invocation.result && (
            <div>
              <div className="mb-0.5 font-sans text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                Result
              </div>
              <pre className="max-h-48 overflow-auto rounded bg-white/80 p-2 text-slate-700">
                {JSON.stringify(invocation.result, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
