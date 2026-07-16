"use client";

import { Command } from "lucide-react";
import type { ReactNode } from "react";

export const OPEN_COMMAND_CENTER_EVENT = "rhelo-open-command-center";

export function QuickFindTrigger() {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(OPEN_COMMAND_CENTER_EVENT))}
      aria-label="Open Quick Find"
      className="flex min-h-10 shrink-0 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm font-bold text-slate-700 shadow-xs transition-colors hover:bg-slate-50 active:bg-slate-100"
    >
      <Command size={17} className="text-blue-600" />
      <span className="hidden sm:inline">Quick Find</span>
    </button>
  );
}

export default function HeaderActions({ children }: { children?: ReactNode }) {
  return (
    <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2">
      {children}
      <QuickFindTrigger />
    </div>
  );
}
