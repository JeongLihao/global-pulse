import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CityScene } from "./components/CityScene";
import { CloudTransition } from "./components/CloudTransition";
import { DetailDrawer } from "./components/DetailDrawer";
import { GlobeScene } from "./components/GlobeScene";
import { HotspotListPanel } from "./components/HotspotListPanel";
import { MarketTickerBar } from "./components/MarketTickerBar";
import { TopBar } from "./components/TopBar";
import { countNotLive } from "./utils/freshness";

// 后端每 15 分钟自动刷新一次，前端每 2 分钟取一次最新结果（只读缓存，不会触发抓取）
const DASHBOARD_POLL_MS = 2 * 60 * 1000;
import type {
  CategoryFilter,
  DashboardResponse,
  EffectMode,
  HotspotPoint,
  MarketTicker,
  SatelliteRelatedRegion,
  SelectionState,
} from "./types";

export function App() {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [filter, setFilter] = useState<CategoryFilter>("all");
  const [effectMode, setEffectMode] = useState<EffectMode>("ultra");
  const [cruiseMode, setCruiseMode] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [selection, setSelection] = useState<SelectionState>(null);
  const [activeCity, setActiveCity] = useState<HotspotPoint | null>(null);
  const [isExitingCity, setIsExitingCity] = useState(false);
  const [flyTarget, setFlyTarget] = useState<{
    lat: number;
    lng: number;
    ts: number;
    dive?: boolean;
    emerge?: boolean;
  } | null>(null);

  const [cloudState, setCloudState] = useState<{
    active: boolean;
    direction: "enter-city" | "exit-city";
    targetName: string;
    durationMs: number;
  }>({ active: false, direction: "enter-city", targetName: "", durationMs: 1150 });

  const timersRef = useRef<number[]>([]);
  const clearTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  };

  const loadDashboard = useCallback(async () => {
    try {
      const res = await fetch("/api/dashboard");
      if (!res.ok) throw new Error("API 响应异常");
      const json: DashboardResponse = await res.json();
      // 内容没变就不替换，避免地球场景无谓重建
      setData((prev) => (prev && prev.updated_at === json.updated_at ? prev : json));
    } catch (err) {
      console.error("获取全球热点失败:", err);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
    const poll = window.setInterval(loadDashboard, DASHBOARD_POLL_MS);
    return () => {
      window.clearInterval(poll);
      clearTimers();
    };
  }, [loadDashboard]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      const res = await fetch("/api/refresh", { method: "POST" });
      if (res.ok) {
        const json: DashboardResponse = await res.json();
        setData((prev) => (prev && prev.updated_at === json.updated_at ? prev : json));
      }
    } finally {
      setIsRefreshing(false);
    }
  };

  const filteredHotspots = useMemo(() => {
    if (!data) return [];
    if (filter === "all") return data.hotspots;
    return data.hotspots.filter((h) => h.category === filter);
  }, [data, filter]);

  const visibleSatellites = useMemo(() => {
    if (!data) return [];
    if (filter === "all" || filter === "tech") return data.satellites;
    return [];
  }, [data, filter]);

  /** 触发无缝 GTA 穿云俯冲：地球俯冲加速 -> 体积云海峰值无缝切场景 -> 城市高空三段旋降 */
  const triggerDiveIntoCity = useCallback(
    (hp: HotspotPoint) => {
      clearTimers();
      setCruiseMode(false);
      setIsExitingCity(false);
      setSelection({ kind: "hotspot", data: hp });

      if (!activeCity) {
        setFlyTarget({ lat: hp.lat, lng: hp.lng, ts: Date.now(), dive: true });
        const cloudDur = 1150;
        const t1 = window.setTimeout(() => {
          setCloudState({
            active: true,
            direction: "enter-city",
            targetName: hp.region,
            durationMs: cloudDur,
          });
        }, 240);
        // 恰好在体积云钟形曲线 50%（100% 浓云遮蔽时刻）切换底层 3D 场景，零跳帧硬切感
        const t2 = window.setTimeout(() => {
          setActiveCity(hp);
        }, 240 + Math.round(cloudDur * 0.48));
        const t3 = window.setTimeout(() => {
          setCloudState((s) => ({ ...s, active: false }));
        }, 240 + cloudDur);
        timersRef.current.push(t1, t2, t3);
      } else {
        setIsExitingCity(true);
        const cloudDur = 980;
        const t1 = window.setTimeout(() => {
          setCloudState({
            active: true,
            direction: "enter-city",
            targetName: hp.region,
            durationMs: cloudDur,
          });
        }, 80);
        const t2 = window.setTimeout(() => {
          setIsExitingCity(false);
          setActiveCity(hp);
        }, 80 + Math.round(cloudDur * 0.48));
        const t3 = window.setTimeout(() => {
          setCloudState((s) => ({ ...s, active: false }));
        }, 80 + cloudDur);
        timersRef.current.push(t1, t2, t3);
      }
    },
    [activeCity]
  );

  /** 从 3D 城市冲入高空云层，并在出云瞬间从地球大气层平滑拉升回太空轨道 */
  const handleExitToSpace = useCallback(() => {
    clearTimers();
    const prevCity = activeCity;
    setIsExitingCity(true);

    const cloudDur = 1050;
    const t1 = window.setTimeout(() => {
      setCloudState({
        active: true,
        direction: "exit-city",
        targetName: "",
        durationMs: cloudDur,
      });
    }, 120);

    const t2 = window.setTimeout(() => {
      setActiveCity(null);
      setIsExitingCity(false);
      setSelection(null);
      if (prevCity) {
        setFlyTarget({
          lat: prevCity.lat,
          lng: prevCity.lng,
          ts: Date.now(),
          emerge: true,
        });
      }
    }, 120 + Math.round(cloudDur * 0.48));

    const t3 = window.setTimeout(() => {
      setCloudState((s) => ({ ...s, active: false }));
    }, 120 + cloudDur);

    timersRef.current.push(t1, t2, t3);
  }, [activeCity]);

  const handleSelectOnGlobe = (sel: SelectionState) => {
    setSelection(sel);
    if (sel?.kind === "satellite") {
      setFlyTarget({
        lat: sel.data.primary_lat,
        lng: sel.data.primary_lng,
        ts: Date.now(),
      });
    } else if (sel?.kind === "hotspot") {
      setFlyTarget({
        lat: sel.data.lat,
        lng: sel.data.lng,
        ts: Date.now(),
      });
    }
  };

  const handleEnterRelatedCity = (rel: SatelliteRelatedRegion, parentTitle: string) => {
    const existing = data?.hotspots.find(
      (h) => Math.hypot(h.lat - rel.lat, h.lng - rel.lng) < 4.5
    );
    if (existing) {
      triggerDiveIntoCity(existing);
      return;
    }
    const syntheticCity: HotspotPoint = {
      id: `city-${rel.lat}-${rel.lng}`,
      category: "tech",
      region: rel.region,
      country_code: "",
      lat: rel.lat,
      lng: rel.lng,
      heat: 88,
      headline: parentTitle,
      summary: rel.role || "全球科技联动核心枢纽",
      items: [
        {
          title: parentTitle,
          summary: `${rel.region} · ${rel.role || "全球科技生态节点"}`,
          url: selection?.kind === "satellite" ? selection.data.url : "",
          source: "轨道卫星联动",
          heat: 88,
          published_at: "",
        },
      ],
    };
    triggerDiveIntoCity(syntheticCity);
  };

  const handleTickerClick = (ticker: MarketTicker) => {
    const matched = data?.hotspots.find((h) => h.id === ticker.region_id);
    if (matched) {
      triggerDiveIntoCity(matched);
    }
  };

  useEffect(() => {
    if (!cruiseMode || !data) return;
    if (activeCity) {
      setActiveCity(null);
      setIsExitingCity(false);
    }
    const targets: SelectionState[] = [
      ...filteredHotspots.slice(0, 6).map((h) => ({ kind: "hotspot" as const, data: h })),
      ...visibleSatellites.slice(0, 4).map((s) => ({ kind: "satellite" as const, data: s })),
    ];
    if (!targets.length) return;

    let idx = 0;
    const timer = window.setInterval(() => {
      const next = targets[idx % targets.length];
      handleSelectOnGlobe(next);
      idx++;
    }, 8500);

    return () => window.clearInterval(timer);
  }, [cruiseMode, data, filteredHotspots, visibleSatellites, activeCity]);

  const notLive = useMemo(() => countNotLive(data), [data]);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#0d1117]">
      <TopBar
        filter={filter}
        onFilterChange={(f) => {
          setFilter(f);
          if (activeCity) handleExitToSpace();
          else setSelection(null);
        }}
        cruiseMode={cruiseMode}
        onToggleCruise={() => setCruiseMode((v) => !v)}
        effectMode={effectMode}
        onToggleEffect={() => setEffectMode((m) => (m === "ultra" ? "standard" : "ultra"))}
        isRefreshing={isRefreshing}
        onRefresh={handleRefresh}
        updatedAt={data?.updated_at ?? ""}
        aiEnabled={data?.ai_enabled ?? false}
        notLive={notLive}
      />

      {activeCity ? (
        <CityScene
          hotspot={activeCity}
          effectMode={effectMode}
          exiting={isExitingCity}
          onExitToSpace={handleExitToSpace}
        />
      ) : (
        <GlobeScene
          hotspots={filteredHotspots}
          satellites={visibleSatellites}
          arcs={data?.arcs ?? []}
          selection={selection}
          effectMode={effectMode}
          flyTarget={flyTarget}
          onSelect={(sel) => {
            setCruiseMode(false);
            handleSelectOnGlobe(sel);
          }}
          onEnterCity={triggerDiveIntoCity}
          onUserInteract={() => setCruiseMode(false)}
        />
      )}

      <CloudTransition
        active={cloudState.active}
        direction={cloudState.direction}
        targetName={cloudState.targetName}
        durationMs={cloudState.durationMs}
      />

      <HotspotListPanel
        hotspots={filteredHotspots}
        onSelectHotspot={triggerDiveIntoCity}
      />

      <DetailDrawer
        selection={selection}
        inCityMode={Boolean(activeCity)}
        onClose={() => setSelection(null)}
        onFlyTo={(lat, lng) => {
          if (activeCity) handleExitToSpace();
          setFlyTarget({ lat, lng, ts: Date.now() });
        }}
        onEnterRelatedCity={handleEnterRelatedCity}
        onEnterSelectedHotspotCity={() => {
          if (selection?.kind === "hotspot") {
            triggerDiveIntoCity(selection.data);
          }
        }}
      />

      <MarketTickerBar
        tickers={data?.tickers ?? []}
        onTickerClick={handleTickerClick}
      />
    </div>
  );
}

export default App;
