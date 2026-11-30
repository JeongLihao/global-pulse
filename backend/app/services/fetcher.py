from __future__ import annotations

import asyncio
import logging
import math
from datetime import datetime, timezone
from typing import Any
import feedparser
import httpx

from ..config import settings
from ..models import (
    ArcLink,
    DashboardResponse,
    HotspotItem,
    HotspotPoint,
    MarketTicker,
    SatelliteNode,
    SatelliteRelatedRegion,
)
from .geo_data import FINANCE_CENTERS, TECH_REGION_KEYWORDS, TREND_REGIONS
from .translator import translate_and_summarize

logger = logging.getLogger(__name__)

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
    )
}


def _now_iso() -> str:
    return datetime.now(timezone.utc).astimezone().strftime("%Y-%m-%d %H:%M:%S")


async def _fetch_google_trend_region(
    client: httpx.AsyncClient, region_cfg: dict[str, Any]
) -> HotspotPoint | None:
    code = region_cfg["code"]
    url = f"https://trends.google.com/trending/rss?geo={code}"
    try:
        resp = await client.get(url, timeout=8.0)
        resp.raise_for_status()
        feed = feedparser.parse(resp.text)
        entries = feed.entries[:6]
        if not entries:
            return None
        items: list[HotspotItem] = []
        for idx, entry in enumerate(entries):
            traffic = getattr(entry, "ht_approx_traffic", "") or ""
            items.append(
                HotspotItem(
                    title=entry.get("title", "未知热词"),
                    summary=f"搜索热度 {traffic}".strip() if traffic else "Google Trends 实时热搜",
                    url=entry.get("link", f"https://trends.google.com/trending?geo={code}"),
                    source=f"Google Trends ({code})",
                    heat=max(55.0, 96.0 - idx * 7.0),
                    published_at=entry.get("published", ""),
                )
            )
        return HotspotPoint(
            id=f"trend-{code.lower()}",
            category="trends",
            region=region_cfg["region"],
            country_code=code,
            lat=region_cfg["lat"],
            lng=region_cfg["lng"],
            heat=items[0].heat,
            headline=items[0].title,
            summary=f"{region_cfg['region']} 实时热搜 Top {len(items)}",
            items=items,
            as_of=_now_iso(),
        )
    except Exception as exc:
        logger.debug("Google Trends %s 拉取失败: %s", code, exc)
        return None


async def _fetch_cn_trends(client: httpx.AsyncClient) -> HotspotPoint:
    """尝试获取国内热搜（百度热搜接口），失败时回退内置热点"""
    url = "https://top.baidu.com/api/board?platform=wise&tab=realtime"
    try:
        resp = await client.get(url, timeout=6.0)
        resp.raise_for_status()
        data = resp.json()
        cards = data.get("data", {}).get("cards", [])
        raw_list = cards[0].get("content", []) if cards else []
        # 接口现在多套了一层：cards[0].content[0].content 才是真正的热搜列表
        if raw_list and isinstance(raw_list[0], dict) and isinstance(raw_list[0].get("content"), list):
            raw_list = raw_list[0]["content"]
        # 跳过置顶条目，只保留真实热搜
        raw_list = [e for e in raw_list if isinstance(e, dict) and not e.get("isTop")]
        items: list[HotspotItem] = []
        for entry in raw_list:
            if len(items) >= 6:
                break
            idx = len(items)
            word = entry.get("word") or entry.get("query") or ""
            if not word:
                continue
            items.append(
                HotspotItem(
                    title=word,
                    summary=entry.get("desc", "")[:80] or "实时热榜焦点",
                    url=entry.get("url", "https://top.baidu.com/board?tab=realtime"),
                    source="百度热搜",
                    heat=max(60.0, 98.0 - idx * 6.0),
                )
            )
        if items:
            return HotspotPoint(
                id="trend-cn",
                category="trends",
                region="中国 · 北京",
                country_code="CN",
                lat=39.9042,
                lng=116.4074,
                heat=items[0].heat,
                headline=items[0].title,
                summary=f"中国实时热榜 Top {len(items)}",
                items=items,
                as_of=_now_iso(),
            )
    except Exception as exc:
        logger.debug("国内热搜拉取失败，使用兜底: %s", exc)

    return HotspotPoint(
        id="trend-cn",
        category="trends",
        region="中国 · 北京",
        country_code="CN",
        lat=39.9042,
        lng=116.4074,
        heat=92.0,
        headline="国产 AI 大模型开源生态持续升温",
        summary="国内全网热榜焦点（内置示例）",
        freshness="sample",
        items=[
            HotspotItem(
                title="国产 AI 大模型开源生态持续升温",
                summary="开发者社区与端侧推理部署成为讨论焦点",
                url="https://top.baidu.com/board?tab=realtime",
                source="国内热榜",
                heat=92.0,
            ),
            HotspotItem(
                title="新能源汽车出海与智能驾驶新进展",
                summary="多款新车型开启全球交付与 OTA 升级",
                url="https://top.baidu.com/board?tab=realtime",
                source="国内热榜",
                heat=84.0,
            ),
        ],
    )


def _fallback_trends() -> list[HotspotPoint]:
    """全部 Google Trends 都失败且没有上次数据时的内置示例"""
    samples = [
        ("US", "美国", 38.9072, -77.0369, "AI Infrastructure & Tech Earnings", 95.0),
        ("JP", "日本", 35.6762, 139.6503, "日銀金融政策と円相場動向", 88.0),
        ("GB", "英国", 51.5074, -0.1278, "London Tech Week & FinTech", 82.0),
        ("DE", "德国", 52.5200, 13.4050, "European Energy & Auto Transition", 78.0),
        ("KR", "韩国", 37.5665, 126.9780, "HBM 메모리 반도체 수요 급증", 86.0),
        ("SG", "新加坡", 1.3521, 103.8198, "ASEAN Digital Finance Hub", 76.0),
    ]
    return [
        HotspotPoint(
            id=f"trend-{c.lower()}",
            category="trends",
            region=r,
            country_code=c,
            lat=lat,
            lng=lng,
            heat=h,
            headline=title,
            summary=f"{r} 地区热搜焦点（内置示例）",
            items=[HotspotItem(title=title, summary="区域热门趋势示例", source="Trends", heat=h)],
            freshness="sample",
        )
        for c, r, lat, lng, title, h in samples
    ]


# 同时最多 2 个行情请求，避免一次性打出 11 个请求触发限流
_YAHOO_CONCURRENCY = 2

# (价格, 涨跌幅, 新鲜度, 数据时间)
Quote = tuple[float, float, str, str]


def _parse_price(text: str) -> float | None:
    try:
        return float(text.replace(",", ""))
    except (TypeError, ValueError):
        return None


def _previous_quotes(previous: DashboardResponse | None) -> dict[str, Quote]:
    """从上一次的结果里取出真实拿到过的行情（不含内置示例）"""
    result: dict[str, Quote] = {}
    if previous is None:
        return result
    for t in previous.tickers:
        price = _parse_price(t.price)
        # 没有 as_of 的是旧版缓存，分不清真假，不沿用
        if price is None or t.freshness == "sample" or not t.as_of:
            continue
        result[t.symbol] = (price, t.change_pct, "stale", t.as_of)
    return result


# 主行情源：东方财富，一个请求拿全部指数、黄金、原油
_EASTMONEY_SECIDS = {
    "^GSPC": "100.SPX",
    "^IXIC": "100.NDX",  # 东方财富的 NDX 是纳斯达克综合指数（NDX100 才是纳指 100）
    "^FTSE": "100.FTSE",
    "^GDAXI": "100.GDAXI",
    "^N225": "100.N225",
    "^HSI": "100.HSI",
    "000001.SS": "1.000001",
    "^STI": "100.STI",
    "GC=F": "101.GC00Y",
    "CL=F": "102.CL00Y",
}


async def _fetch_eastmoney_quotes(client: httpx.AsyncClient) -> dict[str, tuple[float, float]]:
    """返回 {Yahoo 代码: (价格, 涨跌幅%)}，拿不到的不在结果里"""
    url = "https://push2.eastmoney.com/api/qt/ulist.np/get"
    params = {"fltt": "2", "fields": "f12,f2,f3", "secids": ",".join(_EASTMONEY_SECIDS.values())}
    code_to_symbol = {secid.split(".", 1)[1]: sym for sym, secid in _EASTMONEY_SECIDS.items()}
    result: dict[str, tuple[float, float]] = {}
    try:
        resp = await client.get(url, params=params, timeout=8.0)
        resp.raise_for_status()
        for row in (resp.json().get("data") or {}).get("diff") or []:
            sym = code_to_symbol.get(str(row.get("f12")))
            price, pct = row.get("f2"), row.get("f3")
            # 停牌或无数据时东方财富返回 "-"
            if sym and isinstance(price, (int, float)) and price > 0 and isinstance(pct, (int, float)):
                result[sym] = (float(price), round(float(pct), 2))
    except Exception as exc:
        logger.warning("东方财富行情获取失败: %s", exc)
    return result


async def _fetch_coinbase_btc(client: httpx.AsyncClient) -> tuple[float, float] | None:
    """比特币：Coinbase 24 小时统计，涨跌幅按 24 小时前开盘价计算"""
    try:
        resp = await client.get("https://api.exchange.coinbase.com/products/BTC-USD/stats", timeout=7.0)
        resp.raise_for_status()
        data = resp.json()
        last, open_ = float(data["last"]), float(data["open"])
        if last <= 0 or open_ <= 0:
            return None
        return last, round((last - open_) / open_ * 100.0, 2)
    except Exception as exc:
        logger.warning("Coinbase 比特币行情获取失败: %s", exc)
        return None


async def _fetch_yahoo_quote(
    client: httpx.AsyncClient, symbol: str, sem: asyncio.Semaphore | None = None
) -> tuple[float, float] | None:
    if sem is not None:
        async with sem:
            return await _fetch_yahoo_quote(client, symbol)
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{symbol}?interval=1d&range=2d"
    try:
        resp = await client.get(url, timeout=7.0)
        resp.raise_for_status()
        meta = resp.json()["chart"]["result"][0]["meta"]
        price = float(meta.get("regularMarketPrice", 0))
        prev = float(meta.get("chartPreviousClose") or meta.get("previousClose") or price)
        if price <= 0:
            return None
        pct = ((price - prev) / prev * 100.0) if prev else 0.0
        return price, round(pct, 2)
    except Exception as exc:
        logger.debug("Yahoo 行情 %s 获取失败: %s", symbol, exc)
        return None


async def _fetch_finance(
    client: httpx.AsyncClient, previous: DashboardResponse | None = None
) -> tuple[list[HotspotPoint], list[MarketTicker]]:
    extra_symbols = [
        {"symbol": "GC=F", "name": "COMEX 黄金", "region_id": "fin-ny", "lat": 40.7128, "lng": -74.0060},
        {"symbol": "CL=F", "name": "WTI 原油", "region_id": "fin-ny", "lat": 40.7128, "lng": -74.0060},
        {"symbol": "BTC-USD", "name": "比特币 BTC", "region_id": "fin-sg", "lat": 1.2800, "lng": 103.8510},
    ]

    fallback_quotes = {
        "^GSPC": (5980.42, 0.64),
        "^IXIC": (19120.15, 1.12),
        "^FTSE": (8290.80, -0.21),
        "^GDAXI": (19450.30, 0.45),
        "^N225": (38620.50, 0.88),
        "^HSI": (19480.20, -0.36),
        "000001.SS": (3320.45, 0.52),
        "^STI": (3740.10, 0.19),
        "GC=F": (2645.80, 0.75),
        "CL=F": (69.40, -0.58),
        "BTC-USD": (96420.00, 2.34),
    }

    all_symbols = [c["symbol"] for c in FINANCE_CENTERS] + [e["symbol"] for e in extra_symbols]
    em_quotes, btc = await asyncio.gather(_fetch_eastmoney_quotes(client), _fetch_coinbase_btc(client))
    primary: dict[str, tuple[float, float]] = dict(em_quotes)
    if btc is not None:
        primary["BTC-USD"] = btc
    # 主源没拿到的再用 Yahoo 补（Yahoo 经常 429，只作备用）
    missing = [s for s in all_symbols if s not in primary]
    if missing:
        sem = asyncio.Semaphore(_YAHOO_CONCURRENCY)
        backups = await asyncio.gather(*[_fetch_yahoo_quote(client, s, sem) for s in missing])
        for sym, res in zip(missing, backups):
            if res is not None:
                primary[sym] = res
    results = [primary.get(s) for s in all_symbols]
    prev_quotes = _previous_quotes(previous)
    now = _now_iso()
    quote_map: dict[str, Quote] = {}
    failed: list[str] = []
    for sym, res in zip(all_symbols, results):
        if res is not None:
            quote_map[sym] = (res[0], res[1], "live", now)
        elif sym in prev_quotes:
            quote_map[sym] = prev_quotes[sym]
            failed.append(sym)
        else:
            price, pct = fallback_quotes[sym]
            quote_map[sym] = (price, pct, "sample", "")
            failed.append(sym)
    if failed:
        logger.warning("行情获取失败 %d/%d 个，已沿用上次数据或示例：%s", len(failed), len(all_symbols), ", ".join(failed))

    points: list[HotspotPoint] = []
    tickers: list[MarketTicker] = []

    for center in FINANCE_CENTERS:
        price, pct, freshness, as_of = quote_map[center["symbol"]]
        sign = "+" if pct >= 0 else ""
        heat = min(100.0, 55.0 + abs(pct) * 18.0)
        points.append(
            HotspotPoint(
                id=center["id"],
                category="finance",
                region=center["region"],
                country_code=center["country_code"],
                lat=center["lat"],
                lng=center["lng"],
                heat=heat,
                change_pct=pct,
                headline=f"{center['name']} {price:,.2f} ({sign}{pct:.2f}%)",
                summary=f"{center['region']} 核心市场波动指标",
                items=[
                    HotspotItem(
                        title=f"{center['name']} 最新点位：{price:,.2f}",
                        summary=f"日内涨跌幅：{sign}{pct:.2f}%",
                        url=f"https://quote.eastmoney.com/unify/r/{_EASTMONEY_SECIDS[center['symbol']]}",
                        source="东方财富行情",
                        heat=heat,
                    )
                ],
                freshness=freshness,
                as_of=as_of,
            )
        )
        tickers.append(
            MarketTicker(
                symbol=center["symbol"],
                name=center["name"],
                price=f"{price:,.2f}",
                change_pct=pct,
                region_id=center["id"],
                lat=center["lat"],
                lng=center["lng"],
                freshness=freshness,
                as_of=as_of,
            )
        )

    for extra in extra_symbols:
        price, pct, freshness, as_of = quote_map[extra["symbol"]]
        tickers.append(
            MarketTicker(
                symbol=extra["symbol"],
                name=extra["name"],
                price=f"{price:,.2f}",
                change_pct=pct,
                region_id=extra["region_id"],
                lat=extra["lat"],
                lng=extra["lng"],
                freshness=freshness,
                as_of=as_of,
            )
        )

    return points, tickers


def _match_tech_regions(title: str) -> list[SatelliteRelatedRegion]:
    lower = title.lower()
    matched: list[SatelliteRelatedRegion] = []
    for keywords, info in TECH_REGION_KEYWORDS:
        if any(kw in lower for kw in keywords):
            matched.append(SatelliteRelatedRegion(**info))
    if not matched:
        matched = [
            SatelliteRelatedRegion(region="美国 · 硅谷", lat=37.3875, lng=-122.0575, role="全球科技中心"),
            SatelliteRelatedRegion(region="英国 · 伦敦", lat=51.5074, lng=-0.1278, role="欧洲科技枢纽"),
        ]
    elif len(matched) == 1:
        # 补充一个跨洋联动节点，让飞线更有全球感
        first = matched[0]
        if first.lng < 0:
            matched.append(SatelliteRelatedRegion(region="中国 · 北京/深圳", lat=39.9042, lng=116.4074, role="亚太生态联动"))
        else:
            matched.append(SatelliteRelatedRegion(region="美国 · 硅谷", lat=37.3875, lng=-122.0575, role="北美技术联动"))
    return matched[:3]


def _extract_short_tag(title: str, idx: int) -> str:
    for kw in [
        "OpenAI", "Claude", "Anthropic", "NVIDIA", "Apple", "Google",
        "GitHub", "Linux", "Rust", "AI", "TSMC", "DeepSeek", "Python",
        "Meta", "Tesla", "Microsoft", "AWS", "Docker", "Kubernetes", "LLM",
    ]:
        if kw.lower() in title.lower():
            return kw
    # 从标题中提取有意义的前 2 个词作为简短卫星标签
    stop = {"show", "hn:", "tell", "ask", "the", "a", "an", "for", "of", "in", "to", "with", "and", "is", "are", "how", "why", "what"}
    words = [w.strip(".,:;!?()[]\"'") for w in title.split()]
    meaningful = [w for w in words if w and w.lower() not in stop]
    if meaningful:
        short = " ".join(meaningful[:2])
        return short[:14] + ("…" if len(short) > 14 else "")
    return title[:12] + ("…" if len(title) > 12 else "")


async def _fetch_tech_satellites(
    client: httpx.AsyncClient, previous: DashboardResponse | None = None
) -> tuple[list[SatelliteNode], list[HotspotPoint], list[ArcLink]]:
    hn_items: list[dict[str, Any]] = []
    try:
        top_resp = await client.get("https://hacker-news.firebaseio.com/v0/topstories.json", timeout=7.0)
        top_resp.raise_for_status()
        ids = top_resp.json()[:9]

        async def get_story(sid: int) -> dict[str, Any] | None:
            r = await client.get(f"https://hacker-news.firebaseio.com/v0/item/{sid}.json", timeout=6.0)
            return r.json() if r.status_code == 200 else None

        stories = await asyncio.gather(*[get_story(sid) for sid in ids])
        hn_items = [s for s in stories if s and s.get("title")]
    except Exception as exc:
        logger.debug("Hacker News 拉取失败，使用兜底: %s", exc)

    sat_freshness = "live"
    sat_as_of = _now_iso()
    reused_previous = False
    if not hn_items and previous is not None:
        prev_sats = [x for x in previous.satellites if x.freshness != "sample" and x.as_of]
        if prev_sats:
            # 本次 HN 失败：沿用上次真实拿到的卫星和飞线
            reused_previous = True
            sat_freshness = "stale"
            sat_as_of = prev_sats[0].as_of
            satellites = [x.model_copy(update={"freshness": "stale", "as_of": sat_as_of}) for x in prev_sats]
            prev_ids = {x.id for x in prev_sats}
            arcs = [a for a in previous.arcs if a.source_id in prev_ids]

    if not hn_items and not reused_previous:
        sat_freshness = "sample"
        sat_as_of = ""
        hn_items = [
            {"id": 1, "title": "OpenAI & Anthropic Next-Gen Reasoning Agents", "score": 520, "url": "https://news.ycombinator.com"},
            {"id": 2, "title": "NVIDIA Blackwell & TSMC Packaging Capacity Surge", "score": 440, "url": "https://news.ycombinator.com"},
            {"id": 3, "title": "DeepSeek Open-Weight Inference Optimization on Edge", "score": 390, "url": "https://news.ycombinator.com"},
            {"id": 4, "title": "GitHub Copilot & Rust Systems Tooling Milestone", "score": 340, "url": "https://news.ycombinator.com"},
            {"id": 5, "title": "ASML High-NA EUV Lithography Roadmap Update", "score": 310, "url": "https://news.ycombinator.com"},
            {"id": 6, "title": "Google DeepMind Robotics Foundation Model", "score": 290, "url": "https://news.ycombinator.com"},
        ]

    if not reused_previous:
        satellites = []
        arcs = []
    total = len(hn_items)

    for idx, story in enumerate(hn_items):
        title = story["title"]
        regions = _match_tech_regions(title)
        primary = regions[0]
        score = float(story.get("score", 180))
        heat = min(99.0, 65.0 + score / 15.0)
        sat_id = f"sat-{story.get('id', idx)}"
        orbit_idx = idx % 3
        phase = (2 * math.pi / max(1, (total + 2) // 3)) * (idx // 3) + orbit_idx * 0.9

        satellites.append(
            SatelliteNode(
                id=sat_id,
                category="tech",
                tag=_extract_short_tag(title, idx),
                title=title,
                summary=f"Hacker News 热度 {int(score)} · 联动 {len(regions)} 个全球科技枢纽",
                url=story.get("url") or f"https://news.ycombinator.com/item?id={story.get('id', '')}",
                source="Hacker News",
                heat=round(heat, 1),
                orbit_index=orbit_idx,
                phase=round(phase, 3),
                primary_lat=primary.lat,
                primary_lng=primary.lng,
                primary_region=primary.region,
                related_regions=regions,
                freshness=sat_freshness,
                as_of=sat_as_of,
            )
        )

        for r_idx, rel in enumerate(regions[1:]):
            arcs.append(
                ArcLink(
                    id=f"arc-{sat_id}-{r_idx}",
                    source_id=sat_id,
                    from_lat=primary.lat,
                    from_lng=primary.lng,
                    to_lat=rel.lat,
                    to_lng=rel.lng,
                    category="tech",
                    label=title[:40],
                )
            )

    # 地面科技中心聚合点
    tech_hubs = [
        HotspotPoint(
            id="tech-sv",
            category="tech",
            region="美国 · 硅谷",
            country_code="US",
            lat=37.3875,
            lng=-122.0575,
            heat=94.0,
            headline=satellites[0].title if satellites else "AI & Cloud Computing",
            summary="全球 AI 模型与芯片架构核心策源地",
            items=[
                HotspotItem(title=s.title, summary=s.summary, url=s.url, source=s.source, heat=s.heat)
                for s in satellites[:3]
            ],
            freshness=sat_freshness,
            as_of=sat_as_of,
        ),
        HotspotPoint(
            id="tech-sz",
            category="tech",
            region="中国 · 粤港澳/北京",
            country_code="CN",
            lat=23.45,
            lng=113.26,
            heat=90.0,
            headline="端侧 AI 硬件与开源大模型快速迭代",
            summary="亚太智能硬件供应链与开源社区重心",
            items=[
                HotspotItem(
                    title="开源模型本地化推理与量化部署方案",
                    summary="消费级设备端侧推理性能持续突破",
                    url="https://github.com/trending",
                    source="GitHub Trending",
                    heat=90.0,
                )
            ],
            freshness="sample",
        ),
        HotspotPoint(
            id="tech-tw",
            category="tech",
            region="中国台湾 · 新竹",
            country_code="TW",
            lat=24.7820,
            lng=120.9967,
            heat=88.0,
            headline="先进制程与 CoWoS 封装产能追踪",
            summary="全球高性能 AI 算力芯片制造核心",
            items=[
                HotspotItem(
                    title="AI 加速器先进封装供应链动态",
                    summary="影响北美与全球数据中心算力交付节奏",
                    url="https://news.ycombinator.com",
                    source="供应链情报",
                    heat=88.0,
                )
            ],
            freshness="sample",
        ),
    ]

    return satellites, tech_hubs, arcs


async def fetch_dashboard_data(previous: DashboardResponse | None = None) -> DashboardResponse:
    """并发抓取三大板块数据，并在需要时调用 AI 翻译。

    previous 是上一次的结果：某个来源这次失败时，优先沿用它里面的真实数据（标记为 stale），
    只有从没拿到过真实数据时才用内置示例（标记为 sample）。
    """
    async with httpx.AsyncClient(headers=HEADERS, follow_redirects=True) as client:
        trend_tasks = [_fetch_google_trend_region(client, r) for r in TREND_REGIONS]
        cn_task = _fetch_cn_trends(client)
        finance_task = _fetch_finance(client, previous)
        tech_task = _fetch_tech_satellites(client, previous)

        trend_results = await asyncio.gather(*trend_tasks)
        cn_trend, (finance_points, tickers), (satellites, tech_hubs, arcs) = await asyncio.gather(
            cn_task, finance_task, tech_task
        )

    prev_by_id = {p.id: p for p in previous.hotspots} if previous is not None else {}

    def _reuse(point_id: str) -> HotspotPoint | None:
        old = prev_by_id.get(point_id)
        if old is None or old.freshness == "sample" or not old.as_of:
            return None
        return old.model_copy(update={"freshness": "stale"})

    trends_points: list[HotspotPoint] = []
    for cfg, res in zip(TREND_REGIONS, trend_results):
        if res is not None:
            trends_points.append(res)
        else:
            old = _reuse(f"trend-{cfg['code'].lower()}")
            if old is not None:
                trends_points.append(old)
    if len(trends_points) < 3:
        trends_points = _fallback_trends()

    if cn_trend.freshness == "sample":
        cn_trend = _reuse("trend-cn") or cn_trend
    trends_points.append(cn_trend)

    # 可选 AI 翻译：优先翻译外围科技卫星与部分外文热搜标题
    ai_enabled = bool(settings.ai_api_key)
    # 沿用的旧卫星上次已经翻译过，只翻译本次新抓到的
    if ai_enabled and satellites and satellites[0].freshness == "live":
        titles = [s.title for s in satellites]
        translated = await translate_and_summarize(titles)
        if translated:
            for sat, tr in zip(satellites, translated):
                if tr.get("title_zh"):
                    sat.title = tr["title_zh"]
                if tr.get("summary_zh"):
                    sat.summary = tr["summary_zh"]

    all_hotspots = trends_points + finance_points + tech_hubs
    return DashboardResponse(
        updated_at=_now_iso(),
        ai_enabled=ai_enabled,
        hotspots=all_hotspots,
        satellites=satellites,
        arcs=arcs,
        tickers=tickers,
    )
