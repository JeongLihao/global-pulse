import json
import logging
from typing import Optional
import httpx
from ..config import settings

logger = logging.getLogger(__name__)


async def translate_and_summarize(texts: list[str]) -> Optional[list[dict[str, str]]]:
    """
    可选：调用 OpenAI 兼容接口将外文标题批量翻译为中文并生成 1 句核心看点。
    未配置 AI_API_KEY 时直接返回 None，保持零开销降级。
    """
    if not settings.ai_api_key or not texts:
        return None

    prompt = (
        "请将以下全球热点标题翻译为简洁自然的简体中文，并为每条补充不超过 30 字的中文核心看点。"
        "严格返回 JSON 数组，每项包含 title_zh 和 summary_zh 两个字段，顺序与输入一致：\n"
        + json.dumps(texts, ensure_ascii=False)
    )

    url = settings.ai_api_base.rstrip("/") + "/chat/completions"
    headers = {
        "Authorization": f"Bearer {settings.ai_api_key}",
        "Content-Type": "application/json",
    }
    payload = {
        "model": settings.ai_model,
        "messages": [
            {"role": "system", "content": "你是简明扼要的全球新闻与科技情报翻译官，只输出合法 JSON 数组。"},
            {"role": "user", "content": prompt},
        ],
        "temperature": 0.2,
    }

    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(url, headers=headers, json=payload)
            resp.raise_for_status()
            content = resp.json()["choices"][0]["message"]["content"].strip()
            if content.startswith("```"):
                content = content.strip("`").lstrip("json").strip()
            parsed = json.loads(content)
            if isinstance(parsed, list) and len(parsed) == len(texts):
                return parsed
    except Exception as exc:
        logger.warning("AI 翻译/摘要调用失败，将使用原文展示: %s", exc)
    return None
