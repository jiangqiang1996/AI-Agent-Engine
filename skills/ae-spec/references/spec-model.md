# 规格模型：目录（JSON）+ 一章一份 Markdown

需求规格的内容真源只有两层，都落在 `<工作区> = ae/spec/<YYYYMMDD>/<需求名>/` 下：

| 路径 | 角色 |
|---|---|
| `spec.json` | **目录与结构**：`meta`、章节清单（`id / title / file / pageIds`）、`prototype`、`annotations` |
| `docs/<章节>.md` | **文档正文**：一个章节一个 Markdown 文件，唯一真源 |
| `assets/` | 图片素材；文档与原型都引用 `assets/ 目录`（工作区相对路径） |
| `catalog/` | 本期自定义组件模块（同名 id 覆盖内置层） |
| `dist/spec.html` | 构建产物：自包含只读快照（原型 + 正文 + 批注 + 图片） |
| `dist/spec.json` | 构建产物：与 `spec.json` 同构的目录，不含正文 |

每个需求工作区自带一份可运行编辑器 `<工作区>/.editor/`，它只服务所在工作区（父目录），不需要额外配置文件。

`dist/` 下的页面、目录、压缩包与设计图都只由构建 / 打包生成：**禁止直接修改**。发现产物有问题时，
改真源（`spec.json`、`docs/`、`assets/`、`catalog/`、编辑器模板）后重新 `npm run build` / `bundle`。

```jsonc
// spec.json —— 目录与结构（不内嵌正文）
{
  "meta": { "title": "商品中心需求规格", "version": "1.0.0", "author": "产品", "createdAt": "...", "updatedAt": "..." },
  "sections": [
    { "id": "sec-1", "title": "概述", "file": "docs/sec-1.md", "pageIds": ["page-list"] }
  ],
  "prototype": { "startPageId": "page-home", "pages": [ /* 见下 */ ] },
  "annotations": [ /* 见 references/annotation-rules.md */ ]
}
```

```md
<!-- docs/sec-1.md —— 本章正文（Markdown） -->
## 概述

正文…
```

规格分**三条互补的线**：文档写意图、规则、数据与验收；原型画布局、样式与交互形态；批注记录未决问题与改进建议。
文档章节可以独立存在（背景、术语、非功能、接口说明），也可以用 `pageIds` 关联对应原型页。

## 文档：章节正文（sections）

**正文真源是 `docs/<章节>.md`**；`spec.json` 里的章节条目只是目录：

| 字段 | 说明 |
|---|---|
| `id` | 章节 id（全局唯一，同时决定默认文件名） |
| `title` | 章节标题（大纲用） |
| `file` | 正文文件，相对工作区，如 `docs/sec-1.md`；缺省按 `id` 生成，读写两侧都保留该字段 |
| `pageIds` | 可选：对应的原型页 id 数组；不写表示独立需求章节 |

- 新增章节：写章节条目 + 新建对应 `.md`；改名只改 `title`，不移动文件。
- 删除章节：其 `.md` 被清理；**只清理「上一次被引用、本次不再被引用」的文件**，`docs/` 里手写但未登记的 Markdown 不会被误删，
  自动生成的文件名也会避开它们（`notes.md` 已存在时新章节写成 `notes-2.md`），不会覆盖手写内容。
- 保存时只有内容变化的 Markdown 才会重写，避免整批刷新文件时间戳。
- 手工编辑 `docs/*.md` 与在编辑器里改等价：下次读取即以文件内容为准。

Markdown 支持：标题、段落、无序/有序列表（含嵌套）、粗体/斜体/行内代码、围栏代码块、引用、分隔线、
表格、链接、图片、**Mermaid 图**。**不支持原始 HTML**（导出时统一转义）。图片用 `![说明](assets/<图片文件名>)`，
只允许工作区 `assets/` 下的相对路径与 `data:image/…`；外链、绝对路径、越出工作区或不受支持的图片类型一律视为不可用。

### Mermaid 图

用 ` ```mermaid ` 围栏写图，渲染结果是内联 SVG（不依赖 CDN、断网可用）：

| 图类型 | 支持范围 |
|---|---|
| `flowchart` / `graph` | `TD / TB / BT / LR / RL`；矩形 `[]`、圆角 `()`、菱形 `{}`、圆形 `(())`；带文字箭头 `-->|文字|`、`-- 文字 -->`、虚线 `-.->` |
| `sequenceDiagram` | `participant/actor ... as 名称`、`->>` / `-->>` 消息、`Note over/left of/right of` |
| `stateDiagram-v2` | `[*] --> 状态`、`状态 --> 状态: 事件` |
| `pie` | `pie title ...` + `"标签" : 数值` |

其它图类型（如 `gantt`、`classDiagram`）**保留源码并标注「暂不支持离线渲染」**，不会被静默丢弃。

### 文档 ↔ 原型页（`pageIds`，可选）

- `section.pageIds` 是文档与原型之间**唯一的关系真源**；不写就是独立需求描述，**不是缺陷**。
- `pageIds` 引用了不存在的页面 → `missing-page`（阻断）。
- 页面可以独立存在（纯原型/大屏），不要求被章节关联。
- 页面既无 `comp-rule` 规则标注、也无元素批注 → `page-without-rule`（提醒）。
- 编辑器里章节显示关联页面、页面显示「所属需求」，双方可互相跳转；导出页文档视图显示「对应原型」按钮。
- 文档批注**不再单独记关联页面**：跳转直接用章节的 `pageIds`。

## 互补原则（硬约束）

同一件事只写一遍：**文档写「为什么 / 是什么 / 规则 / 数据 / 验收」，原型写「长什么样 / 怎么交互」，批注写「还没定 / 有问题」。**

- 已关联原型页（`pageIds` 非空）的章节若出现视觉描述词，`checkConsistency` 会报 `doc-visual-overlap`（提醒，不阻断）。
- 原型没有 `comp-rule` 且没有元素批注 → `page-without-rule`（提醒「页面规则应该落在哪里」）。
- 确认是必要的视觉说明时，可把该章节改为独立章节（不关联页面）或把细节移进 `comp-rule`。

## 批注：单一锚点

- 每条批注只存 `targetId`（章节 / 页面 / 页面元素，id 空间全局唯一）。
- **作用域派生**：锚章节 → 文档视图；锚页面/元素 → 原型视图。
- **所属页面派生**：元素批注自动落到其所在页；页面批注就是该页；章节批注没有所属页面。
- 导出时附加只读字段 `targetKind` / `targetLabel` / `scope` / `pageId`（全部由 `targetId` 算出），不写回 `spec.json`。
- 字段与处理规则见 `references/annotation-rules.md`。

## 原型：多页面（prototype.pages）

```jsonc
{
  "id": "page-home",
  "name": "首页",
  "width": 1440,          // 页面分辨率（宽）
  "height": 900,          // 页面分辨率（高）
  "bg": "light",          // 页面底色：light|dark|blue|navy|slate|green|none 或任意 CSS 颜色（渐变可以，url() 不行）
  "theme": "light",       // 兜底主题：未设 bg 或 bg 是渐变时按此推导 'light' | 'dark'
  "present": "page",      // 呈现方式：page | modal | drawer-right | drawer-left
  "elements": [ /* 见下 */ ]
}
```

- `width/height` 即该页的**分辨率**。常用预设见 `assets/editor-template/src/constants.js` 的 `PAGE_PRESETS`：
  桌面 1440×900、数据大屏 1920×1080、平板 1024×768、手机 390×844、安卓 360×800；也可自定义。
- 用户指定移动端分辨率时，按移动端尺寸建页，并用**单列纵向**布局摆放元素。
- `bg` 决定这一页的**底色**，也决定**组件配色**：深底页上组件自动用深色面板与浅色文字。
- `present` 决定这一页被跳转进入时的形态：`page` 整页切换、`modal` 居中弹窗、
  `drawer-right` 右侧抽屉、`drawer-left` 左侧抽屉。弹窗与抽屉带遮罩、可动画进入，用 `link.type = "close"` 或返回关闭。

### 布局约定（元素不重叠）

页面是绝对坐标画布，元素框就是它的占位：**同页的文字元素必须互不重叠**，否则文字会互相遮挡。

- **带状分区**：先分横带（顶栏 / 工具条 / 内容 / 页脚），同带元素用同一个 `y` 和统一的行高；
  下一带的 `y` = 上一带元素的最大底边 + 间距（12–16px）。
- **尺寸按目录条目起算**：`w/h` 不小于条目默认 `size`；内容多时加大宽高或改 `props`，不要靠文字溢出。
- **左右分栏**：同一带里 `x` 从左到右累加（前一元素 `x + w + 间距`），不要凭感觉给坐标。
- **整页模板**：`screen-shell` / `screen-crud` / `screen-menu-*` 这类占满页面的骨架是**框架**，允许被内容元素叠放；
  内容放进它留出的内容区，不要压住导航与工具栏。
- **有意叠放**：角标、徽标、悬浮层等确实要叠在一起时，把它们放进**同一个 `groupId`**（组合）。
- **无文字装饰**（分割线、箭头、纯图形、整页背景图）只做底衬，不参与重叠判定。

`checkRender` 会把同页文字元素的重叠报为 `element-overlap`（阻断构建），
信息里带两个元素 id、部件名与重叠尺寸，按提示挪开或组合即可。

### 按钮交互：一个 `link` 覆盖全部形态

模型只用一个 `link` 表达：**跳转目标页 + 目标页自身的 `present`** 决定是换页、弹窗还是抽屉。

```jsonc
{ "link": { "type": "page", "pageId": "page-user-add" } }   // 目标页 present=modal → 打开弹窗
{ "link": { "type": "page", "pageId": "page-user-detail" } }// 目标页 present=drawer-right → 打开抽屉
{ "link": { "type": "close" } }                             // 关闭当前弹层
```

组件内的每个按钮还能单独挂**热区**（`element.hotspots`），让「表格行操作」「卡片上的按钮」各自跳不同页：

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

**目录部件（`kind: "catalog"`）**，`catalogId` 指向条目 `id`：

```jsonc
{
  "id": "el-1",
  "kind": "catalog",
  "catalogId": "comp-button",
  "name": "提交按钮",                                     // 可选：图层显示名
  "x": 40, "y": 40, "w": 120, "h": 40,
  "props": { "text": "进入详情", "tone": "primary" },
  "link": { "type": "page", "pageId": "page-detail", "transition": "slide-left" }, // 可选：点击跳转
  "groupId": "grp-abc",                                  // 可选：同一组合的元素共享一个 groupId
  "hidden": false,                                       // 可选：隐藏（画布与导出都不渲染）
  "locked": false,                                       // 可选：锁定（画布上不可拖动 / 缩放 / 删除）
  "textStyles": {                                        // 可选：按 data-prop 覆盖文字样式
    "text": { "fs": 18, "color": "#ffffff", "weight": "600" }
  }
}
```

- 元素不再带冗余的 `type` 字段：`kind + catalogId` 已足够。
- `name`：可选的图层显示名（图层面板双击改名）；不写时按目录条目名显示。
- `hidden`：隐藏元素不参与画布渲染、框选、检查与导出（`spec.html` 与 `prototype-html` 都不出现）。
- `locked`：锁定元素在画布上不可拖动、缩放、微调、框选或删除；只能从图层面板选中并解锁。
  这两个字段只影响编辑体验与是否导出，不影响锚点 id。
- `groupId`：同一页里 `groupId` 相同的元素点击任一成员即选中整组，可整体复制 / 移动 / 微调 / 删除；
  粘贴时成员 id 与 groupId 都会换新。导出页不渲染分组框，只按原坐标绘制。
  同一 `groupId` 也是**有意叠放**的声明：角标、徽标、覆盖层等组合件不会被重叠检查拦截。
- `textStyles`：按 `data-prop` 键覆盖文字样式（`fs` 6–300、`color`、`weight`），画布与导出共用同一份实现；
  非法值会被丢弃。
- `props` 是条目 `defaultProps` 的深拷贝，结构由条目自身的 `propSchema` 描述。
- 条目清单用 `node scripts/spec.mjs catalog` 打印；扩展方式见 `references/catalog.md`。

**图片（`kind: "image"`）**：

```jsonc
{ "id": "el-9", "kind": "image", "x": 120, "y": 120, "w": 260, "h": 180,
  "src": "assets/<文件名>.png", "alt": "Logo", "fit": "cover", "style": { "radius": 8 } }
```

- `src` 支持：**工作区 `assets/` 下的相对路径**与 `data:image/…` URL。外链、绝对路径、越出工作区、非 `assets/` 目录与不受支持的图片类型都会在检查阶段报错。
- `fit`：`cover` 或 `contain`；静态导出会把本地图片**内联为 data URL**。

### 跳转交互（element.link）

| `link.type` | 字段 | 语义 |
|---|---|---|
| `page` | `pageId` | 跳转到指定页面（目标页 `present` 为 modal/drawer 时作为弹层打开） |
| `back` | — | 返回访问栈上一页（无上一页时回到起始页） |
| `close` | — | 关闭当前弹层 |

`link.transition` 是可选转场动画（只对 `page` 生效）：`dissolve`（淡入淡出）、
`slide-left` / `slide-right` / `slide-up` / `slide-down`（按方向滑入）、`smart-animate`（缩放淡入）。
不写即即时切换；导出运行时在进入目标页时播放一次，预览与 `spec.html` 行为一致。

页面间有访问栈：非弹层页面跳转重置栈为 `[目标页]`，弹层页面入栈叠加；`back`/`close` 出栈。
`prototype.startPageId` 是预览与导出页面的起始页。

### 按钮级交互（element.hotspots）

坐标相对元素框；`link` 结构与 `element.link` 相同；无 `link` 时热区只作标注。
编辑器的「按钮 / 热区交互」可逐个增删热区，并对带 `items` 数组的组件一键生成每项热区。
导出页把热区渲染为透明可点击区域；热区盖住的内容若自身声明了跳转
（`data-goto` / `data-link`，如后台外壳菜单项），以内容为准，避免坐标随字号漂移后跳错页。
`checkRender` 会拦截越界热区与悬空跳转目标。

### 组件内控件（data-ctrl）

组件渲染结果里的菜单项、按钮、页签、分页、树节点、折叠头、下拉选项等可交互子部件，
统一带语义标记（由目录的 `ctrl()` 辅助函数生成）：

```html
<div data-ctrl="menu" data-label="用户管理" data-act="toggle" data-toggle="group"
     data-toggle-group="menu" data-active="true">…</div>
```

| 属性 | 说明 |
|---|---|
| `data-ctrl` | 控件类型：`menu` / `tab` / `button` / `link` / `tree` / `accordion` / `pager` / `dot` / `camera` … |
| `data-label` | 控件文字（不受图标影响），用于页面名匹配与提示文案 |
| `data-act` | `nav`（默认，需要目标）/ `toggle`（本地切换）/ `local`（仅反馈）/ `step` / `hide` / `fullscreen` |
| `data-toggle` | `group`（同组互斥）或 `open`（展开 / 收起） |
| `data-toggle-group` / `data-panel` | 互斥分组名 / 受控面板 id（面板用 `data-ctrl-panel` 标记） |
| `data-goto` / `data-link` | 显式目标（通常来自组件的 `page` / `link` 属性） |

接线发生在构建期（编辑器预览与 `npm run build` 同一条链），**这是给控件接线的优先级**：
**显式 `data-goto` / `data-link` > 元素自身 `link` > 同名热区的 `link` > 页面名 > 通用动作**。
运行时点击另有就近规则：指针下最内层的显式交互优先（控件 / 热区 > 元素自身 `link`），都没有目标时才落到页面名匹配或「还没有配置跳转」提示。

- 页面名匹配忽略空白 / 大小写 / 末尾「页」与括号说明；「用户管理」可命中「用户管理页」，
  「新增」同时命中「新增用户」「新增角色」时视为歧义，不跳。
- 通用动作：`返回 / 关闭 / 取消 / 确定 / 保存` 等按上下文映射为返回或关闭；
  搜索 / 重置 / 刷新等做本地反馈；弹层里的确定 / 取消默认关闭弹层。
- 导出运行时给每个控件补 `role="button"`、`tabindex`、悬停与键盘（Enter / 空格）响应；
  页签 / 菜单 / 分页互斥时交换选中态样式，折叠与下拉切换受控面板，步进器增减数值。
- 没有任何目标的控件点击后显示「「X」还没有配置跳转」提示；`npm run check` 会把这类控件
  列为**交互提醒**（不阻断），补齐页面或 `link` 后消失。

## 检查（checkRender + checkConsistency）

`checkRender` 对全部原型页面逐元素检查：目录元素可渲染且非空、无未知 `catalogId`、
元素 `kind` 只能是 `catalog` / `image`（否则 `unknown-kind`）、页面分辨率必须为正数（`invalid-page-size`）、
元素与热区尺寸必须为正（`invalid-element-size` / `invalid-hotspot-size`）、图片有 src、
元素与热区未越出页面分辨率、`link` / 热区 `link` 配置完整且 `pageId` 指向的页面存在（`invalid-link` / `invalid-hotspot-link` / `dangling-link`）、
渲染结果不含脚本、内联事件或外部资源（`unsafe-render`）、
同页文字元素互不重叠（`element-overlap`，框架 / 无文字装饰 / 同组叠放除外）。
隐藏元素不渲染、不导出，也不参与这些检查与图片素材校验。
它同时返回**交互提醒**（`control-without-target`）：控件已能点击、但既没有跳转目标也没有本地切换时提示补齐，不阻断构建。
控件自带的显式目标如果指向不存在的页面或无法识别的 link，则报 `control-dangling-target`（阻断）。

`checkConsistency` 检查文档 / 原型 / 批注之间的关系：

| 类型 | 说明 | 是否阻断 |
|---|---|---|
| `missing-id` | 章节 / 页面 / 元素缺少 id | 是 |
| `duplicate-id` | 同一个 id 出现在多个锚点上（含章节与页面撞名） | 是 |
| `duplicate-section-file` | 两个章节共用同一份正文文件 | 是 |
| `missing-page` | 章节 `pageIds` 指向不存在的页面 | 是 |
| `missing-start-page` | `prototype.startPageId` 指向不存在的页面 | 是 |
| `missing-annotation-target` | 批注 `targetId` 不存在 | 是 |
| `invalid-annotation` | 批注字段非法：缺 id、id 重复、枚举值未知、回复不是数组或回复缺少唯一 id / 正文 | 是 |
| `invalid-present` | 页面 `present` 不是 `page / modal / drawer-right / drawer-left` 之一 | 是 |
| `invalid-spec` | `sections` / `annotations` / `prototype.pages` 等顶层结构类型错误 | 是 |
| `invalid-page-bg` | 页面底色含 `url()` / 脚本 / 声明块逃逸等不安全写法 | 是 |
| `page-without-rule` | 页面既没有可见的 `comp-rule` 也没有元素批注 | 否（提醒） |
| `duplicate-page-name` | 页面名按接线规则归一化后重复，按名接线会产生歧义 | 否（提醒） |
| `doc-visual-overlap` | 已关联原型的章节重复描述视觉细节 | 否（提醒） |

`npm run check` 与 `npm run build` 都先跑这套检查；**有阻断项时 build 不写任何产物**。
除一致性外，`check` 还会在「文档正文文件缺失」「图片缺失 / 越界」或「`spec.json` 不存在」时阻断：
`docs/*.md` 是唯一真源，文件丢失不能静默当成空章节；没有目录也不能拿空骨架当交付。
编辑器仍可用空骨架打开一个还没有 `spec.json` 的工作区，并在首次保存时创建目录。

## id 与锚点

- 章节、页面、页面元素共用一套 id 空间，全局唯一。
- 批注只通过 `targetId` 引用 id，**不绑定坐标**；元素移动或改文本后锚点仍有效。
- **删除锚点时同步删除批注**：编辑器删除元素 / 整页 / 章节时，锚定它的批注在同一次变更里一并移除，
  撤销时一起恢复。手工改坏 `spec.json` 产生的悬空锚点会被 `check` 报为阻断项。

## 目录（catalog）与工作区结构

```
<项目根>/
  ae/spec/
    <YYYYMMDD>/<需求名>/
      .editor/                  需求级编辑器：lib/ + catalog/ + src/ + tools/
      spec.json                 目录与结构
      docs/                     文档正文：一章一份 Markdown（唯一真源）
      assets/                   图片素材（src 为工作区相对路径）
      catalog/                  本期自定义组件（*.js，覆盖同名内置条目）
      dist/
        spec.html               自包含只读页面
        spec.json               导出目录
        <标题>-<日期>.zip        交付包（按需）
        prototype-html/         多页面 HTML 原型工程（每页一份 HTML + 公共 CSS/JS + 素材）
```

- 内置目录：编辑器模板 `assets/editor-template/catalog/*.js`，随 `<工作区>/.editor/` 一起分发。
- 本期目录：`<工作区>/catalog/*.js`，加文件即扩充；同名 `id` 覆盖内置层。
- 新增组件：`node scripts/spec.mjs component --id <id> --label <名称> --date … --name …`，
  或在编辑器组件库底部展开「＋ 新建自定义组件」内联表单。
- 契约与覆盖规则见 `references/catalog.md`。

## 原型工程导出（prototype-html）

`npm run prototype` / `node scripts/spec.mjs prototype` 把原型导出为**可双击打开的多页面 HTML 工程**：

- 每个原型页一份 `pages/<id>.html`；每份文档内联当前页 + 全部叠加页，整页跳转是真实文件跳转。
- 页面全屏、只保留页面本身：不带原型查看器的页签 / 返回 / 重置栏。
- 公共资源分文件：`assets/css/*.css`、`assets/js/{pages,runtime,main}.js`、`dist/prototype-html/assets/images/`。
- 条目提供 `interactive()` 时输出真实原生控件（输入框、下拉、按钮等），否则沿用视觉快照。
- 经典脚本（非 ES module），因此 `file://` 双击即可运行，不需要构建或本地服务。
- 运行时与 `spec.html` 共用同一个函数源，只多一个可选的 `adapter`（文档外跳转 / 空历史返回）。
- 只导出原型：文档正文与批注仍在 `spec.html` / 交付包里。

工程结构、二次开发方式与已知边界见 `references/prototype-export.md`。
