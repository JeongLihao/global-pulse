import { motion } from "framer-motion";
import {
  Compass,
  Flame,
  Globe2,
  Orbit,
  RefreshCw,
  Sparkles,
  TrendingUp,
  Cpu,
} from "lucide-react";
import type { CategoryFilter, EffectMode } from "../types";

interface TopBarProps {
  filter: CategoryFilter;
  onFilterChange: (f: CategoryFilter) => void;
  cruiseMode: boolean;
  onToggleCruise: () => void;
  effectMode: EffectMode;
  onToggleEffect: () => void;
  isRefreshing: boolean;
  onRefresh: () => void;
  updatedAt: string;
  aiEnabled: boolean;
  notLive: { stale: number; sample: number };
}

const FILTER_OPTIONS: Array<{
  id: CategoryFilter;
  label: string;
  icon: typeof Globe2;
  activeColor: string;
}> = [
  { id: "all", label: "全部", icon: Globe2, activeColor: "bg-sky-500/20 text-sky-300 border-sky-400/40" },
  { id: "trends", label: "热搜", icon: Flame, activeColor: "bg-amber-500/20 text-amber-300 border-amber-400/40" },
  { id: "finance", label: "金融", icon: TrendingUp, activeColor: "bg-emerald-500/20 text-emerald-300 border-emerald-400/40" },
  { id: "tech", label: "科技", icon: Cpu, activeColor: "bg-cyan-500/20 text-cyan-300 border-cyan-400/40" },
];

export function TopBar({
  filter,
  onFilterChange,
  cruiseMode,
  onToggleCruise,
  effectMode,
  onToggleEffect,
  isRefreshing,
  onRefresh,
  updatedAt,
  aiEnabled,
  notLive,
}: TopBarProps) {
  const notLiveTotal = notLive.stale + notLive.sample;
  const notLiveHint = [
    notLive.stale ? `${notLive.stale} 项本次抓取失败，显示上次的真实数据` : "",
    notLive.sample ? `${notLive.sample} 项从未拿到真实数据，显示内置示例` : "",
  ]
    .filter(Boolean)
    .join("；");
  return (
    <motion.header
      initial={{ y: -24, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.45, ease: "easeOut" }}
      className="pointer-events-none fixed top-4 left-4 right-4 z-30 flex flex-wrap items-center justify-between gap-3"
    >
      {/* 左侧品牌标识 */}
      <div className="pointer-events-auto flex items-center gap-3 rounded-2xl border border-slate-700/70 bg-[#121924]/95 px-4 py-2.5 shadow-lg shadow-black/30">
        <div className="relative flex h-8 w-8 items-center justify-center rounded-xl bg-sky-500/15 border border-sky-400/30">
          <Orbit className="h-4 w-4 text-sky-400 animate-spin" style={{ animationDuration: "12s" }} />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold tracking-wide text-slate-100">
              GlobalPulse
            </span>
            <span className="rounded-md bg-slate-800/90 px-1.5 py-0.5 text-[10px] font-medium text-sky-300 border border-slate-700/80">
              3D 全球热点
            </span>
            {aiEnabled && (
              <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300 border border-emerald-500/30">
                AI 摘要已启用
              </span>
            )}
          </div>
          <p className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <span>更新于 {updatedAt || "加载中..."}</span>
            {notLiveTotal > 0 && (
              <span
                title={notLiveHint}
                className={`rounded border px-1 py-px text-[10px] ${
                  notLive.sample
                    ? "bg-rose-500/15 text-rose-300 border-rose-400/30"
                    : "bg-amber-500/15 text-amber-300 border-amber-400/30"
                }`}
              >
                {notLiveTotal} 项非实时
              </span>
            )}
          </p>
        </div>
      </div>

      {/* 中间图层切换胶囊 */}
      <div className="pointer-events-auto flex items-center gap-1 rounded-2xl border border-slate-700/70 bg-[#121924]/95 p-1.5 shadow-lg shadow-black/30">
        {FILTER_OPTIONS.map((opt) => {
          const Icon = opt.icon;
          const active = filter === opt.id;
          return (
            <button
              key={opt.id}
              onClick={() => onFilterChange(opt.id)}
              className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-all duration-200 cursor-pointer border ${
                active
                  ? opt.activeColor
                  : "border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-800/60"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>

      {/* 右侧控制按钮组 */}
      <div className="pointer-events-auto flex items-center gap-2 rounded-2xl border border-slate-700/70 bg-[#121924]/95 px-3 py-2 shadow-lg shadow-black/30">
        <button
          onClick={onToggleCruise}
          title="开启后每 9 秒自动飞跃巡航全球热点"
          className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-all cursor-pointer border ${
            cruiseMode
              ? "bg-violet-500/20 text-violet-300 border-violet-400/40 shadow-sm shadow-violet-500/20"
              : "bg-slate-800/60 text-slate-300 border-slate-700/60 hover:bg-slate-800"
          }`}
        >
          <Compass className={`h-3.5 w-3.5 ${cruiseMode ? "animate-spin" : ""}`} style={{ animationDuration: "6s" }} />
          <span>{cruiseMode ? "巡航中" : "巡航模式"}</span>
        </button>

        <button
          onClick={onToggleEffect}
          title="切换动效强度以兼顾流畅度"
          className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-all cursor-pointer border ${
            effectMode === "ultra"
              ? "bg-sky-500/15 text-sky-300 border-sky-400/30"
              : "bg-slate-800/60 text-slate-300 border-slate-700/60 hover:bg-slate-800"
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>{effectMode === "ultra" ? "炫酷动效" : "标准动效"}</span>
        </button>

        <button
          onClick={onRefresh}
          disabled={isRefreshing}
          title="立即重新抓取最新全球热点"
          className="flex items-center gap-1.5 rounded-xl bg-slate-800/70 px-3 py-1.5 text-xs font-medium text-slate-200 border border-slate-700/60 hover:bg-slate-700/70 disabled:opacity-50 transition-all cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin text-sky-400" : ""}`} />
          <span>{isRefreshing ? "同步中" : "刷新"}</span>
        </button>
      </div>
    </motion.header>
  );
}
