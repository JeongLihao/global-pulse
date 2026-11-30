from typing import Literal, Optional
from pydantic import BaseModel, Field

CategoryType = Literal["trends", "finance", "tech"]


class HotspotItem(BaseModel):
    """单个热点的详情条目"""

    title: str
    summary: str = ""
    url: str = ""
    source: str = ""
    heat: float = Field(default=50.0, ge=0, le=100)
    published_at: str = ""


class HotspotPoint(BaseModel):
    """地球表面的热点聚合节点"""

    id: str
    category: CategoryType
    region: str
    country_code: str
    lat: float
    lng: float
    heat: float = Field(default=60.0, ge=0, le=100)
    change_pct: Optional[float] = None  # 金融节点涨跌幅
    headline: str
    summary: str = ""
    items: list[HotspotItem] = Field(default_factory=list)


class SatelliteRelatedRegion(BaseModel):
    """卫星事件关联的地面地区"""

    region: str
    lat: float
    lng: float
    role: str = ""  # 例如：总部、供应链、受影响市场


class SatelliteNode(BaseModel):
    """地球外围悬浮轨道上的卫星标签节点（主要承载全球科技/跨国大事件）"""

    id: str
    category: CategoryType = "tech"
    tag: str  # 简短标签，如 "OpenAI" / "GitHub Top1"
    title: str
    summary: str = ""
    url: str = ""
    source: str = ""
    heat: float = Field(default=85.0, ge=0, le=100)
    orbit_index: int = 0  # 所属轨道编号 (0, 1, 2)
    phase: float = 0.0  # 初始相位弧度
    primary_lat: float
    primary_lng: float
    primary_region: str
    related_regions: list[SatelliteRelatedRegion] = Field(default_factory=list)


class ArcLink(BaseModel):
    """地球表面的动态飞线"""

    id: str
    source_id: str
    from_lat: float
    from_lng: float
    to_lat: float
    to_lng: float
    category: CategoryType = "tech"
    label: str = ""


class MarketTicker(BaseModel):
    """底部实时滚动行情条条目"""

    symbol: str
    name: str
    price: str
    change_pct: float
    region_id: str
    lat: float
    lng: float


class DashboardResponse(BaseModel):
    """仪表盘完整响应结构"""

    updated_at: str
    ai_enabled: bool = False
    hotspots: list[HotspotPoint] = Field(default_factory=list)
    satellites: list[SatelliteNode] = Field(default_factory=list)
    arcs: list[ArcLink] = Field(default_factory=list)
    tickers: list[MarketTicker] = Field(default_factory=list)


class CityWeatherResponse(BaseModel):
    """城市实时天气与当地时间响应"""

    temperature_c: float
    weather_code: int
    condition: Literal["clear", "cloudy", "fog", "rain", "snow", "storm"]
    condition_label: str
    wind_kmh: float
    timezone: str
    utc_offset_seconds: int
    is_live: bool = True

