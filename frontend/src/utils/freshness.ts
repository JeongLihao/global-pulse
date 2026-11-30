import type { DashboardResponse, Freshness } from "../types";

/** "2026-11-30 10:16:47" → "11-30 10:16" */
export function shortTime(asOf?: string): string {
  if (!asOf) return "";
  const m = asOf.match(/^\d{4}-(\d{2}-\d{2})[ T](\d{2}:\d{2})/);
  return m ? `${m[1]} ${m[2]}` : asOf;
}

/** 非实时数据的简短标签；实时数据返回 null */
export function freshnessLabel(freshness?: Freshness, asOf?: string): string | null {
  if (!freshness || freshness === "live") return null;
  if (freshness === "sample") return "示例";
  const t = shortTime(asOf);
  return t ? `缓存 ${t}` : "缓存";
}

/** 详细说明，用于提示文字 */
export function freshnessHint(freshness?: Freshness, asOf?: string): string | null {
  if (!freshness || freshness === "live") return null;
  if (freshness === "sample") return "数据源暂时拿不到，这是内置示例数据，不是真实行情或热点";
  const t = shortTime(asOf);
  return `本次抓取失败，显示的是上次拿到的真实数据${t ? `（${t}）` : ""}`;
}

export const FRESHNESS_BADGE: Record<Exclude<Freshness, "live">, string> = {
  stale: "bg-amber-500/15 text-amber-300 border-amber-400/30",
  sample: "bg-rose-500/15 text-rose-300 border-rose-400/30",
};

/** 统计非实时条目数：热点 + 行情（金融热点和行情一一对应，只算行情避免重复） */
export function countNotLive(data: DashboardResponse | null): { stale: number; sample: number } {
  const result = { stale: 0, sample: 0 };
  if (!data) return result;
  const items = [...data.hotspots.filter((h) => h.category !== "finance"), ...data.tickers];
  for (const it of items) {
    if (it.freshness === "stale") result.stale++;
    else if (it.freshness === "sample") result.sample++;
  }
  return result;
}
