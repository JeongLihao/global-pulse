import asyncio
import logging
from contextlib import asynccontextmanager
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import settings
from .models import CityWeatherResponse, DashboardResponse
from .services.store import store
from .services.weather import get_city_weather

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger(__name__)

scheduler = AsyncIOScheduler()


@asynccontextmanager
async def lifespan(_: FastAPI):
    # 启动时先读磁盘缓存：没有就立即拉取一次；有但已过期，先用旧的顶上，同时后台刷新
    startup_task = None
    if store.load_from_disk() is None:
        await store.refresh(force=True)
    elif store.is_outdated():
        logger.info("磁盘缓存已有 %.0f 分钟，后台刷新中", store.age_seconds / 60)
        startup_task = asyncio.create_task(store.refresh(force=True))
    scheduler.add_job(
        store.refresh,
        "interval",
        kwargs={"force": True},
        minutes=settings.refresh_interval_minutes,
        id="refresh_dashboard",
        replace_existing=True,
    )
    scheduler.start()
    logger.info("定时刷新任务已启动，间隔 %d 分钟", settings.refresh_interval_minutes)
    try:
        yield
    finally:
        scheduler.shutdown(wait=False)
        if startup_task is not None and not startup_task.done():
            startup_task.cancel()


app = FastAPI(
    title="GlobalPulse API",
    description="全球热搜、金融与科技热点 3D 地球后端接口",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/dashboard", response_model=DashboardResponse)
async def get_dashboard() -> DashboardResponse:
    return await store.get_data()


@app.post("/api/refresh", response_model=DashboardResponse)
async def refresh_dashboard() -> DashboardResponse:
    return await store.refresh()


@app.get("/api/weather", response_model=CityWeatherResponse)
async def city_weather(lat: float, lng: float) -> CityWeatherResponse:
    return await get_city_weather(lat, lng)

