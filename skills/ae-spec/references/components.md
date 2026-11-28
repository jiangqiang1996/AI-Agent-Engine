# 预制组件（目录条目）

全部组件为 `assets/catalog/` 下的独立模块（`id` 见下表），可在编辑器调色板中拖入画布，支持移动、缩放、
属性面板改样式与就地编辑文本，并可落批注。新增组件见 `references/catalog.md`。

共 85 个条目，覆盖「整页模板 → 布局容器 → 表单 → 数据展示 → 反馈 → 图表 → 大屏 → 媒体」的完整链路：
**真实后台页面可以直接从「页面模板」起手，不必手摆几十个元素。**

> **弹窗与抽屉不是组件，是页面的「呈现方式」**：把目标页的 `present` 设成 `modal` / `drawer-right` / `drawer-left`，
> 这一页就会以弹窗或抽屉形态叠加在上一页之上。页面内直接放 `comp-form` / `comp-detail` 等普通内容即可，
> 不要再叠一层容器去模拟弹窗。

## 页面模板（整页起手）

| 条目 id | 名称 | 说明 |
|---|---|---|
| `screen-shell` | 后台外壳 | 左侧多级导航 + 顶栏 + 页签 + 面包屑 + 内容区，1440×900 起手 |
| `screen-crud` | 列表页脚手架 | 左树 + 筛选栏 + 工具条 + 表格 + 分页，一屏铺完标准后台列表页 |

## 基础

| 条目 id | 名称 |
|---|---|
| `comp-title` | 标题 |
| `comp-text` | 正文 |
| `comp-badge` | 标签/徽章 |
| `comp-button` | 按钮 |
| `comp-icon` | 图标占位 |
| `comp-divider` | 分割线 |
| `comp-rect` | 矩形 |
| `comp-ellipse` | 圆 |
| `comp-line` | 线 |
| `comp-arrow` | 箭头 |

## 表单

| 条目 id | 名称 | 说明 |
|---|---|---|
| `comp-input` | 输入框 | |
| `comp-textarea` | 文本域 | |
| `comp-select` | 下拉选择 | |
| `comp-radio` | 单选 | |
| `comp-checkbox` | 复选 | |
| `comp-switch` | 开关 | |
| `comp-date` | 日期选择 | |
| `comp-stepper` | 步进器 | |
| `comp-upload` | 上传占位 | |
| `comp-form` | **表单区块** | 多字段栅格表单，字段支持 text/password/number/select/textarea/date/switch/radio/checkbox/upload，带必填星号与底部按钮 |
| `comp-filelist` | **附件列表** | 文件名 + 大小 + 上传进度 + 失败重试 + 上传入口 |
| `comp-signature` | **签字画板** | 手写签名占位：笔迹、签名线、签署人与日期，可配撤销/清空 |

## 数据展示

| 条目 id | 名称 | 说明 |
|---|---|---|
| `comp-table` | **表格** | 支持对象单元格：`{tag,tone}` 状态标签、`{link}` 操作文字、`{strong}` 强调；可开复选框、斑马纹、空态 |
| `comp-tree` | **树** | 组织架构 / 菜单树 / 分类树，支持嵌套、展开、选中、复选框 |
| `comp-detail` | **详情列表** | 只读键值详情，支持跨列、标签、链接、强调 |
| `comp-stat` | **统计卡片组** | 指标卡 + 变化趋势 + 迷你趋势线 |
| `comp-statusgrid` | **状态矩阵** | 服务 × 区域健康度矩阵，比 KPI 更能定位「哪个点坏了」 |
| `comp-card` | 卡片 | |
| `comp-kpi` | KPI 数字卡 | 深色单指标卡，适合大屏 |
| `comp-metrics` | 统计指标组 | |
| `comp-list` | 列表 | |
| `comp-timeline` | 时间线 | |
| `comp-descr` | 描述列表 | |
| `comp-avatar` | 头像 | |
| `comp-taggroup` | 标签组 | |
| `comp-progress` | 进度条 | |
| `comp-ring` | 环形进度 | |
| `comp-status` | 状态灯 | |
| `comp-rating` | 评分 | |
| `comp-calendar` | 日历占位 | |
| `comp-empty` | **空态 / 结果态** | 暂无数据 / 无搜索结果 / 加载失败 / 无权限 四态 |

## 导航与布局

| 条目 id | 名称 | 说明 |
|---|---|---|
| `comp-topbar` | 顶部栏 | |
| `comp-sidenav` | 侧边导航 | |
| `comp-breadcrumb` | 面包屑 | |
| `comp-tabs` | 标签页 | |
| `comp-pagination` | 分页 | |
| `comp-accordion` | 折叠面板 | |
| `comp-modal` | 模态框占位 | 静态占位；真实弹窗请把页面设成「居中弹窗」呈现，页面内直接放表单/详情 |
| `comp-drawer` | 抽屉占位 | 静态占位；真实抽屉请把页面设成「右侧/左侧抽屉」呈现 |
| `comp-grid` | 栅格容器 | |
| `comp-columns` | 分栏 | |
| `comp-filter` | **搜索筛选栏** | input / select / date / daterange / number，配搜索与重置 |
| `comp-toolbar` | **工具条** | 新增 / 修改 / 删除 / 导出 / 刷新，按钮可各自挂交互 |
| `comp-steps` | **步骤条** | 横向 / 纵向，done / active / pending / error 四态，可做审批流 |

## 反馈

| 条目 id | 名称 | 说明 |
|---|---|---|
| `comp-alert` | **提示条** | info / success / warning / error，带标题与补充说明 |
| `comp-toast` | **全局消息** | 右上角浮层消息，可纵向堆叠 |

## 大屏装饰

| 条目 id | 名称 | 说明 |
|---|---|---|
| `screen-map` | **大屏地图** | 全国/省/市三级真实边界（离线内置），深色配色 + 高亮区域 + 涟漪标记点；区域可点击跳转或下钻 |
| `comp-videowall` | **视频监控墙** | 大屏正中的实时监控：1/4/9/16 宫格、在线离线态、扫描线与时间戳；每格可挂跳转或弹窗 |
| `comp-player` | **视频播放器** | 点播型播放器：封面、控制条、进度与时长 |
| `comp-audio` | **音频播放器** | 波形 + 播放键 + 时间轴，用于语音播报、会议录音、通话回放 |
| `comp-screen-title` | 标题栏 | |
| `comp-border` | 边框/角标 | |
| `comp-glow` | 光效/扫描线占位 | |
| `comp-map` | 地图占位 | 仅占位；要真实地图请用 `screen-map` |
| `comp-video` | 视频占位 | 仅占位；要可交互请用 `comp-videowall` / `comp-player` |
| `comp-qrcode` | 二维码占位 | |
| `comp-clock` | 时钟/时间 | |
| `comp-carousel` | 轮播占位 | |

## 图表

| 条目 id | 名称 | 说明 |
|---|---|---|
| `chart-map` | **地图** | 全国/省/市三级边界，三种配色（分区 / 单色 / 热力）；区域可点击下钻或跳转 |
| `chart-line` | 折线图 | |
| `chart-area` | 面积图 | |
| `chart-bar` | 柱状图 | |
| `chart-stacked-bar` | 堆叠柱状图 | |
| `chart-hbar` | 条形图 | |
| `chart-pie` | 饼图 | |
| `chart-donut` | 环形图 | |
| `chart-funnel` | 漏斗图 | |
| `chart-gauge` | 仪表盘 | |
| `chart-radar` | 雷达图 | |
| `chart-scatter` | 散点图 | |
| `chart-heatmap` | 热力图 | |
| `chart-sparkline` | 迷你趋势 | |

## 地图数据与下钻

`chart-map` 与 `screen-map` 共用 `assets/catalog/_geo-data.js`（约 550 KB，随技能分发）：

- **38 张地图、三级结构**：全国 1 张（含 33 个省级行政区，不含台湾）→ 省级 33 张 → 市级 4 张。
  每张省级地图都带下辖市/区县边界；广州、成都、杭州、武汉另有市级下钻。
- 数据来源 DataV.GeoAtlas 行政区划边界，已简化为 SVG 路径，**导出物离线可用、零网络请求**。

### 区域点击交互

每个地图区域都是一个可点击区域，支持三种交互：

| 做法 | 属性 | 效果 |
|---|---|---|
| 下钻 | `drill: ["guangdong"]` | 点该省 → 就地换成省内地图，出现「← 返回」 |
| 跳页 / 弹窗 | `regionLinks: { "江苏省": { "type": "page", "pageId": "p-js" } }` | 点该区域 → 跳到目标页；目标页 `present` 决定是换页/弹窗/抽屉 |
| 关闭 | `regionLinks: { "浙江省": { "type": "close" } }` | 点该区域 → 关闭当前弹层 |

- 下钻地图**按需内嵌**：只有 `drill` 里列出的地图才会打进页面（放在 `<template>` 里），
  不列就不占体积。全国 33 省全嵌约 1 MB，只嵌 1 个省约 46 KB。
- 区域名带不带「省 / 市 / 自治区」都能匹配（`广东省`、`广东`、`广州市`、`广州`）。
- 下钻与 `regionLinks` 同时命中时，**下钻优先**。

```jsonc
{ "catalogId": "screen-map", "props": {
    "map": "china",
    "drill": ["guangdong", "chongqing", "beijing"],
    "regionLinks": { "江苏省": { "type": "page", "pageId": "p-jiangsu" } },
    "highlight": ["广东省", "重庆市"]
} }
```

## 页面底色决定组件配色

**组件不自带固定底色，一律跟随所在页面。** 同一个 `screen-map` / `comp-kpi` / `comp-stat` / `comp-table`…

- 放在**大屏页**（科技蓝、深色）→ 深色面板、浅色文字、高亮边线；
- 放在**普通页**（白底）→ 白卡片、深色文字、浅灰分隔线；
- 放在任何**自定义底色页**（如 `#0b1e33`、`linear-gradient(...)`）→ 按该底色的明暗自动适配。

页面字段：

```jsonc
{
  "bg": "blue",           // 预设 token：light | dark | blue | navy | slate | green | none
                          // 也可直接写任意 CSS：#0b1e33 / linear-gradient(160deg,#0a2440,#061427)
  "theme": "dark"         // 兜底：未设 bg 时按此推导
}
```

- `bg` 是**语义 token 或任意 CSS 颜色**，导出页把它写进 `.proto-page` 的背景，弹窗/抽屉的内层同样带底色。
- 组件通过渲染上下文拿到 `ctx.theme`（由页面底色推导）与 `ctx.bg`，据此选择配色；
  需要更强的适配时可用 `_helpers.js` 的 `colorsOf(ctx)` 取一整套颜色（ink / body / muted / line / panel / field / accent）。
- 编辑器顶部「底色」下拉可切预设，旁边的取色器可设任意颜色；切到深色系时页面自动转为深色主题。
- 所以**大屏不一定都是蓝的**——换成藏青、石板灰、深绿、纯黑都可以，所有组件会跟着变。

## 需求标注

`comp-rule`（规则标注）是「绘制页面时通过文字标注必要规则」的默认载体：把它放在对应元素旁，用于写明该页的
**必要规则**——交互（点击 / 跳转 / 弹层）、校验与约束、状态与空态、权限与数据口径等。规则随页面进入预览与
静态导出，读者脱离需求文档也能读懂页面行为。

- 「分组标题」写明规则归属（如「登录页规则」）；「规则文字」写单条规则；也可在「规则列表 JSON」里填字符串
  数组，渲染为有序列表。
- 「色调」可选 `accent` / `ok` / `warn` / `danger`，用颜色区分规则性质（约束 / 确认 / 提醒 / 禁止）。
- 画布上的目录部件支持移动、缩放与就地编辑文字；规则标注同样可被批注锚定。

## 单元格对象约定

`comp-table` / `screen-crud` 的行数据里，单元格可以是字符串，也可以是对象：

```jsonc
["0001", { "tag": "正常", "tone": "success" }, { "link": "编辑" }, { "strong": "¥ 2,680" }]
```

- `{ tag, tone }`：状态标签，`tone` 取 `success / warning / danger / info / neutral`。
- `{ link }`：操作文字（蓝色），配热区可跳页或开弹窗。
- `{ strong }`：强调文字。

图片占位不是目录条目，画布上的图片是独立的 `kind: "image"` 元素（见 `references/editor-guide.md` 的上传图片）。
