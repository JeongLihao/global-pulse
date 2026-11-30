import json
import logging
from typing import Optional
from ..config import settings
from ..models import DashboardResponse
from .fetcher import fetch_dashboard_data

logger = logging.getLogger(__name__)


class DashboardStore:
    """内存 + 本地 JSON 文件缓存管理器"""

    def __init__(self) -> None:
        self._data: Optional[DashboardResponse] = None

    def load_from_disk(self) -> Optional[DashboardResponse]:
        path = settings.cache_file
        if not path.exists():
            return None
        try:
            raw = json.loads(path.read_text(encoding="utf-8"))
            self._data = DashboardResponse.model_validate(raw)
            return self._data
        except Exception as exc:
            logger.warning("读取本地缓存失败: %s", exc)
            return None

    def save_to_disk(self, data: DashboardResponse) -> None:
        path = settings.cache_file
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(data.model_dump_json(indent=2), encoding="utf-8")

    async def refresh(self) -> DashboardResponse:
        logger.info("开始刷新全球热点数据...")
        data = await fetch_dashboard_data()
        self._data = data
        self.save_to_disk(data)
        logger.info("全球热点刷新完成：热点数=%d，卫星=%d", len(data.hotspots), len(data.satellites))
        return data

    async def get_data(self) -> DashboardResponse:
        if self._data is not None:
            return self._data
        cached = self.load_from_disk()
        if cached is not None:
            return cached
        return await self.refresh()


store = DashboardStore()
