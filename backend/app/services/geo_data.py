"""全球主要国家、金融中心与科技中心的地理坐标映射"""

TREND_REGIONS = [
    {"code": "US", "region": "美国", "lat": 38.9072, "lng": -77.0369},
    {"code": "JP", "region": "日本", "lat": 35.6762, "lng": 139.6503},
    {"code": "GB", "region": "英国", "lat": 51.5074, "lng": -0.1278},
    {"code": "DE", "region": "德国", "lat": 52.5200, "lng": 13.4050},
    {"code": "FR", "region": "法国", "lat": 48.8566, "lng": 2.3522},
    {"code": "KR", "region": "韩国", "lat": 37.5665, "lng": 126.9780},
    {"code": "SG", "region": "新加坡", "lat": 1.3521, "lng": 103.8198},
    {"code": "AU", "region": "澳大利亚", "lat": -33.8688, "lng": 151.2093},
    {"code": "CA", "region": "加拿大", "lat": 43.6532, "lng": -79.3832},
    {"code": "BR", "region": "巴西", "lat": -23.5505, "lng": -46.6333},
    {"code": "IN", "region": "印度", "lat": 19.0760, "lng": 72.8777},
    {"code": "TW", "region": "中国台湾", "lat": 25.0330, "lng": 121.5654},
]

FINANCE_CENTERS = [
    {
        "id": "fin-ny",
        "region": "纽约 · 华尔街",
        "country_code": "US",
        "lat": 40.7128,
        "lng": -74.0060,
        "symbol": "^GSPC",
        "name": "标普500",
    },
    {
        "id": "fin-nasdaq",
        "region": "纽约 · 纳斯达克",
        "country_code": "US",
        "lat": 40.7580,
        "lng": -73.9855,
        "symbol": "^IXIC",
        "name": "纳斯达克",
    },
    {
        "id": "fin-london",
        "region": "伦敦金融城",
        "country_code": "GB",
        "lat": 51.5145,
        "lng": -0.0900,
        "symbol": "^FTSE",
        "name": "富时100",
    },
    {
        "id": "fin-frankfurt",
        "region": "法兰克福",
        "country_code": "DE",
        "lat": 50.1109,
        "lng": 8.6821,
        "symbol": "^GDAXI",
        "name": "德国DAX",
    },
    {
        "id": "fin-tokyo",
        "region": "东京 · 兜町",
        "country_code": "JP",
        "lat": 35.6812,
        "lng": 139.7771,
        "symbol": "^N225",
        "name": "日经225",
    },
    {
        "id": "fin-hk",
        "region": "香港 · 中环",
        "country_code": "HK",
        "lat": 22.2819,
        "lng": 114.1580,
        "symbol": "^HSI",
        "name": "恒生指数",
    },
    {
        "id": "fin-sh",
        "region": "上海 · 陆家嘴",
        "country_code": "CN",
        "lat": 31.2397,
        "lng": 121.4998,
        "symbol": "000001.SS",
        "name": "上证指数",
    },
    {
        "id": "fin-sg",
        "region": "新加坡",
        "country_code": "SG",
        "lat": 1.2800,
        "lng": 103.8510,
        "symbol": "^STI",
        "name": "海峡时报",
    },
]

# 科技关键词与关联地区映射（用于卫星标签点击后联动地球高亮与飞线）
TECH_REGION_KEYWORDS = [
    (
        ["openai", "anthropic", "claude", "gpt", "apple", "google", "meta", "nvidia", "tesla", "stanford", "silicon"],
        {"region": "美国 · 硅谷", "lat": 37.3875, "lng": -122.0575, "role": "核心研发总部"},
    ),
    (
        ["microsoft", "amazon", "aws", "github", "copilot"],
        {"region": "美国 · 西雅图", "lat": 47.6062, "lng": -122.3321, "role": "云与开源中心"},
    ),
    (
        ["tsmc", "台积电", "chip", "semiconductor", "fab", "mediatek", "asus"],
        {"region": "中国台湾 · 新竹", "lat": 24.7820, "lng": 120.9967, "role": "晶圆制造枢纽"},
    ),
    (
        ["asml", "euv", "lithography", "europe", "eu", "gdpr", "mistral"],
        {"region": "荷兰 · 埃因霍温", "lat": 51.4416, "lng": 5.4697, "role": "光刻与欧洲枢纽"},
    ),
    (
        ["deepseek", "qwen", "alibaba", "bytedance", "huawei", "xiaomi", "china", "baidu"],
        {"region": "中国 · 北京/深圳", "lat": 39.9042, "lng": 116.4074, "role": "亚太 AI 创新中心"},
    ),
    (
        ["sony", "toyota", "softbank", "japan", "tokyo", "robotics"],
        {"region": "日本 · 东京", "lat": 35.6762, "lng": 139.6503, "role": "机器人与硬件生态"},
    ),
    (
        ["samsung", "sk hynix", "hbm", "korea", "seoul"],
        {"region": "韩国 · 首尔", "lat": 37.5665, "lng": 126.9780, "role": "存储芯片供应"},
    ),
    (
        ["deepmind", "london", "uk", "arm", "cambridge"],
        {"region": "英国 · 伦敦", "lat": 51.5074, "lng": -0.1278, "role": "欧洲 AI 研究中心"},
    ),
]
