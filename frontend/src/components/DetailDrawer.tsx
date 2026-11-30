import { AnimatePresence, motion } from "framer-motion";
import { Building2, ExternalLink, MapPin, Navigation, Orbit, X } from "lucide-react";
import type { Freshness, SatelliteRelatedRegion, SelectionState } from "../types";
import { FRESHNESS_BADGE, freshnessHint } from "../utils/freshness";

function FreshnessNotice({ freshness, asOf }: { freshness?: Freshness; asOf?: string }) {
  const hint = freshnessHint(freshness, asOf);
  if (!hint || !freshness || freshness === "live") return null;
  return (
    <p className={`mt-1 rounded-lg border px-2 py-1 text-[11px] leading-snug ${FRESHNESS_BADGE[freshness]}`}>
      {hint}
    </p>
  );
}

interface DetailDrawerProps {
  selection: SelectionState;
  inCityMode: boolean;
  onClose: () => void;
  onFlyTo: (lat: number, lng: number) => void;
  onEnterRelatedCity: (rel: SatelliteRelatedRegion, parentTitle: string) => void;
  onEnterSelectedHotspotCity: () => void;
}

const CATEGORY_BADGE: Record<string, { label: string; cls: string }> = {
  trends: { label: "区域热搜", cls: "bg-amber-500/20 text-amber-300 border-amber-400/30" },
  finance: { label: "金融市场", cls: "bg-emerald-500/20 text-emerald-300 border-emerald-400/30" },
  tech: { label: "科技脉搏", cls: "bg-cyan-500/20 text-cyan-300 border-cyan-400/30" },
};

export function DetailDrawer({
  selection,
  inCityMode,
  onClose,
  onFlyTo,
  onEnterRelatedCity,
  onEnterSelectedHotspotCity,
}: DetailDrawerProps) {
  return (
    <AnimatePresence>
      {selection && (
        <motion.aside
          key={selection.kind === "hotspot" ? selection.data.id : selection.data.id}
          initial={{ x: 360, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: 360, opacity: 0 }}
          transition={{ type: "spring", stiffness: 280, damping: 28 }}
          className="fixed top-20 right-4 bottom-16 z-30 flex w-[340px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-slate-700/75 bg-[#121924]/96 shadow-2xl shadow-black/50"
        >
          {selection.kind === "hotspot" ? (
            <>
              <div className="flex items-start justify-between border-b border-slate-700/60 p-4">
                <div className="space-y-1.5 min-w-0 pr-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-lg border px-2 py-0.5 text-[11px] font-medium ${
                        CATEGORY_BADGE[selection.data.category]?.cls
                      }`}
                    >
                      {CATEGORY_BADGE[selection.data.category]?.label}
                    </span>
                    <span className="text-xs text-slate-400">
                      热度 {Math.round(selection.data.heat)}
                    </span>
                  </div>
                  <h2 className="flex items-center gap-1.5 text-base font-semibold text-slate-100 truncate">
                    <MapPin className="h-4 w-4 text-sky-400 shrink-0" />
                    <span className="truncate">{selection.data.region}</span>
                  </h2>
                  <p className="text-xs text-slate-400">{selection.data.summary}</p>
                  <FreshnessNotice freshness={selection.data.freshness} asOf={selection.data.as_of} />
                </div>
                <button
                  onClick={onClose}
                  title="收起面板"
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-200 transition-colors cursor-pointer shrink-0"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {!inCityMode && (
                <div className="px-4 pt-3">
                  <button
                    onClick={onEnterSelectedHotspotCity}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-sky-400/45 bg-sky-500/20 py-2 text-xs font-medium text-sky-200 hover:bg-sky-500/30 transition-all cursor-pointer"
                  >
                    <Building2 className="h-3.5 w-3.5 text-sky-300" />
                    <span>俯冲进入 3D 城市沙盘</span>
                  </button>
                </div>
              )}

              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {selection.data.items.map((item, idx) => (
                  <motion.div
                    key={idx}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: idx * 0.04 }}
                    className="group rounded-xl border border-slate-700/50 bg-slate-800/45 p-3 hover:border-sky-500/40 hover:bg-slate-800/75 transition-all"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-mono text-slate-500">#{idx + 1}</span>
                      <span className="text-[11px] text-slate-400">{item.source}</span>
                    </div>
                    <h3 className="mt-1 text-sm font-medium leading-snug text-slate-100">
                      {item.title}
                    </h3>
                    {item.summary && (
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                        {item.summary}
                      </p>
                    )}
                    {item.url && (
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-sky-400 hover:text-sky-300"
                      >
                        <span>查看来源</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </motion.div>
                ))}
              </div>
            </>
          ) : (
            <>
              <div className="flex items-start justify-between border-b border-slate-700/60 p-4">
                <div className="space-y-1.5 min-w-0 pr-2">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/40 bg-cyan-500/20 px-2 py-0.5 text-[11px] font-medium text-cyan-300">
                      <Orbit className="h-3 w-3" />
                      轨道卫星 · {selection.data.tag}
                    </span>
                    <span className="text-xs text-slate-400">
                      热度 {Math.round(selection.data.heat)}
                    </span>
                  </div>
                  <h2 className="text-base font-semibold leading-snug text-slate-100">
                    {selection.data.title}
                  </h2>
                  <p className="text-xs text-slate-400">{selection.data.summary}</p>
                  <FreshnessNotice freshness={selection.data.freshness} asOf={selection.data.as_of} />
                </div>
                <button
                  onClick={onClose}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-200 transition-colors cursor-pointer shrink-0"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                <div>
                  <h3 className="mb-2 text-xs font-medium uppercase tracking-wider text-slate-400">
                    联动高亮地区（可飞跃或进入 3D 城市）
                  </h3>
                  <div className="space-y-2">
                    {selection.data.related_regions.map((rel, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-700/60 bg-slate-800/50 p-2.5"
                      >
                        <button
                          onClick={() => onFlyTo(rel.lat, rel.lng)}
                          className="min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-1 text-xs font-medium text-slate-100">
                            <Navigation className="h-3 w-3 text-cyan-400 shrink-0" />
                            <span className="truncate">{rel.region}</span>
                          </div>
                          <div className="text-[11px] text-cyan-300/80 mt-0.5">
                            {rel.role || "关联区域"}
                          </div>
                        </button>
                        <button
                          onClick={() => onEnterRelatedCity(rel, selection.data.title)}
                          className="shrink-0 flex items-center gap-1 rounded-lg border border-sky-400/40 bg-sky-500/20 px-2.5 py-1.5 text-[11px] font-medium text-sky-200 hover:bg-sky-500/35 transition-colors cursor-pointer"
                        >
                          <Building2 className="h-3 w-3" />
                          <span>进入城市</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {selection.data.url && (
                  <a
                    href={selection.data.url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-cyan-500/40 bg-cyan-500/15 py-2.5 text-xs font-medium text-cyan-300 hover:bg-cyan-500/25 transition-colors"
                  >
                    <span>阅读原始科技报道 ({selection.data.source})</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            </>
          )}
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
