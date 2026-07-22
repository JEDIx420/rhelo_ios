"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  BookOpen,
  Search,
  Map,
  Clock,
  Users,
  BookMarked,
  Settings,
  Notebook,
  Menu,
  Columns3,
} from "lucide-react";

const NAV_ITEMS = [
  { id: "read", label: "Read", icon: BookOpen },
  { id: "compare", label: "Compare", icon: Columns3 },
  { id: "search", label: "Search", icon: Search },
  { id: "map", label: "Maps", icon: Map },
  { id: "timeline", label: "Timeline", icon: Clock },
  { id: "people", label: "People", icon: Users },
  { id: "dictionary", label: "Dictionary", icon: BookMarked },
  { id: "sessions", label: "Sessions", icon: Notebook },
];

export default function Sidebar({
  activeView,
  onViewChange,
}: {
  activeView: string;
  onViewChange: (view: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);

  return (
    <>
    <motion.aside
      animate={{ width: expanded ? 240 : 72 }}
      transition={{ duration: 0.2, ease: "easeInOut" }}
      className="relative hidden h-full flex-col items-center border-r border-slate-200 bg-white shrink-0 z-20 md:flex"
    >
      {/* Brand Header */}
      <div
        className={`w-full shrink-0 border-b border-slate-200 pb-3 pt-[calc(env(safe-area-inset-top,0px)+14px)] ${
          expanded
            ? "flex items-center justify-start px-4"
            : "flex items-start justify-center"
        }`}
      >
        <div className="h-11 w-11 shrink-0 overflow-hidden rounded-xl shadow-xs">
          <img
            src="/rhelo-logo.png"
            alt="rhelo"
            className="h-full w-full object-cover object-center"
          />
        </div>
        <AnimatePresence>
          {expanded && (
            <motion.span
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -8 }}
              className="ml-3 font-bold text-sm tracking-wider lowercase bg-clip-text text-transparent font-sans"
              style={{
                backgroundImage: "linear-gradient(to right, #0f172a, #2563eb)",
              }}
            >
              rhelo
            </motion.span>
          )}
        </AnimatePresence>
      </div>

      {/* Main Navigation links - spaced out starting from top */}
      <nav className="flex w-full flex-1 flex-col justify-evenly gap-2 px-3.5 py-4">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onViewChange(item.id)}
              className={`flex items-center rounded-xl transition-all duration-200 cursor-pointer relative group w-full py-3.5 ${
                expanded ? "justify-start px-4 gap-3.5" : "justify-center px-0"
              } ${
                isActive
                  ? "bg-blue-50 text-blue-600 font-semibold"
                  : "text-slate-500 hover:bg-slate-50 hover:text-slate-800"
              }`}
              title={expanded ? "" : item.label}
            >
              <Icon
                size={20}
                className="shrink-0 transition-transform duration-200 group-hover:scale-105"
              />
              
              <AnimatePresence>
                {expanded && (
                  <motion.span
                    initial={{ opacity: 0, x: -5 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -5 }}
                    className="text-base font-semibold whitespace-nowrap overflow-hidden font-sans"
                  >
                    {item.label}
                  </motion.span>
                )}
              </AnimatePresence>

              {isActive && (
                <motion.div
                  layoutId="active-indicator"
                  className="absolute left-0 w-1.5 h-6 rounded-r bg-blue-600"
                  style={{
                    boxShadow: "0 0 10px rgba(37, 99, 235, 0.6)",
                  }}
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Bottom Section - Settings aligned at the bottom */}
      <div className="w-full space-y-2 border-t border-slate-200 px-3 pb-5 pt-3 shrink-0">
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          aria-label={expanded ? "Collapse navigation" : "Expand navigation"}
          aria-expanded={expanded}
          className={`flex min-h-11 w-full items-center rounded-xl text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-800 ${expanded ? "justify-start gap-3.5 px-4" : "justify-center"}`}
          title={expanded ? "Collapse navigation" : "Expand navigation"}
        >
          <Menu size={20} className="shrink-0" />
          {expanded && <span className="text-sm font-semibold">Collapse</span>}
        </button>
        <button
          onClick={() => onViewChange("settings")}
          className={`flex items-center rounded-xl transition-all duration-200 cursor-pointer relative group w-full py-3.5 ${
            expanded ? "justify-start px-4 gap-3.5" : "justify-center px-0"
          } ${
            activeView === "settings"
              ? "bg-blue-50 text-blue-600 font-semibold"
              : "text-slate-500 hover:bg-slate-50 hover:text-slate-800"
          }`}
          title={expanded ? "" : "Settings"}
        >
          <Settings
            size={20}
            className="shrink-0 transition-transform duration-200 group-hover:scale-105"
          />
          
          <AnimatePresence>
            {expanded && (
              <motion.span
                initial={{ opacity: 0, x: -5 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -5 }}
                className="text-base font-semibold whitespace-nowrap overflow-hidden font-sans"
              >
                Settings
              </motion.span>
            )}
          </AnimatePresence>

          {activeView === "settings" && (
            <motion.div
              layoutId="active-indicator"
              className="absolute left-0 w-1.5 h-6 rounded-r bg-blue-600"
              style={{
                boxShadow: "0 0 10px rgba(37, 99, 235, 0.6)",
              }}
            />
          )}
        </button>
      </div>
    </motion.aside>
    <nav className="fixed inset-x-0 bottom-0 z-[1800] flex h-[calc(4.75rem+env(safe-area-inset-bottom))] items-start gap-1 overflow-x-auto border-t border-slate-200 bg-white/95 px-2 pt-2 shadow-[0_-8px_30px_rgba(15,23,42,0.06)] backdrop-blur-xl md:hidden">
      {[...NAV_ITEMS, { id: "settings", label: "Settings", icon: Settings }].map((item) => {
        const Icon = item.icon;
        const isActive = activeView === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onViewChange(item.id)}
            className={`flex min-w-[4.25rem] flex-1 flex-col items-center gap-1 rounded-xl px-2 py-2 text-[10px] font-bold ${isActive ? "bg-blue-50 text-blue-700" : "text-slate-500"}`}
          >
            <Icon size={20} />
            <span>{item.label}</span>
          </button>
        );
      })}
    </nav>
    </>
  );
}
