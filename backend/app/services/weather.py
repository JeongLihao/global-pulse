from __future__ import annotations

import logging
import time
from datetime import datetime, timezone
from typing import Tuple
from zoneinfo import ZoneInfo
import httpx

from ..models import CityWeatherResponse

logger = logging.getLogger(__name__)

_WEATHER_CACHE: dict[str, Tuple[float, CityWeatherResponse]] = {}
CACHE_TTL_SECONDS = 1800  # 30 分钟缓存

# 全球主要城市/区域坐标到精确 IANA 时区映射（支持夏令时自动换算）
KNOWN_ZONES: list[Tuple[float, float, float, str]] = [
    # (lat, lng, radius_deg, iana_tz)
    (31.2, 121.5, 18.0, "Asia/Shanghai"),
    (39.9, 116.4, 18.0, "Asia/Shanghai"),
    (22.3, 114.2, 4.0, "Asia/Hong_Kong"),
    (25.0, 121.5, 3.5, "Asia/Taipei"),
    (35.7, 139.7, 8.0, "Asia/Tokyo"),
    (37.6, 127.0, 5.0, "Asia/Seoul"),
    (1.3, 103.8, 6.0, "Asia/Singapore"),
    (19.1, 72.9, 14.0, "Asia/Kolkata"),
    (51.5, -0.1, 6.0, "Europe/London"),
    (48.9, 2.3, 6.0, "Europe/Paris"),
    (51.0, 10.0, 8.0, "Europe/Berlin"),
    (40.7, -74.0, 10.0, "America/New_York"),
    (43.7, -79.4, 8.0, "America/Toronto"),
    (37.4, -122.1, 10.0, "America/Los_Angeles"),
    (47.6, -122.3, 8.0, "America/Los_Angeles"),
    (-23.5, -46.6, 12.0, "America/Sao_Paulo"),
    (-33.9, 151.2, 12.0, "Australia/Sydney"),
]


def resolve_timezone(lat: float, lng: float) -> Tuple[str, int]:
    """根据坐标解析精确 IANA 时区与当前 UTC 偏移秒数"""
    best_tz = ""
    best_dist = 999.0
    for zlat, zlng, rad, tz_name in KNOWN_ZONES:
        d = ((lat - zlat) ** 2 + (lng - zlng) ** 2) ** 0.5
        if d <= rad and d < best_dist:
            best_dist = d
            best_tz = tz_name

    if best_tz:
        try:
            zi = ZoneInfo(best_tz)
            offset = datetime.now(timezone.utc).astimezone(zi).utcoffset()
            sec = int(offset.total_seconds()) if offset is not None else int(round(lng / 15.0) * 3600)
            return best_tz, sec
        except Exception:
            pass

    offset_hours = int(round(lng / 15.0))
    return "UTC", offset_hours * 3600


def map_metno_symbol(symbol: str, cloud_pct: float) -> Tuple[str, str]:
    """将挪威气象局 symbol_code 映射为场景天气类型与中文描述"""
    s = symbol.lower()
    if "thunder" in s:
        return "storm", "雷阵雨"
    if "snow" in s or "sleet" in s:
        if "heavy" in s:
            return "snow", "大雪"
        if "light" in s:
            return "snow", "小雪"
        return "snow", "降雪"
    if "rain" in s or "drizzle" in s:
        if "heavy" in s:
            return "rain", "大雨"
        if "light" in s:
            return "rain", "细雨"
        return "rain", "降雨"
    if "fog" in s:
        return "fog", "薄雾"
    if "cloudy" in s or cloud_pct > 55:
        if "partly" in s or cloud_pct < 75:
            return "cloudy", "多云"
        return "cloudy", "阴天"
    return "clear", "晴朗"


async def get_city_weather(lat: float, lng: float) -> CityWeatherResponse:
    key = f"{round(lat, 1)},{round(lng, 1)}"
    now = time.time()
    cached = _WEATHER_CACHE.get(key)
    if cached and cached[0] > now:
        return cached[1]

    tz_name, offset_sec = resolve_timezone(lat, lng)
    url = f"https://api.met.no/weatherapi/locationforecast/2.0/compact?lat={lat:.3f}&lon={lng:.3f}"
    headers = {"User-Agent": "GlobalPulse/1.0 (local-personal-globe)"}

    try:
        async with httpx.AsyncClient(timeout=4.5, headers=headers) as client:
            resp = await client.get(url)
            resp.raise_for_status()
            ts_list = resp.json()["properties"]["timeseries"]
            first = ts_list[0]["data"]
            details = first["instant"]["details"]
            temp_c = round(float(details.get("air_temperature", 18.0)), 1)
            wind_ms = float(details.get("wind_speed", 3.0))
            cloud_pct = float(details.get("cloud_area_fraction", 20.0))

            symbol = (
                first.get("next_1_hours", {}).get("summary", {}).get("symbol_code")
                or first.get("next_6_hours", {}).get("summary", {}).get("symbol_code")
                or "clearsky"
            )
            cond, label = map_metno_symbol(symbol, cloud_pct)

            result = CityWeatherResponse(
                temperature_c=temp_c,
                weather_code=0,
                condition=cond,  # type: ignore[arg-type]
                condition_label=label,
                wind_kmh=round(wind_ms * 3.6, 1),
                timezone=tz_name,
                utc_offset_seconds=offset_sec,
                is_live=True,
            )
            _WEATHER_CACHE[key] = (now + CACHE_TTL_SECONDS, result)
            return result
    except Exception as exc:
        logger.debug("met.no 天气获取失败 (%s): %s", key, exc)
        fallback = CityWeatherResponse(
            temperature_c=round(26.0 - abs(lat) * 0.4, 1),
            weather_code=0,
            condition="clear",
            condition_label="晴朗",
            wind_kmh=10.8,
            timezone=tz_name,
            utc_offset_seconds=offset_sec,
            is_live=False,
        )
        _WEATHER_CACHE[key] = (now + 300, fallback)
        return fallback
