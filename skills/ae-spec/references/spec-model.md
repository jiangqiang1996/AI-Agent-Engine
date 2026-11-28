# spec.json 数据模型

需求规格的唯一真源是 `<工作区>/spec.json`，其中
`<工作区> = ae/spec/<YYYYMMDD>/<需求名>/`（同一项目可并存多期需求与同一期的多个版本）。
编辑项目（`<工作区>/editor/`，由 `scripts/init-editor.mjs` 生成）
通过本地 API 读写它，静态导出脚本（`scripts/build-spec.mjs`）读取它生成只读页面与批注清单，
验收脚本（`scripts/preview.mjs`）读取它做渲染自检。坐标单位为 CSS 像素，原点在页面左上角。

规格分**两条互相独立、可按需绑定的线**：文档（`sections`）写需求正文；原型（`prototype.pages`）画界面。
文档章节可以独立存在（背景、术语、非功能、接口说明），也可以写 `pageIds` 关联对应原型页。

```jsonc
{
  "meta": { "title": "商品中心需求规格", "version": "1.0.0", "author": "产品", "createdAt": "...", "updatedAt": "..." },
  "sections": [ { "id": "sec-1", "title": "概述",
                  "markdown": "## 概述\n\n正文…",
                  "pageIds": ["page-list"] } ],   // 可选：本章节对应的原型页
  "prototype": {
    "startPageId": "page-home",
    "pages": [ /* 见下 */ ]
  },
  "annotations": [ /* 见 references/annotation-rules.md */ ]
}
```

## 文档：章节正文（sections）

每个章节是一份完整文本：

| 字段 | 说明 |
|---|---|
| `id` | 章节 id |
| `title` | 章节标题（大纲用） |
| `markdown` | 正文，Markdown 字符串（唯一真源） |
| `pageIds` | 可选：对应的原型页 id 数组；不写表示独立需求章节 |

Markdown 支持：标题、段落、无序/有序列表（含嵌套）、粗体/斜体/行内代码、围栏代码块、引用、分隔线、
表格、链接、图片。**不支持原始 HTML**（导出时统一转义）。图片用 `![说明](路径或 data URL)`，
本地路径在导出时内联为 data URL。

### 章节 ↔ 原型页（`pageIds`，可选）

- `section.pageIds` 是文档与原型之间**唯一的关系真源**；不写就是独立需求描述，**不是缺陷**。
- `pageIds` 引用了不存在的页面 → `missing-page`（硬错误）。
- 页面可以独立存在（纯原型/大屏），不要求被章节关联。
- 页面既无 `comp-rule` 规则标注、也无元素批注 → `page-without-rule`（提醒）。
- 编辑器里章节显示关联页面、页面显示「所属需求」，双方可互相跳转；导出页章节展示「对应原型」按钮。

## 批注：文档批注与元素批注

- `annotations[].scope = "document"`：锚定章节 `targetId`，可带 `pageId` 记录对应原型页，点击跳转。
- `annotations[].scope = "prototype"`：锚定页面 / 元素 / 热区，显示在原型视图右侧。
- 两类批注互不混显；文档批注关联页面不存在 → `missing-annotation-page`（硬错误）。
- 字段与处理规则见 `references/annotation-rules.md`。

## 原型：多页面（prototype.pages）

```jsonc
{
  "id": "page-home",
  "name": "首页",
  "width": 1440,          // 页面分辨率（宽）
  "height": 900,          // 页面分辨率（高）
  "bg": "light",          // 页面底色：light|dark|blue|navy|slate|green|none 或任意 CSS 颜色
  "theme": "light",       // 兜底主题：未设 bg 时按此推导 'light' | 'dark'
  "present": "page",      // 呈现方式：page | modal | drawer-right | drawer-left
  "elements": [ /* 见下 */ ]
}
```

- `width/height` 即该页的**分辨率**。常用预设见 `scripts/spec-model.mjs` 的 `PAGE_PRESETS`：
  桌面 1440×900、数据大屏 1920×1080、平板 1024×768、手机 390×844、安卓 360×800；也可自定义。
- 用户指定移动端分辨率时，按移动端尺寸建页，并用**单列纵向**布局摆放元素。
- `bg` 决定这一页的**底色**，也决定**组件配色**：深底页上所有组件自动用深色面板与浅色文字，
  白底页上自动用白卡片与深色文字。`bg` 接受语义 token（`light`/`dark`/`blue`/`navy`/`slate`/`green`/`none`）
  或任意 CSS 颜色（`#0b1e33`、`linear-gradient(...)`）。**大屏不一定都是蓝色**，换别的深色照样成立。
- `present` 决定这一页被跳转进入时的形态：`page` 整页切换、`modal` 居中弹窗、
  `drawer-right` 右侧抽屉、`drawer-left` 左侧抽屉。弹窗与抽屉带遮罩、可动画进入，用 `link.type = "close"` 或返回关闭。

### 按钮交互：一个 `link` 覆盖全部形态

真实后台里按钮点开的东西五花八门，但模型只用一个 `link` 表达：
**跳转目标页 + 目标页自身的 `present`** 决定是换页、弹窗还是抽屉——不需要为每种弹窗定义新的交互类型。

```jsonc
// 打开「新增用户」居中弹窗：目标页 present = "modal"
{ "link": { "type": "page", "pageId": "page-user-add" } }

// 打开「详情」右侧抽屉：目标页 present = "drawer-right"
{ "link": { "type": "page", "pageId": "page-user-detail" } }

// 关闭当前弹窗 / 抽屉
{ "link": { "type": "close" } }
```

组件内的每个按钮还能单独挂**热区**（`element.hotspots`），让「表格行操作」「卡片上的按钮」各自跳不同页或开不同弹窗：

```jsonc
"hotspots": [
  { "id": "hs-1", "label": "编辑", "x": 380, "y": 6, "w": 60, "h": 28,
    "link": { "type": "page", "pageId": "page-user-edit" } },
  { "id": "hs-2", "label": "删除", "x": 446, "y": 6, "w": 60, "h": 28,
    "link": { "type": "page", "pageId": "page-confirm" } }
]
```


### 页面元素（page.elements）

两种 `kind`：

**目录部件（`kind: "catalog"`）**，`catalogId` 指向条目 `id`，`type` 为其别名 `catalog:<id>`：

```jsonc
{
  "id": "el-1",
  "kind": "catalog",
  "catalogId": "comp-button",
  "type": "catalog:comp-button",
  "x": 40, "y": 40, "w": 120, "h": 40,
  "props": { "text": "进入详情", "tone": "primary" },
  "link": { "type": "page", "pageId": "page-detail" },  // 可选：点击跳转
  "groupId": "grp-abc",                                  // 可选：同一组合的元素共享一个 groupId
  "textStyles": {                                        // 可选：按 data-prop 覆盖文字样式
    "text": { "fs": 18, "color": "#ffffff", "weight": "600" }
  }
}
```

- `groupId`：**编辑器侧的组合关系**。同一页里 `groupId` 相同的元素点击任一成员即选中整组，
  可整体复制 / 移动 / 微调 / 删除；粘贴时成员 id 与 groupId 都会换新，互不干扰。
  未设置 `groupId` 的元素就是独立个体，复制时只复制它自己。导出页不渲染分组框，只按原坐标绘制。
- `textStyles`：**按 `data-prop` 键覆盖文字样式**，键就是目录部件里 `field()` 的路径（如 `title`、`items.0.text`）。
  支持 `fs`（6–300 的字号）、`color`（`#rgb` / `#rrggbb` / `rgb()` / `rgba()` / 颜色关键字）、
  `weight`（`normal` / `bold` / `100`–`900`）。画布与静态导出用同一份实现落到 `data-prop` 文字的行内样式上，
  因此**页面上每一处可编辑文字都能单独改字号与颜色**，且所见即所得。非法值会被丢弃，不会写进产物。

- `props` 是条目 `defaultProps` 的深拷贝，结构由条目自身的 `propSchema` 描述。
- 条目清单与扩展方式见 `references/catalog.md`；预制组件见 `references/components.md`，图表见 `references/charts.md`。

**图片（`kind: "image"`）**：

```jsonc
{ "id": "el-9", "kind": "image", "x": 120, "y": 120, "w": 260, "h": 180,
  "src": "ae/spec/20261128/system-mgmt-v1/assets/abc-logo.png", "alt": "Logo", "fit": "cover", "style": { "radius": 8 } }
```

- `src` 支持：**项目根相对路径**（如 `ae/spec/<日期>/<需求名>/assets/` 下的图片）、`data:` URL。
- `fit`：`cover` 或 `contain`；静态导出会把本地路径图片**内联为 data URL**。

### 跳转交互（element.link）

原型必备交互，挂在**任意元素**上：

| `link.type` | 字段 | 语义 |
|---|---|---|
| `page` | `pageId` | 跳转到指定页面（目标页 `present` 为 modal/drawer 时作为弹层打开） |
| `back` | — | 返回访问栈上一页（无上一页时回到起始页） |
| `close` | — | 关闭当前弹层 |

页面间有访问栈：非弹层页面跳转重置栈为 `[目标页]`，弹层页面入栈叠加；`back`/`close` 出栈。
`prototype.startPageId` 是预览与导出页面的起始页。

### 按钮级交互（element.hotspots）

一个组件元素内部可能有多个按钮（顶部导航的「首页 / 沸点 / 问答…」、标签页、侧边菜单等）。
每个按钮可在元素上挂一个独立热区，坐标相对元素框：

```jsonc
{
  "id": "hs-1",
  "label": "首页",
  "x": 4, "y": 4, "w": 60, "h": 32,
  "link": { "type": "page", "pageId": "page-home" }
}
```

- `link` 结构与 `element.link` 相同（`page` / `back` / `close`）；无 `link` 时热区只作标注。
- 编辑器的「按钮 / 热区交互」可逐个增删热区，并对带 `items` 数组的组件一键生成每项热区。
- 导出页把热区渲染为透明可点击区域；`checkRender` 会拦截越界热区与悬空跳转目标。
## 渲染自检（checkRender）

`scripts/spec-model.mjs` 的 `checkRender(spec, catalog)` 对全部原型页面逐元素检查：
目录元素可渲染且非空、无未知 `catalogId`、图片有 `src`、元素未越出页面分辨率、
`link.pageId` 指向的页面存在（悬空跳转记为 `dangling-link`）。
`scripts/build-spec.mjs` 会把它并入告警；`scripts/preview.mjs` 用它做**绘制后验收**的门槛。

## id 与锚点

- 章节、页面、页面元素共用一套 id 空间，全局唯一。
- 批注只通过 `targetId` 引用 id，**不绑定坐标**；元素移动或改文本后锚点仍有效。
- **删除锚点时同步删除批注**：编辑器删除元素 / 整页 / 章节时，锚定它的批注在同一次变更里一并移除，
  撤销时一起恢复。只有外部导入的旧规格才可能出现悬空锚点，导出时标记为 `orphan`
  （见 `references/annotation-rules.md`）。

## 目录（catalog）与素材目录

```
<项目根>/ae/spec/
  <YYYYMMDD>/<需求名>/          需求工作区（多期 / 多版本隔离）
    spec.json                   规格真源
    assets/                     上传的图片素材（POST /api/upload 写入）
    catalog/                    本期自定义组件（*.js，覆盖同名内置条目）
    dist/                       静态导出产物
    editor/                     编辑项目
```

- 内置目录：本技能 `assets/catalog/*.js`。
- 本期目录：`<工作区>/catalog/*.js`，用户加文件即扩充；同名 `id` 覆盖内置层。
- 缺失组件可用 `scripts/add-component.mjs --id <id> --label <名称>` 生成，或在编辑器组件库里点「＋ 新建自定义组件」。
- 契约与覆盖规则见 `references/catalog.md`。
