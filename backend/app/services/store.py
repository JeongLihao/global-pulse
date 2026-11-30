import asyncio
import json
import logging
import time
from typing import Optional
from ..config import settings
from ..models import DashboardResponse
from .fetcher import fetch_dashboard_data

logger = logging.getLogger(__name__)

# 两次手动刷新之间至少隔这么久，防止连点刷新按钮触发上游限流
MIN_REFRESH_INTERVAL_SECONDS = 60


class DashboardStore:
    """内存 + 本地 JSON 文件缓存管理器"""

    def __init__(self) -> None:
        self._data: Optional[DashboardResponse] = None
        self._lock = asyncio.Lock()
        # 上次成功刷新的时间（time.time()），从磁盘读缓存时取文件修改时间
        self._refreshed_at: float = 0.0

    @property
    def age_seconds(self) -> float:
        if not self._refreshed_at:
            return float("inf")
        return time.time() - self._refreshed_at

    def is_outdated(self) -> bool:
        """缓存是否已经超过一个定时刷新周期"""
        return self.age_seconds > settings.refresh_interval_minutes * 60

    def load_from_disk(self) -> Optional[DashboardResponse]:
        path = settings.cache_file
        if not path.exists():
            return None
        try:
            raw = json.loads(path.read_text(encoding="utf-8"))
            self._data = DashboardResponse.model_validate(raw)
            self._refreshed_at = path.stat().st_mtime
            return self._data
        except Exception as exc:
            logger.warning("读取本地缓存失败: %s", exc)
            return None

    def save_to_disk(self, data: DashboardResponse) -> None:
        path = settings.cache_file
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(data.model_dump_json(indent=2), encoding="utf-8")

    async def refresh(self, force: bool = False) -> DashboardResponse:
        """重新抓取。同一时间只跑一次；非 force 时距上次不足 MIN_REFRESH_INTERVAL_SECONDS 直接返回现有数据"""
        if self._lock.locked() and self._data is not None:
            # 已经有一次刷新在跑：等它结束后直接用它的结果，不再重复抓
            async with self._lock:
                return self._data
        async with self._lock:
            if not force and self._data is not None and self.age_seconds < MIN_REFRESH_INTERVAL_SECONDS:
                logger.info("距上次刷新仅 %.0f 秒，跳过本次手动刷新", self.age_seconds)
                return self._data
            logger.info("开始刷新全球热点数据...")
            data = await fetch_dashboard_data(previous=self._data)
            self._data = data
            self._refreshed_at = time.time()
            self.save_to_disk(data)
            counts = {"live": 0, "stale": 0, "sample": 0}
            for item in [*data.hotspots, *data.tickers]:
                counts[item.freshness] += 1
            logger.info(
                "全球热点刷新完成：热点数=%d，卫星=%d，实时/沿用/示例=%d/%d/%d",
                len(data.hotspots), len(data.satellites), counts["live"], counts["stale"], counts["sample"],
            )
            return data

    async def get_data(self) -> DashboardResponse:
        if self._data is not None:
            return self._data
        cached = self.load_from_disk()
        if cached is not None:
            return cached
        return await self.refresh(force=True)


store = DashboardStore()
