# RoomFit Lab（住好房）

一款面向上海租房与小户型空间规划的交互式模拟器，集 **2D 平面布局、3D 轴测模型、720° 全屋第一视角漫游、房型配置选型、上海全 16 区租金基准与通勤匹配** 于一体，采用 **iOS Liquid Glass 液态玻璃** 视觉与触控动效设计。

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
  - 内置 `scripts/update-shanghai-rents.mjs` 脚本，支持按日同步并记录租金变动差额。
- **iOS Liquid Glass 交互体系**：默认 430px 小程序沉浸容器（可一键切换宽屏桌面模式），配备悬浮玻璃底部胶囊栏、弹簧滑块分段控件、下拉手势半屏面板、灵动岛顶部提示、自定义圆角下拉菜单与点击涟漪光晕。

## 技术栈

- **框架**：React 19 + TypeScript + Vite 7
- **样式与图标**：Tailwind CSS 3 + 自定义 iOS Liquid Glass CSS 动效体系 + Lucide React
- **渲染**：纯前端 SVG / Canvas 2D / 透视投影引擎（零重型 3D 运行时依赖，首屏轻量流畅）

## 快速开始

### 环境要求

- Node.js >= 20
- npm >= 10

### 本地运行

```bash
npm install
npm run dev
```

### 生产构建与预览

```bash
npm run build
npm run preview
```

### 更新上海租金基准数据

```bash
node scripts/update-shanghai-rents.mjs --help
```

## 目录结构

```text
├── public/data/
│   └── rent-benchmarks.json      # 上海全 16 区市场价 & 保租房基准数据
├── scripts/
│   └── update-shanghai-rents.mjs # 每日上海房租变动更新脚本
├── src/
│   ├── App.tsx                   # 主应用与宽屏/小程序容器切换
│   ├── MiniShell.tsx             # 430px 小程序壳层与 Liquid Glass 导航
│   ├── FirstPerson.tsx           # 720° 全屋第一视角漫游视图
│   ├── Plan.tsx / Iso.tsx        # 2D 平面图与 3D 轴测视图
│   ├── RentBenchmarkCard.tsx     # 上海 16 区租金与通勤推荐卡片
│   ├── CustomSelect.tsx          # 统一圆角 Liquid Glass 自定义下拉菜单
│   ├── iosGlass.ts / polish.css  # iOS Liquid Glass 材质与物理动效
│   └── ...
└── vite.config.ts
```

## License

MIT
