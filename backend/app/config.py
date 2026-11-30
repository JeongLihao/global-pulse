from pathlib import Path
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    """应用全局配置"""

    ai_api_base: str = "https://api.openai.com/v1"
    ai_api_key: str = ""
    ai_model: str = "gpt-4o-mini"
    refresh_interval_minutes: int = 15
    cache_file: Path = Path(__file__).resolve().parent.parent / "data" / "dashboard_cache.json"

    model_config = {
        "env_file": str(Path(__file__).resolve().parent.parent / ".env"),
        "env_file_encoding": "utf-8",
        "extra": "ignore",
    }


settings = Settings()
