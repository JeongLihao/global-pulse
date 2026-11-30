# GlobalPulse 全球脉搏

一个面向个人使用的 **「热搜 + 金融 + 科技」3D 全球热点可视化网站**，采用自研两段式 Three.js WebGL 场景：

- **太空层（全息点阵地球）**：斐波那契球面采样大陆点阵 + 柔和磨砂海洋球体 + 3 条真 3D 遮挡倾斜轨道卫星标签 + 跨洋动态飞线与热点光针。
- **GTA 式穿云转场**：三段接力运镜 + Canvas 透视体积云隧道，浓云峰值无缝切换至目标城市。
- **城市层（可 360° 旋转 3D 城市建筑沙盘）**：`InstancedMesh` 高性能渲染复合退台摩天大楼、幕墙细节、环形大道与跨江大桥车流，内置上海、北京、纽约、东京、伦敦、香港、硅谷、新加坡、台北、悉尼等专属地标。
- **实时昼夜与天气粒子联动**：接入挪威气象局 `api.met.no` 免 Key 接口与精确夏令时时区，按城市真实当地时间呈现「清晨 / 白昼 / 黄昏 / 深夜」光影，并联动实时降雨、降雪、雷阵雨闪电与薄雾粒子（支持点击左上角胶囊手动预览）。

## 目录结构

- `backend/`：Python + FastAPI 后台服务（定时聚合 Google Trends、百度热搜、Yahoo 全球金融行情、Hacker News 科技卫星，以及 `/api/weather` 城市实时天气与时区）
- `frontend/`：React + TypeScript + Three.js + Tailwind CSS 前端交互界面

## 本地启动

### 1. 启动后端（8000 端口）
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

### 2. 启动前端（5173 端口）
```bash
cd frontend
npm install
npm run dev
```

浏览器访问 `http://localhost:5173` 即可使用。

### 可选：开启 AI 中文翻译与摘要
复制 `backend/.env.example` 为 `backend/.env`，填入兼容 OpenAI 接口格式的 `AI_API_KEY` 与 `AI_API_BASE` 即可启用外文热点自动中文翻译与摘要。
