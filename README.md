# 全球天气站

纯静态的全球天气预报网页，数据来自 Open-Meteo（免费、无需 API Key）。内置 337 个中国地级市的中文名索引，**纯静态托管（如 GitHub Pages）也能保持中文地名**；本地运行时额外带一个中文地名代理，覆盖更全。

## 功能

- 全球任意地点搜索：大城市、小城镇、机场、海岛、极地站；中文、英文地名都能搜
- 直接输入「纬度,经度」（如 `39.90, 116.40`）→ 精确到任意气象站坐标
- 实时天气：温度、体感、天气现象、湿度、风速、降水、日出日落
- 未来 24 小时气温曲线 + 降水概率
- 未来 7 天预报（最高/最低温、降水概率）
- ℃ / ℉ 切换，会记住偏好
- 最近地点记录 + 定位按钮
- 中文短名自动补「市/盟/地区/自治州」再查（如「大同」→「大同市」），城市全称结果优先
- 手机优先的暗色界面，无第三方前端库

## 本地打开

```bash
cd weather-site
./start.sh          # 或 python3 server.py 8080
```

手机浏览器打开 `http://127.0.0.1:8080`。

`server.py` 带一个 `/api/photon` 小代理：OSM 地名请求固定带中文语言头，保证「山东省」「泰安市」这类地名显示中文（浏览器不允许网页自己改 Accept-Language）。

也可以直接打开 `index.html`（file:// 可用），中文地级市由内置索引保证；极少数冷门地名会跟随浏览器语言。

## 部署到 GitHub Pages（纯静态，部分网络可能无法访问）

1. 新建一个公开仓库（例如 `global-weather`）。
2. 上传文件到仓库根目录（二选一）：
   - 简单版：把 `dist/index.html`（单文件版，已内联 CSS/JS/中文索引）重命名为 `index.html` 上传即可；
   - 完整版：上传 `index.html`、`styles.css`、`app.js`、`data/cn-cities.js`、`.nojekyll`。
3. 仓库 Settings → Pages → Source 选 `Deploy from a branch`，分支 `main`、目录 `/ (root)`，保存。
4. 一两分钟后访问 `https://你的用户名.github.io/仓库名/`。

纯静态模式说明：中国地级市中文名由内置索引保证；全球城市以 Open-Meteo 中文结果为主，个别冷门地名可能显示英文。需要最全的中文地名时用下面的 Vercel 方案。

## 部署到 Cloudflare Pages / Netlify（推荐，国内网络更稳）

> GitHub Pages 在国内部分网络可能打不开（github.io 连接超时）。此时用下面两家，免费且能从本仓库直接导入。

仓库里已经放好两个平台的代理函数，导入后自动生效，路由都是 `/api/photon`：

- Cloudflare Pages：`functions/api/photon.js`
- Netlify：`netlify/functions/photon.mjs` + `netlify.toml`

步骤：

1. 用 GitHub 账号登录 [Cloudflare](https://dash.cloudflare.com/) 或 [Netlify](https://app.netlify.com/)。
2. Cloudflare：Workers & Pages → Create → Pages → Connect to Git → 选本仓库 → 直接部署。
   Netlify：Add new site → Import an existing project → GitHub → 选本仓库 → Deploy。
3. 完成后访问 `https://项目名.pages.dev` 或 `https://项目名.netlify.app`。

## 部署到 Vercel（带地名代理，地名最全）

1. 把本仓库推到 GitHub。
2. 在 Vercel 用 GitHub 登录并 Import 这个仓库，无需改配置。
3. `api/photon.js` 会自动成为 Serverless 函数，页面里的 `/api/photon` 请求即可用，中文地名覆盖最全。

## 重建单文件版

```bash
node build-standalone.js   # 生成 dist/index.html
```

## 精度说明

- Open-Meteo 的预报来自全球数值模型网格（约 1–11 km），任意经纬度都能出预报。
- 搜索合并 Open-Meteo 地名库与 OSM（Photon）两个来源；中文短名会自动补城市后缀。
- 中国地级市中文索引预生成在 `data/cn-cities.js`（337 条，含坐标）。
- 想精确到某个气象站：输入该站经纬度即可。

## 文件

- `index.html` 页面结构
- `styles.css` 界面样式
- `app.js` 搜索、请求、渲染、图表
- `data/cn-cities.js` 中国地级市中文索引（预生成）
- `server.py` 本地静态服务 + Photon 中文地名代理
- `api/photon.js` Vercel Serverless 版地名代理
- `build-standalone.js` 生成单文件版
- `start.sh` 本地一键启动
