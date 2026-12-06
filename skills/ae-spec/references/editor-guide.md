# 编辑器使用指南（Vue 3 设计画布）

编辑态是每个需求工作区自带的**可运行 npm 项目** `<工作区>/.editor/`：
Vue 3 + Vite + 自建 DOM 设计画布。每个需求一份，新需求从上一个需求继承，工作区就是编辑器的父目录。

## 初始化与启动

```bash
# 在项目根执行：创建（必要时）目标工作区，并在其中安装编辑器
node <技能目录>/scripts/spec.mjs editor --date 20251128 --name system-mgmt-v1

cd ae/spec/20251128/system-mgmt-v1/.editor
npm install       # 首次或 --force 重新播种后
npm run dev       # http://127.0.0.1:5173
```

| 命令（在 `.editor/` 下） | 作用 |
|---|---|
| `npm run dev` | 启动 Vite 编辑服务并打开浏览器 |
| `npm run check` | 只读检查：渲染自检 + 一致性 + 素材；不写任何文件 |
| `npm run build` | 检查通过后生成 `<工作区>/dist/spec.html` + `spec.json`；失败不写产物 |

新需求继承上一需求：再次运行 `spec.mjs editor --date <新日期> --name <新需求名>` 时，若新工作区还没有编辑器，
默认复制最近一个需求工作区的 `.editor/`（保留上一期的二次开发成果），再在新副本里继续改；旧需求不受影响。
`--from <date>/<需求名>` 可指定继承来源，`--force` 丢弃当前副本重新播种。
复制会跳过 `node_modules/`、`dist/`、`.vite/`，到新目录重新 `npm install` 即可。

## 编辑器目录结构

| 路径 | 作用 |
|---|---|
| `package.json` | 依赖 Vue 3 / Vite / Vue 插件；含 dev / build / check 三个脚本 |
| `vite.config.js` | Vue 插件 + 本地 API 中间件 |
| `lib/` | 零依赖运行库：`model` 模型与目录、`docs` 文档存储、`paths` 工作区、`check` / `build` / `bundle` / `prototype-project`、`static` 导出页、`scaffold` 组件脚手架、`zip` 打包、`editor` 安装 |
| `catalog/` | 内置组件 / 图表模块（随编辑器分发） |
| `src/` | Vue 应用与纯逻辑模块（下表） |
| `tools/` | `context.mjs`（工作区定位）、`build.mjs` / `check.mjs`（CLI 转发） |

> 编辑器没有额外配置文件：工作区就是 `.editor/` 的父目录，`date` / `name` 全部从路径推导。

| 源文件 | 职责 |
|---|---|
| `src/App.vue` | 根组件：原型 / 文档两种视图，页面、选择、剪贴板、批注与快捷键分发 |
| `src/components/ToolBar.vue` | 顶部两行：视图切换 + 页面页签（仅原型视图）+ 按视图分流的操作 |
| `src/components/DocumentPanel.vue` | 章节大纲 + Markdown 编辑/预览 + 章节与原型页关联 |
| `src/components/AnnotationPanel.vue` | 批注面板：新建、改分类/严重度/状态、回复、删除 |
| `src/components/CatalogPanel.vue` | 组件库：分组、折叠、搜索、拖拽源、上传、内联新建组件表单 |
| `src/components/CanvasStage.vue` | 画布：缩放容器、页面舞台、框选、参考线、平移、Ctrl+滚轮缩放、拖放接收 |
| `src/components/CanvasElement.vue` | 单元素：真实 DOM 渲染、就地改字、热区、8 向缩放手柄、组合标记 |
| `src/components/PropertyPanel.vue` | 属性：快捷操作、文字样式、交互、热区、几何、对齐、层叠、组合 |
| `src/components/LayerList.vue` | 图层列表：按层叠顺序列出当前页元素 |
| `src/components/ContextMenu.vue` / `ShortcutHelp.vue` | 右键菜单 / 快捷键帮助（与工具栏共用动作表） |
| `src/components/PreviewOverlay.vue` | 导出预览浮层：iframe 展示与交付页同源的只读页，可交互、可刷新 |
| `src/composables/useSpec.js` | 规格状态、撤销历史与实时保存 |
| `src/composables/useCanvasInteraction.js` | 多选/组合整体拖动、8 向手柄缩放、吸附参考线、适应窗口 |
| `src/composables/useExport.js` | 交付包 / 原型工程 / PNG / SVG 导出 |
| `src/composables/usePreview.js` | 用当前内存内容请求导出预览（不写产物，从当前页起步） |
| `src/prototype-runtime.js` | 导出页运行时（跳转 / 弹层 / 视图切换 / 批注过滤 / 全屏），构建期内联 |
| `src/markdown.js` | Markdown + Mermaid 渲染器（编辑预览与静态导出共用） |
| `src/render.js` | 目录部件 → DOM 片段、文字样式覆盖（与静态导出同一契约） |
| `src/document.js` / `src/constants.js` / `src/model.js` | 文档模板与字数、页面预设、点路径与下载 |
| `src/history.js` / `selection.js` / `grouping.js` / `clipboard.js` / `geometry.js` / `snapping.js` / `shortcuts.js` / `catalog-layout.js` / `annotations.js` / `export-image.js` | 撤销、选择、组合、剪贴板与排列、几何、吸附、快捷键、组件库分组、批注清理、设计图 |
| `src/styles.css` | 编辑器界面样式 |

> 技术栈是 **Vue 3 单文件组件 + 组合式 API**，不用第三方画布 SDK。
> 新增能力时按层落位：状态进 `composables/`，界面进 `components/`，预设进 `constants.js`，不堆进 `App.vue`。

## 本地 API 路由

| 路由 | 作用 |
|---|---|
| `GET /api/load` | 读取 `spec.json` 目录 + `docs/*.md` 正文，合成可编辑规格（不存在时返回空骨架） |
| `POST /api/save` | 接收规格 JSON，按章拆分写入 `docs/*.md` 并原子写 `spec.json` |
| `GET /api/catalog` | 内置 + 本期目录条目元数据（含模块 URL） |
| `GET /catalog/<layer>/<file>` | 目录模块源码，供浏览器动态 `import()` |
| `POST /api/upload` | 上传图片，写入 `<工作区>/assets/`，返回 `{ src: "assets/…", url }` |
| `GET /api/asset/<name>` | 回传工作区 `assets/` 下的图片 |
| `POST /api/component` | 在 `<工作区>/catalog/` 生成自定义组件模块 |
| `GET /api/export-bundle` | 构建并直接返回交付压缩包 |
| `POST /api/preview` | 用请求体里的规格渲染只读页并返回 HTML（图片内联，不写任何产物） |

> 构建与渲染自检走 CLI（`npm run check` / `npm run build`），编辑器不提供「验收」按钮，避免同一能力两个入口。
> 所有文件读写都做工作区内包含校验，不暴露任意项目文件。

## 编辑界面

### 顶部栏

- **第一行**：品牌、**原型 / 文档**视图切换、（原型视图）页面页签、状态。
  页面页签横向滚动不换行；「＋ 页面」新增 1440×900 页面。
- **第二行**（原型视图）：撤销 / 重做、组合 / 取消组合、复制 / 剪切 / 粘贴、复制页面 / 粘贴页面、
  呈现方式、底色与取色器、分辨率、缩放（− / 百分比 / ＋ / 适应）、快捷键、保存、预览导出、导出交付包 / 导出原型工程 / PNG / SVG。
- **第二行**（文档视图）：撤销 / 重做、快捷键、保存、预览导出、导出交付包。
  页面页签、呈现、底色、分辨率与画布操作在文档视图**不出现**——它们对文档没有作用对象。
- **呈现**：下拉选择当前页的呈现方式——整页 / 居中弹窗 / 右侧抽屉 / 左侧抽屉。
- **底色**：下拉选预设（白色 / 深色 / 科技蓝 / 藏青 / 石板灰 / 护眼绿 / 透明），旁边取色器可设任意颜色；
  页面底色决定所有组件配色。

### 组件库（左侧）

- 按**类型分组**列出部件与图表，组头可折叠、可一键展开收起，顶部搜索框按名称 / id / 分组过滤。
- **拖拽到画布**按落点坐标创建元素，点击则添加到画布中心（自动避开已有元素）。
- 「＋ 上传图片」把本地图片写入 `<工作区>/assets/` 并作为图片元素落画布。
- 「＋ 新建自定义组件」展开内联表单（id + 显示名），生成到 `<工作区>/catalog/` 后自动刷新组件库。

### 画布（中间）

| 操作 | 手势 |
|---|---|
| 添加 | 从左侧组件库拖入，或点击组件加到画布中心 |
| 选中 | 单击元素（点组合任一成员会选中整组） |
| 加选 / 减选 | `Shift` + 单击元素或在图层列表里 Shift + 点击 |
| 框选 | 在画布空白处按住左键拖拽 |
| 进入组合 | 双击组合内的元素，只选中该子元素；`Esc` 回到整组 |
| 移动 | 拖动元素；多选或组合时整组一起移动 |
| 复制并移动 | `Alt` + 拖拽 |
| 缩放 | 拖动选中元素四周的 8 个手柄；按住 `Shift` 等比 |
| 微调位置 | `方向键`；`Shift` + 方向键 一次 10px |
| 平移画布 | 按住 `空格` 拖动，或按住鼠标中键拖动 |
| 缩放画布 | `Ctrl/⌘` + 滚轮（以指针为中心），或工具栏 − / % / ＋ / 适应 |
| 就地改字 | 单击 / 双击带虚线框的文字，`Enter` 提交、`Esc` 撤销 |
| 改字号 / 颜色 | 选中文字后，右侧「文字」区改字号、颜色、字重；「恢复默认」清除覆盖 |
| 删除 | `Delete` / `Backspace`，或右侧「删除选中元素」 |

> 目录模块用 `field()` 输出 `<span class="cfield" data-prop="...">`，编辑器把它变成 `contentEditable`；
> 提交时按点路径写回元素 `props`，静态导出页中它仍是普通文本。
> 文字样式记在元素的 `textStyles[data-prop]` 上，画布与导出页用同一份实现渲染。

### 快捷键

| 快捷键 | 作用 |
|---|---|
| `Ctrl/⌘ + Z` | 撤销（连续输入、连续拖拽合并成一步） |
| `Ctrl/⌘ + Shift + Z` / `Ctrl + Y` | 重做 |
| `Ctrl/⌘ + C` / `X` / `V` | 复制 / 剪切 / 粘贴（组合整体复制） |
| `Ctrl/⌘ + D` | 原地再复制一份 |
| `Ctrl/⌘ + G` | 把选中元素组合成一个整体 |
| `Ctrl/⌘ + Shift + G` | 取消组合 |
| `Ctrl/⌘ + Shift + C` / `V` | 复制整页 / 粘贴为新页 |
| `Ctrl/⌘ + A` | 选中当前页全部元素 |
| `Tab` / `Shift + Tab` | 按层叠顺序轮换选中 |
| `Ctrl/⌘ + S` | 立即保存 |
| `Ctrl/⌘ + +` / `-` / `0` / `1` | 放大 / 缩小 / 适应窗口 / 100% |
| `Delete` / `Backspace` | 删除选中元素 |
| `Esc` | 退出当前编辑 / 收起提示 / 取消选择 |

> 在输入框或就地改字时，除保存与缩放外的快捷键交给输入框本身处理。
> 「⌨ 快捷键」按钮可随时查看这份对照表。

### 文档视图（需求正文）

- 左侧章节大纲，右侧 Markdown 正文；支持「编辑 / 分栏 / 预览」三种模式。
- **一个章节一个 `docs/<章节>.md`**：在编辑器里改、直接编辑 Markdown 文件都等价；保存时自动拆分。
- 可新增 / 删除章节；顶部「插入」可选用户故事 / 验收标准 / 接口 / 数据模型 / 表格 / 图片 / Mermaid 图 / 分隔线模板。
- 每个章节可**按需**关联多个原型页：点页面名跳到原型视图；原型页右侧「所属需求」反向跳回。
- 章节上的 ◆N 表示该章节有 N 条文档批注。
- **互补提醒**：已关联原型页的章节若写了视觉细节，标题下方出现黄色提示。

### 批注

- 批注只记一个锚点 id，**不用手填作用域**：
  - 文档视图「文档批注」抽屉 → 锚定当前章节；
  - 原型视图右侧「批注」页签 → 锚定当前选中元素（未选中时锚定当前页面）。
- 可改分类（问题 / 建议 / 待确认 / 待办）、严重度、状态，支持回复与删除。
- 删除锚点（元素 / 页面 / 章节）时批注同步删除，撤销后一起恢复。

### 属性面板（右侧）

- 顶部是**图层列表**：按层叠顺序（顶层在前）列出当前页元素，被遮住的元素也能从列表里点选。
- 按 `propSchema` 生成 `text / number / color / select / boolean / json` 控件，键支持点路径。
- 图表在「数据 JSON」里改数据、「色板 JSON」改配色，画布即时重绘。
- 「交互」设置点击行为：无 / 跳转到某页 / 返回上一页 / 关闭弹层；对应 `element.link`。
- 「按钮 / 热区交互」可逐个增删热区，带 `items` 的组件可一键生成每项热区。
- 「文字」区可改内容、字号、颜色、字重，「恢复默认」清除覆盖。
- 「对齐到页面」「层叠顺序」「组合」在多选时同样可用。

### 页面规则标注

在组件库里选 `comp-rule`，用文字写明该页必要规则
（交互 / 校验与约束 / 状态与空态 / 权限与数据口径），放在对应元素旁。

### 图片素材

- 上传写入 `<工作区>/assets/`，`src` 记为 `assets/<文件名>`（工作区相对路径）。
- 属性面板可改 `alt` 与填充方式；静态导出会把本地图片内联为 data URL，导出页无外部请求。

## 实时保存

编辑停止约 600ms 触发保存：编辑器把当前规格（页面元素含 `x/y/w/h/props/link`、章节正文含 Markdown）
`POST /api/save`，服务端按章写入 `docs/*.md` 并原子写 `spec.json` 目录。
只有内容变化的 Markdown 会被重写；顶部状态栏显示保存时间，「保存」按钮立即写盘。

## 导出

- **预览导出**（顶部栏按钮）：用当前内存里的规格调用 `POST /api/preview`，在同一套渲染链上生成只读页并显示在浮层 iframe 里。
  不写 `dist/`、不需要保存，从正在编辑的页面起步；编辑后点「刷新」重新生成。
  预览里就是交付页的真实交互：原型内跳转 / 弹窗 / 抽屉 / 返回 / 关闭 / 全屏都能直接点。
  浮层里的「导出 zip」会先落盘当前内容，再打成交付包（`spec.html` + `spec.json` + `docs/` + `assets/` + `catalog/`），
  与工具栏「导出交付包」走同一条打包链路。
- **原型内按名跳转**：没有配置显式交互的文字，只要整段文字与某个页面名完全一致（忽略空白与大小写），
  点击就会跳到对应页面——左侧菜单「用户管理」可直达「用户管理」页。
  点击优先级：组件自身声明的跳转（如后台外壳菜单项的 `page`）> 热区 > 按名匹配。
  热区若随字号 / 行高错位盖到了别的行上，以它下面真正压着的语义目标为准；
  若整段热区落在文字之间的空隙里，则按点击处真正压着的文字找回同名标签的热区；普通热区照常生效。
- **组件内控件全部可点**：菜单项、按钮、页签、分页、树节点、折叠头、下拉选项等由目录用 `data-ctrl` 标记，
  导出页统一绑定点击、键盘与本地状态；有目标就跳转，页签 / 折叠 / 下拉 / 分页 / 步进做本地切换，
  没目标时给出「还没有配置跳转」提示，不会出现点了没反应的按钮。
  工具条、外壳菜单等 `items` 支持给每项写 `page` / `link`；与页面名一致时构建期也会自动接线。
- `npm run check` 只读检查：渲染、跳转、越界、素材、坏引用、页面缺规则与互补性提醒；阻断项以非零码退出。
- `npm run build` 先跑同一套检查，**通过后**产出 `dist/spec.html`（自包含只读页）与 `dist/spec.json`；
  检查不通过时不写任何文件。**`dist/` 下的页面、目录、压缩包与设计图都是构建产物，禁止直接修改**：
  要改就改真源再重新构建 / 打包。
- 画布「**导出交付包**」下载 zip（`spec.html` + `spec.json` + `docs/` + `assets/` + `catalog/` + `README.md`），
  对应 `GET /api/export-bundle`；命令行等价入口在项目根执行
  `node scripts/spec.mjs bundle --date <date> --name <name>`。
- 画布「导出 PNG / SVG」把**当前页面**按页面分辨率导出为设计图：保留页面字体、元素的绝对定位与内层铺满等画布基础样式，
  清掉选中框 / 热区 / 手柄 / 参考线等编辑器装饰，图片内联为 data URL，独立打开或转 PNG 都不丢样式。
- 画布「**导出原型工程**」下载 zip：可双击打开的多页面 HTML 工程（`index.html` + `pages/*.html` + 公共 `assets/css|js|images`），
  对应 `GET /api/export-prototype`；命令行等价入口
  `node scripts/spec.mjs prototype --date <date> --name <name>`，工作区内写到 `dist/prototype-html/`。
  工程结构与二次开发方式见 `references/prototype-export.md`。
- 导出页的章节大纲只在**文档视图**出现；原型视图只有画布与批注。右侧批注清单跟随视图与当前页过滤，
  批注计数按视图**独立统计**（原型视图只算原型批注，文档视图只算文档批注）。
- 文档视图的大纲跟随滚动高亮当前章节；点击批注卡片跳到锚点：章节批注定位到章节标题并描边，
  元素批注切到所在原型页并高亮元素。

规格结构见 `references/spec-model.md`，目录契约见 `references/catalog.md`，批注规则见 `references/annotation-rules.md`，
多页面原型工程见 `references/prototype-export.md`。

## 自测（技能自身质量）

技能仓库带两层测试，改动后用仓库根目录的 `npm run check` 全跑：

| 层 | 位置 | 覆盖 |
|---|---|---|
| 单元/契约 | `tests/*.test.mjs` | 模型、文档存储、检查、导出、目录契约、命名一致性、编辑器组件结构 |
| E2E | `tests/e2e/*.test.mjs` | 真实浏览器驱动导出页（跳转/弹层/抽屉/下钻/热区/视图切换/移动端适配/离线）+ 真实启动 Vue 编辑器操作画布 |

E2E 依赖本机 Chromium 与 npm；缺失时用例会**显式 skip 并说明原因**，不会假装通过。
单跑某组：

```bash
node --test skills/ae-spec/tests/e2e/export.test.mjs   # 导出页交互
node --test skills/ae-spec/tests/e2e/editor.test.mjs    # 编辑器真实操作（含 npm install）
```
