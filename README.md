# GlobalPulse 全球脉搏

**「热搜 + 金融 + 科技」3D 全球热点看板。** 用 Three.js 自己写的两段式 WebGL 场景：先在太空里看全息点阵地球上的热点，点进去穿过云层，落到城市的 3D 建筑沙盘里。

A 3D global hotspot dashboard that combines trending searches, markets and tech news on a holographic point-cloud globe, with a fly-through cloud transition into 3D city scenes that follow real local time and weather. Built with React, Three.js and FastAPI. UI text is in Chinese.

<!-- 截图：放进 docs/ 后在这里引用 -->

## 功能
- **太空层**：斐波那契球面采样的全息大陆点阵地球，3 条会被地球遮挡的倾斜轨道卫星标签，热点光针和跨洋飞线
- **穿云转场**：三段接力运镜 + Canvas 体积云隧道，在云最浓的时候无缝切到目标城市
- **城市层**：可 360° 旋转的 3D 建筑沙盘，用 `InstancedMesh` 批量渲染（约 7 次 Draw Call）；内置上海、北京、纽约、东京、伦敦、香港、硅谷、新加坡、台北、悉尼等地标和车流
- **实时昼夜与天气**：按城市当地真实时间切换清晨 / 白昼 / 黄昏 / 深夜，联动降雨、降雪、雷电和薄雾（左上角胶囊可手动预览）
- **数据新鲜度**：每条行情标明「实时 / 缓存 / 示例」，接口失败时沿用上次真实值，不把写死的数字当真数据

## 数据来源
后端每 15 分钟聚合一次（可在 `.env` 里改），全部是免 Key 的公开接口：

| 类别 | 来源 |
| --- | --- |
| 热搜 | Google Trends RSS、百度热搜 |
| 行情 | 东方财富（主）、Coinbase（比特币）、Yahoo Finance（备用） |
| 科技 | Hacker News |
| 天气 | 挪威气象局 [api.met.no](https://api.met.no/) |

这些接口不是为第三方应用正式开放的，结构可能变化或被限流；请遵守各网站的使用条款，只用于个人学习。部分科技节点（如新竹）是写死的示例文字，界面上标为「示例」。

## 本地运行
需要 Python 3.10+ 和 Node.js 18+。

后端（8000 端口）：
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

前端（5173 端口）：
```bash
cd frontend
npm install
npm run dev
```

浏览器打开 `http://localhost:5173`。

### 可选：AI 中文翻译与摘要
复制 `backend/.env.example` 为 `backend/.env`，填入兼容 OpenAI 接口格式的 `AI_API_BASE`、`AI_API_KEY`、`AI_MODEL`，外文热点会自动翻译成中文并生成一句话摘要。不填就跳过，不影响其他功能。

## 目录结构
- `backend/`：Python + FastAPI，定时抓取、磁盘缓存、`/api/weather` 天气与时区
- `frontend/`：React + TypeScript + Three.js + Tailwind CSS
  - `components/GlobeScene.tsx`：太空层地球
  - `components/CloudTransition.tsx`：穿云转场
  - `components/CityScene.tsx`、`utils/cityGenerator.ts`：城市沙盘

## 致谢
- 地球海陆掩膜 `frontend/public/textures/earth_mask.jpg` 来自 [three.js](https://github.com/mrdoob/three.js) 示例贴图 `earth_specular_2048.jpg`（MIT 许可，源自 NASA 影像）。

## 许可证
[MIT](LICENSE)
