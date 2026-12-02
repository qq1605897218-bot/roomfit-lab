# RoomFit Lab（住好房）

一款面向上海租房与小户型空间规划的交互式模拟器，集 **2D 平面布局、3D 轴测模型、720° 全屋第一视角漫游、房型配置选型、上海全 16 区租金基准与通勤匹配、以及 Cloudflare Workers + D1 云端收藏持久化** 于一体，采用 **iOS Liquid Glass 液态玻璃** 视觉与触控动效设计。

- **Cloudflare Workers 全栈版（前端 + D1 云端持久化）**：https://app.roomfit-lab.workers.dev
- **GitHub Pages 镜像（已支持跨域连接云端 D1）**：https://qq1605897218-bot.github.io/roomfit-lab/

## 核心亮点

- **全屋 720° 沉浸式漫游**：支持 360° 水平环视 + ±75° 上下俯仰拖拽、滚轮/双指 1.0×–3.0× 光学缩放、双击/一键回正、`WASD`/方向键室内走动、实时迷你平面雷达及复式 LOFT `1F / 2F` 楼层切换。
- **2D / 3D / 漫游三视图联动**：预设 5 种高频小户型（`10㎡ 单间`、`20㎡ 独卫`、`30㎡ 阳台`、`35㎡ 挑高复式 LOFT`、`自定义`），支持家具拖拽、旋转、对齐、碰撞预警、门窗/墙体/采光模拟与方案导入导出。
- **房型与硬件配置即时可视化 + 价格联动**：
  - 户型结构：`平层` / `复式 LOFT`
  - 卫浴配置：`干湿分离 (+6%)` / `普通独卫 (基准)` / `无独卫 (-16%)`（2D/3D/漫游实时渲染玻璃淋浴隔断）
  - 厨房灶台：`明火灶台 (+5%)` / `电磁炉 (基准)` / `无灶台 (-6%)`
- **上海全 16 行政区租金参考与通勤选址**：
  - 覆盖上海 16 个行政区（市场参考价 & 保租房参考价）与 10 大核心办公商圈（陆家嘴、张江、徐家汇/漕河泾、静安寺、人民广场、大虹桥、五角场、前滩、莘庄/紫竹、市北高新）。
  - 支持离地铁距离（`≤300m` / `≤500m` / `≤800m` / `≤1200m`）与商圈偏好筛选，自动计算单程通勤时间并推荐 TOP 3 行政区，支持一键套用租金。
  - 内置 `scripts/update-shanghai-rents.mjs` 脚本与 D1 `rent_snapshots` 表，支持按日同步并记录租金变动差额。
- **Cloudflare Workers + D1 云端房型库**：
  - **账号与安全**：支持邮箱 + 密码（PBKDF2-SHA256 10万轮加盐哈希 + `timingSafeEqual` 常量时间验证 + HttpOnly Cookie / Bearer 双认证），并已完整预留 **6 位邮箱验证码登录（OTP）** 接口（配置 `RESEND_API_KEY` 或 `BREVO_API_KEY` Secret 即自动激活）。
  - **收藏、对比与分享**：保存全量房型参数（`room_json` 快照）+ 自定义标题 + 小区/商圈标签 + 看房备注 + 星标收藏 + 编辑防抖自动云同步 + 多套房横向对比表 + 一键生成公开只读分享链接（`?share=<slug>`）。
- **iOS Liquid Glass 交互体系**：默认 430px 小程序沉浸容器（可一键切换宽屏桌面模式），配备悬浮玻璃底部胶囊栏、弹簧滑块分段控件、下拉手势半屏面板、灵动岛顶部提示、自定义圆角下拉菜单与点击涟漪光晕。

## 技术栈

- **前端**：React 19 + TypeScript + Vite 7 + Tailwind CSS 3 + Lucide React
- **边缘后端与数据库**：Cloudflare Workers（Static Assets + REST API）+ Cloudflare D1（SQLite，亚太节点 APAC）
- **渲染**：纯前端 SVG / Canvas 2D / 透视投影引擎（零重型 3D 运行时依赖，首屏轻量流畅）

## 快速开始

### 环境要求

- Node.js >= 20
- npm >= 10

### 本地前端开发

```bash
npm install
npm run dev
```

### 本地全栈开发（Cloudflare Workers + 本地 D1）

```bash
npm run build
npx wrangler d1 execute roomfit-lab-db --local --file=migrations/0001_init.sql
npx wrangler dev
```

### 部署到 Cloudflare Workers + D1

```bash
npx wrangler login
npx wrangler d1 execute roomfit-lab-db --remote --file=migrations/0001_init.sql
npm run cf:deploy
```

### 可选：开启 6 位邮箱验证码登录（OTP）

配置以下任意一组 Cloudflare Worker Secret 后，登录弹窗的「邮箱验证码」模式会自动激活：

```bash
# 方式 1：Resend
npx wrangler secret put RESEND_API_KEY
npx wrangler secret put EMAIL_FROM

# 方式 2：Brevo（免费版无需自有域名）
npx wrangler secret put BREVO_API_KEY
npx wrangler secret put EMAIL_FROM
```

## 目录结构

```text
├── migrations/
│   └── 0001_init.sql             # Cloudflare D1 建表结构（users/sessions/email_otps/user_preferences/saved_rooms/rent_snapshots/room_events）
├── worker/
│   └── index.ts                  # Cloudflare Workers API（鉴权、云端收藏 CRUD、只读分享、偏好与租金接口）
├── public/data/
│   └── rent-benchmarks.json      # 上海全 16 区市场价 & 保租房基准数据
├── scripts/
│   └── update-shanghai-rents.mjs # 每日上海房租变动更新脚本
├── src/
│   ├── App.tsx                   # 主应用、宽屏/小程序容器与云端防抖同步
│   ├── CloudVault.tsx            # Liquid Glass 云端登录、收藏管理、多房横向对比与分享抽屉
│   ├── cloudApi.ts               # Cloudflare Workers API 客户端
│   ├── MiniShell.tsx             # 430px 小程序壳层与 Liquid Glass 导航
│   ├── FirstPerson.tsx           # 720° 全屋第一视角漫游视图
│   ├── Plan.tsx / Iso.tsx        # 2D 平面图与 3D 轴测视图
│   ├── RentBenchmarkCard.tsx     # 上海 16 区租金与通勤推荐卡片
│   ├── CustomSelect.tsx          # 统一圆角 Liquid Glass 自定义下拉菜单
│   └── iosGlass.ts / polish.css  # iOS Liquid Glass 材质与物理动效
├── wrangler.jsonc                # Cloudflare Workers + Static Assets + D1 + Observability 配置
└── vite.config.ts
```

## License

MIT
