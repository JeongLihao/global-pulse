import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronDown, ChevronUp, Flame, MapPin } from "lucide-react";
import type { HotspotPoint } from "../types";
import { FRESHNESS_BADGE, freshnessHint, freshnessLabel } from "../utils/freshness";

interface HotspotListPanelProps {
  hotspots: HotspotPoint[];
  onSelectHotspot: (hp: HotspotPoint) => void;
}

const DOT_COLOR: Record<string, string> = {
  trends: "bg-amber-400",
  finance: "bg-emerald-400",
  tech: "bg-cyan-400",
};

export function HotspotListPanel({ hotspots, onSelectHotspot }: HotspotListPanelProps) {
  const [collapsed, setCollapsed] = useState(false);

  const topList = [...hotspots]
    .sort((a, b) => b.heat - a.heat)
    .slice(0, 7);

  return (
    <motion.div
      initial={{ x: -24, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      transition={{ duration: 0.45, delay: 0.15 }}
      className="fixed bottom-16 left-4 z-20 w-72 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-slate-700/70 bg-[#121924]/95 shadow-xl shadow-black/40"
    >
      <button
        onClick={() => setCollapsed((v) => !v)}
        className="flex w-full items-center justify-between px-3.5 py-2.5 text-xs font-medium text-slate-200 hover:bg-slate-800/50 transition-colors cursor-pointer"
      >
        <span className="flex items-center gap-1.5">
          <Flame className="h-3.5 w-3.5 text-amber-400" />
          <span>全球高热焦点 ({hotspots.length})</span>
        </span>
        {collapsed ? <ChevronUp className="h-3.5 w-3.5 text-slate-400" /> : <ChevronDown className="h-3.5 w-3.5 text-slate-400" />}
      </button>

      <AnimatePresence initial={false}>
        {!collapsed && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="max-h-60 overflow-y-auto border-t border-slate-700/50 p-2 space-y-1"
          >
            {topList.map((hp) => (
              <button
                key={hp.id}
                onClick={() => onSelectHotspot(hp)}
                title={freshnessHint(hp.freshness, hp.as_of) ?? undefined}
                className="flex w-full items-start gap-2 rounded-xl px-2.5 py-2 text-left hover:bg-slate-800/75 transition-colors cursor-pointer"
              >
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${DOT_COLOR[hp.category]}`} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1 text-[11px] font-medium text-slate-300 truncate">
                      <MapPin className="h-2.5 w-2.5 text-slate-500 shrink-0" />
                      {hp.region}
                    </span>
                    <span className="flex items-center gap-1.5 shrink-0">
                      {hp.freshness && hp.freshness !== "live" && (
                        <span className={`rounded border px-1 py-px text-[10px] ${FRESHNESS_BADGE[hp.freshness]}`}>
                          {freshnessLabel(hp.freshness, hp.as_of)}
                        </span>
                      )}
                      <span className="text-[10px] font-mono text-slate-500">
                        {Math.round(hp.heat)}
                      </span>
                    </span>
                  </div>
                  <p className="truncate text-xs text-slate-400 mt-0.5">{hp.headline}</p>
                </div>
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
