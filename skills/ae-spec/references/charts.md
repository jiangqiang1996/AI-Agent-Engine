# 图表（目录条目）

14 种图表，均为 `assets/catalog/` 下的独立模块，**用纯 SVG 绘制、零依赖**：不引绘图库，也不发网络请求；
数据驱动、可在编辑器里实时重绘，静态导出与画布用同一份 `render` 逻辑。

| 条目 id | 名称 | `data` 结构 |
|---|---|---|
| `chart-line` | 折线图 | `{ categories: [], series: [{ name, values: [] }] }` |
| `chart-area` | 面积图 | 同折线图 |
| `chart-bar` | 柱状图 | 同折线图 |
| `chart-hbar` | 条形图 | `{ categories: [], values: [] }` |
| `chart-stacked-bar` | 堆叠柱状图 | `{ categories: [], series: [{ name, values: [] }] }` |
| `chart-pie` | 饼图 | `{ items: [{ name, value }] }` |
| `chart-donut` | 环形图 | `{ items: [{ name, value }] }` |
| `chart-funnel` | 漏斗图 | `{ items: [{ name, value }] }` |
| `chart-gauge` | 仪表盘 | `{ value, max, name }` |
| `chart-radar` | 雷达图 | `{ indicators: [], series: [{ name, values: [] }] }` |
| `chart-scatter` | 散点图 | `{ points: [[x, y]], series: [{ name, points }] }` |
| `chart-heatmap` | 热力图 | `{ rows: [], cols: [], values: [[]] }` |
| `chart-sparkline` | 迷你趋势 | `{ values: [] }` |
| `chart-map` | **地图** | 见下；全国/省/市三级边界，区域可点击 |

## 通用属性

所有图表（除地图外）共用 `chartSchema`：

| 键 | 类型 | 说明 |
|---|---|---|
| `title` | text | 标题 |
| `data` | json | 数据，结构见上表 |
| `config.showGrid` | boolean | 网格线 |
| `config.showAxis` | boolean | 坐标轴 |
| `config.showLegend` | boolean | 图例 |
| `config.showLabels` | boolean | 数值标签 |
| `config.colors` | json | 色板数组 |

## 地图（`chart-map`）

与 `screen-map`（大屏地图）共用同一份离线边界数据，属性见 `references/components.md` 的「地图数据与下钻」：

| 键 | 类型 | 说明 |
|---|---|---|
| `map` | select | 地图 key：中国 / 各省 / 广州·成都·杭州·武汉 |
| `style` | select | `area` 分区（跟随主色深浅） / `single` 单色 / `heat` 热力 |
| `accent` | color | 主色，决定整张图的色系 |
| `highlight` | json | 高亮区域名数组 |
| `values` | json | 区域数值，`heat` 模式用它算深浅 |
| `drill` | json | 可下钻的地图 key 数组 |
| `regionLinks` | json | 区域点击跳转，如 `{ "江苏省": { "type": "page" } }` |
| `colors` | json | 自定义色板；留空则跟随主色与页面底色 |

> 图表的配色默认跟随页面底色：深底页用浅色描边与半透明填充，白底页用实色填充与白描边。
