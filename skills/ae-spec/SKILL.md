---
name: ae-spec
description: 把需求、追问结论或粗略描述变成可在浏览器实时编辑的需求规格：文档一章一份 Markdown（目录存 spec.json），Vue 3 设计画布拖拽组件、就地改字、多页面原型与跳转、规则标注与批注，导出可双击离线打开的自包含 HTML、多页面 HTML 原型工程与 PNG/SVG 设计图。适用于：需求规格、需求文档、需求画布、可编辑需求页、原型画布、多页面原型、页面跳转、交互原型、拖拽组件、就地编辑、移动端/大屏分辨率、图表、页面规则标注、页面批注、批注闭环、spec.json、Markdown 文档、Mermaid 图、导出 HTML、导出 PNG/SVG、导出原型工程、多页面 HTML 原型工程。触发词：requirement spec、spec document、spec canvas、multi-page prototype、page navigation、editable requirement page、drag and drop components、inline text editing、interactive HTML prototype、prototype project export、Markdown documents、Mermaid diagram、design image export、npm run dev。
compatibility: 需要 Node.js 20+ 与 npm 10+：每个需求工作区自带一份可运行的 npm 项目（Vue 3 + Vite + 自建 DOM 设计画布）；检查、构建、打包脚本只用 Node 标准库、零外部依赖；导出的 spec.html 与多页面原型工程都自包含，双击即可离线打开。
metadata:
  author: ae-skills
  version: 3.3.0
  ae-group: 需求与设计
---

# 需求规格（Markdown 文档 + Vue 3 设计画布 + 自包含 HTML）

## 角色

把「一段需求 / 追问结论 / 粗略描述」变成**可在浏览器里实时编辑的需求规格**：

- 内容产物只有四类：**目录 `spec.json`**、**一章一份的 `docs/*.md`**、**工作区素材 `assets/`**、**本期组件 `catalog/`**。
- 编辑能力是**需求级工具** `<工作区>/.editor/`：每个需求自带一份可运行的编辑器，新需求默认从上一个需求复制并继续二次开发，互不影响。
- 交付物是**自包含只读页 `dist/spec.html`**（双击即开）与可再编辑的 `spec.json + docs/ + assets/ + catalog/` 压缩包。
- 设计图是当前页面的 PNG / SVG。

**三种内容的互补原则**：

| 产物 | 写什么 | 不写什么 |
|---|---|---|
| 文档 `docs/*.md` | 背景、范围、业务规则、数据口径、权限、接口契约、验收标准、例外流程 | 字号 / 颜色 / 宽高 / 间距 / 对齐 / 摆放等原型已呈现的视觉细节 |
| 原型 `prototype.pages` | 布局、样式、组件构成、页面跳转、弹窗/抽屉形态、空态与状态；页内规则用 `comp-rule` | 大段业务正文、验收清单 |
| 批注 `annotations` | 未决问题、分歧、缺陷、改进建议、待确认项与结论 | 重抄文档原文、重复描述界面细节 |

能力范围：**产出并维护需求规格**（Markdown 文档 + 可视化编辑 + 批注 + 组件/图表目录 + 多页面原型与跳转 + 组件内菜单/按钮语义交互 + 页面规则标注 + Mermaid 图 + 分辨率/移动端界面 + 图片素材 + 一致性检查 + 自包含 HTML / PNG / SVG 导出），不实现页面/接口，不执行测试，不做部署。

## 何时使用

- 用户给出一段需求文字、会议结论或粗略功能描述，需要沉淀成可视化、可继续编辑的需求规格。
- 需要用预制组件（表单 / 数据展示 / 导航布局 / 大屏装饰）与图表搭**多页面交互原型**或数据大屏。
- 需要**拖拽组件、移动、8 向手柄缩放、双击文字就地改写**，以及框选 / Shift 加选 / 组合 / 复制粘贴 / 撤销重做。
- 需要**页面之间跳转**（换页 / 返回 / 打开与关闭弹层），且原型里的菜单、页签、按钮都能点、都有响应。
- 需要在**页面上用文字标注必要规则**，或落批注并按严重度跟踪到闭环。
- 需要**按分辨率绘制界面**（移动端 / 平板 / 桌面 / 大屏），上传本地图片作素材。
- 需要把文档按章存成独立 Markdown，配 JSON 目录，并在文档里画 Mermaid 图。
- 需要导出**可双击离线打开的 HTML** 与当前页面的 PNG / SVG 设计图。

## 何时不使用

- 纯追问、逐层澄清决策边界，而不产出规格 → 属于需求追问范畴。
- 实现前端页面或组件、修复前端样式与交互 → 属于前端实施范畴。
- 实现后端接口、数据层、业务逻辑 → 属于后端实施范畴。
- 编写或执行单元 / 集成 / 端到端测试 → 属于测试范畴。
- 部署上线、服务器运维、演示文稿制作 → 属于各自的运维 / 文档范畴。

## 产物结构

```
<项目根>/
  ae/spec/
    <YYYYMMDD>/<需求名>/
      .editor/                      需求级编辑器（可运行；从上一需求继承，独立演进）
      spec.json                     目录：meta + 章节清单 + 原型 + 批注（不内嵌正文）
      docs/<章节>.md                文档正文真源，一章一份
      assets/                       图片素材（文档与原型都用工作区相对路径引用）
      catalog/*.js                  本期自定义组件（同名 id 覆盖内置层）
      dist/spec.html                自包含只读页（原型 + 文档 + 批注 + 图片全部内嵌）
      dist/spec.json                导出目录（与 spec.json 同构，不含正文）
      dist/<标题>-<日期>.zip        交付包（spec.html + spec.json + docs/ + assets/ + catalog/ + README）
      dist/prototype-html/          多页面 HTML 原型工程（每页一份 HTML + 公共 CSS/JS + 素材，双击即开）
```

| 形态 | 入口 | 特征 |
|---|---|---|
| 编辑器 | `node scripts/spec.mjs editor --date … --name … [--from <date>/<需求名>]` | 在工作区内生成 / 复用 `<工作区>/.editor/`；缺省继承最近一个需求，`--force` 重新播种 |
| 只读页 | `npm run build`（在 `.editor/` 下） | `dist/spec.html` 单文件自包含，双击即可离线查看 |
| 交付包 | 编辑器「导出交付包」或 `node scripts/spec.mjs bundle` | 只读页 + 可再编辑真源 |
| 原型工程 | 编辑器「导出原型工程」或 `node scripts/spec.mjs prototype` | 多页面 HTML 工程：每页一份文件、公共 CSS/JS、双击即开、可二次开发 |
| 设计图 | 画布「导出 PNG / SVG」 | 当前页面真实 DOM 渲染为图片 |

## 执行流程

### 阶段 1：起骨架（内容先落工作区）

1. 确定工作区：`date = 需求批次日期（如 20251128）`，`name = 本期需求名`（多版本用 `-v2` 后缀）。
2. 运行 `node scripts/spec.mjs editor --date <date> --name <name>`：
   创建 `<工作区>/`、`spec.json`、首章 `docs/<章节>.md`，并在 `<工作区>/.editor/` 安装编辑器：
   默认从最近一个需求工作区复制（保留上一期的二次开发成果），没有可继承的需求时用技能模板；
   `--from <date>/<需求名>` 指定继承来源，`--force` 丢弃现有副本重新播种。
3. 从需求来源抽取章节（功能域），**一章写成一个 `docs/<章节>.md`**，标题记进 `spec.json` 的章节条目。
   独立章节（背景、术语、非功能、接口说明）不要求关联原型页。
4. 需要原型/大屏时，在 `prototype.pages` 建页面，用 `catalogId` 指向目录条目铺内容；用户指定分辨率时按该尺寸建页。
5. **按需建立章节 ↔ 页面绑定**：章节对应的页面写进 `pageIds`；没有对应页面的章节不写，检查不会因「没关联」报警。
6. 缺少现成组件时，用 `node scripts/spec.mjs component --id <id> --label <名> --date … --name …` 生成本期组件。

### 阶段 2：进入编辑态

```bash
cd ae/spec/<date>/<需求名>/.editor
npm install      # 首次或 --force 重新播种后
npm run dev      # 打开 http://127.0.0.1:5173
```

- 编辑器只服务所在工作区（它的父目录）；新需求会复制上一需求的编辑器副本，改新副本不影响旧需求。
- 顶部「原型 / 文档」切换：原型写回 `spec.json`，文档正文写回 `docs/*.md`。
- 编辑停止约 600ms 自动保存；顶部「保存」立即写盘。
- 顶部「预览导出」用当前内存内容渲染交付页（不写产物、从当前页起步），在浮层里直接交互；
  原型内的菜单 / 页签 / 按钮统一可点：组件声明的跳转 > 热区 > 按页面名匹配 > 本地切换 / 可见提示。
- 操作细节（快捷键、组合、热区、批注、草图导出）见 `references/editor-guide.md`。

### 阶段 3：画原型、写文档、落批注

- **文档视图**：左侧大纲，右侧 Markdown（编辑 / 分栏 / 预览）；可增删章节、插入用户故事 / 验收标准 / 接口 /
  数据模型 / 表格 / 图片 / Mermaid 模板。章节可按需关联多个原型页，双方可互相跳转。
- **互补提醒**：已关联原型页的章节若写视觉细节，文档面板给出提示，`npm run check` 报 `doc-visual-overlap`。
- **原型视图**：从左侧组件库拖拽或点击添加；拖动移动、8 向手柄缩放、`Shift` 等比、吸附参考线；
  `Ctrl/⌘ + G` 组合，`Ctrl/⌘ + C/X/V/D` 复制粘贴，`Ctrl/⌘ + Z` 撤销；双击文字就地改写；
  右侧属性面板按 `propSchema` 生成控件，并可逐处文字改字号 / 颜色 / 字重。
- **批注**：批注只记一个锚点 id（章节 / 页面 / 元素，id 全局唯一）。锚章节的在文档视图展示，
  锚页面/元素的在原型视图展示；所属页面与作用域全部派生，不用手填。删除锚点时批注同步删除，撤销一起恢复。

### 阶段 4：检查（只读，不产出交付物）

```bash
cd ae/spec/<date>/<需求名>/.editor
npm run check
```

- 检查：目录部件可渲染且非空、无未知部件、图片存在且位于工作区内、元素与热区不越界、跳转目标存在、
  同页文字元素互不重叠（避免文字遮挡）、章节/页面坏引用、批注锚点存在、页面缺规则提醒、文档/原型互补提醒。
- **不写任何文件**，因此「画完先检查」不会违反任何导出规则；有问题按清单修复后重跑。

### 阶段 5：构建与交付

```bash
cd ae/spec/<date>/<需求名>/.editor
npm run build        # 产出 <工作区>/dist/spec.html + spec.json
node <技能目录>/scripts/spec.mjs bundle --date <date> --name <name>   # 需要 zip 时
```

- `npm run build` **检查通过才写产物**；检查失败时不写任何文件、以非零码退出，避免半成品被误当交付。
- `spec.html` 直接双击打开：文档正文、原型、批注、Mermaid SVG 与图片都已内嵌，不需要本地服务。
- `bundle` 产出 `dist/<标题>-<日期>.zip`：`spec.html` + `spec.json` + `docs/` + `assets/` + `catalog/` + `README.md`。
- 编辑器顶部「导出交付包」走同一条构建 + 打包逻辑，用户可随时自助下载。
- 原型视图「导出原型工程」产出 `dist/prototype-html/`：每页一份 HTML，整页跳转是真实文件跳转，
  弹窗 / 抽屉在页面内叠加；也可在 `.editor/` 下 `npm run prototype`，或项目根
  `node scripts/spec.mjs prototype --date … --name …`。
- 画布「导出 PNG / SVG」把当前页面按页面分辨率导出为设计图：带上页面字体与画布基础样式、清掉编辑器装饰、图片内联，独立打开不丢样式。

### 阶段 6：批注闭环

1. 读取 `<工作区>/spec.json` 的 `annotations`，按严重度从高到低聚合（`blocker` → `major` → `minor`）。
2. 逐条给出「采纳 / 驳回 / 待确认」结论，并回写到规格文本与批注 `status`。
3. `blocker` 与 `major` 必须闭环；锚点已失效的批注先尝试重新挂载，否则置 `wontfix` 并说明。
4. 处理完成后重新 `npm run check` 与 `npm run build`。

## 命令一览

```bash
node scripts/spec.mjs editor    --date YYYYMMDD --name <需求名> [--from <date>/<需求名>] [--force]
node scripts/spec.mjs check     --date YYYYMMDD --name <需求名>
node scripts/spec.mjs build     --date YYYYMMDD --name <需求名>
node scripts/spec.mjs prototype --date YYYYMMDD --name <需求名>
node scripts/spec.mjs bundle    --date YYYYMMDD --name <需求名>
node scripts/spec.mjs component --id <组件id> --label <显示名> --date YYYYMMDD --name <需求名>
node scripts/spec.mjs catalog   [--date YYYYMMDD --name <需求名>]   # 打印真实目录，不依赖手写清单
```

- `editor` 重复执行 = 复用工作区内的编辑器；`--force` 才重新播种（不动任何内容产物）。
  `--from` 指定继承来源，缺省继承最近一个需求工作区的编辑器；都没有时用技能模板。
- `build` / `prototype` / `bundle` 失败时退出码非零且不写产物。

## 实现要求

1. **单一产物根**：内容与它的编辑器都只写 `<项目根>/ae/spec/<date>/<name>/`；不存在项目级共享编辑器。
2. **编辑器随需求演进**：`.editor/` 是需求目录内的可运行 npm 项目，自带 `lib/`（检查 / 构建 / 打包 / 模型）、`catalog/`（内置目录）、`src/`、`tools/`；
   新需求默认从最近一个需求的副本继承，复制时跳过 `node_modules/`、`dist/`、`.vite/`，到新目录重新 `npm install`；
   每个副本独立演进，不回写其它需求；运行时不依赖技能目录，产物里不出现任何本机绝对路径。
3. **单一实现**：技能脚本 `scripts/spec.mjs` 与编辑器 `tools/*.mjs` 共用 `assets/editor-template/lib/`，不重复实现检查/构建/打印；编辑器内预览同样走 `lib/static.mjs`，与 `npm run build` 同一渲染链。
4. **文档与原型分离**：`sections` 与 `prototype.pages[].elements` 分属不同空间；正文只在 `docs/*.md`，`spec.json` 只存目录。
5. **批注单一锚点**：只存 `targetId`；作用域、所属页面、锚点标签全部派生，不存 `scope` / `pageId` 副本。
6. **图片工作区相对路径**：`assets/<图片文件名>`；检查与内联都限制在工作区内，越界/绝对路径直接报缺失，交付包因此可重新导入。
7. **保存最小化**：只重写内容变化的 Markdown；只清理「上一次被引用、本次不再被引用」的 docs 文件，不误删手写文档。
8. **自包含导出**：构建期把 Markdown（含 Mermaid）、原型、批注与图片写进 `dist/spec.html`；不引外部渲染器、不发网络请求。
9. **Mermaid 离线渲染**：` ```mermaid ` 围栏渲染为内联 SVG（flowchart / sequenceDiagram / stateDiagram / pie）；
   不支持的图保留源码并说明，不引 CDN。
10. **互补原则**：已关联原型页的章节出现视觉描述词时给出 `doc-visual-overlap` 提醒（不阻断）。
11. **编辑交互与设计工具对齐**：按钮、右键菜单、快捷键走同一套动作名；纯几何 / 选择 / 历史逻辑与框架无关。
12. **组合与文字样式**：`groupId` 表示组合；`textStyles[data-prop]` 存字号 / 颜色 / 字重，画布与导出共用 `render.js`。
13. **多页面与交互**：元素统一用 `link`（`page`/`back`/`close`）建立交互；目标页 `present` 决定换页 / 弹窗 / 抽屉；
    组件内按钮用 `hotspots` 分别挂交互。组件渲染出的菜单项 / 按钮 / 页签 / 分页等必须带 `data-ctrl` 语义标记，
    导出运行时统一绑定点击、键盘与本地状态（页签互斥、折叠展开、下拉选择、分页、步进），禁止出现点了没反应的菜单或按钮。
14. **分辨率与底色**：每页独立宽高；`bg` 决定该页组件深浅配色，组件用 `ctx.theme` / `ctx.bg` 适配。
15. **布局不重叠**：同页文字元素互不遮挡；`checkRender` 报 `element-overlap` 并在有重叠时阻断构建，
    框架、无文字装饰与同一 `groupId` 的有意叠放除外。
16. **视图分流**：文档视图只保留撤销 / 重做 / 保存 / 导出 / 快捷键；页面页签、呈现、底色、分辨率与画布操作只在原型视图出现。
17. **一步到位**：不保留旧字段与新字段并存，不留 TODO / 占位段；不提供产物迁移或旧格式兼容路径。
18. **原型工程可二次开发**：`dist/prototype-html/` 每页一份 HTML、公共 CSS/JS 分文件、经典脚本双击即开；
    整页跳转是真实文件跳转，弹窗 / 抽屉在文档内叠加；运行时应与 `spec.html` 共用同一函数源，不得复制行为。
18. **禁止直改产物**：`dist/spec.html`、`dist/spec.json`、`dist/*.zip` 与导出的 PNG / SVG 设计图都是构建产物，
    任何情况下不得手工编辑、打补丁、解包改内容或覆盖；要改就改真源（`spec.json`、`docs/`、`assets/`、`catalog/`、
    编辑器模板）后重新 `npm run build` / `bundle`。

## 输出位置约束

- **执行会话当前目录 `<cwd>` 是唯一项目根**；内容与编辑器固定写在 `<cwd>/ae/spec/<YYYYMMDD>/<需求名>/`（编辑器在其 `.editor/` 子目录），日志写在 `<cwd>/ae/logs/spec/`。
- **多期需求 / 多版本靠目录隔离**：日期层隔离批次，需求名隔离同批次版本。
- 需求来源目录、技能安装目录、临时目录都**只作为读取输入**，一律不得当作产物根。
- 调用 `scripts/spec.mjs` 时始终在 `<cwd>` 下执行；只用 `--date` / `--name` 指定工作区。
- **生成后不得搬运、复制或迁移产物**；落点不对时，在正确的 `<cwd>` 下重新生成。
- **构建产物只读**：`dist/` 下的页面、目录与压缩包只由构建 / 打包生成；发现问题回到真源修改后重新构建，禁止直接改产物。

## 产物与日志

| 路径 | 内容 |
|---|---|
| `<工作区>/spec.json` | 目录与结构（meta + 章节清单 + 原型 + 批注）；章节只记 `id / title / file / pageIds` |
| `<工作区>/docs/<章节>.md` | **文档正文真源**：一个章节一个 Markdown 文件 |
| `<工作区>/assets/` | 图片素材（`src` 一律为 `assets/ 目录`） |
| `<工作区>/catalog/` | 本期自定义组件（同名 id 覆盖内置层） |
| `<工作区>/dist/spec.html` | **自包含只读页**：原型 + 文档正文 + 批注 + 图片，双击即开 |
| `<工作区>/dist/spec.json` | 导出目录（与工作区同构，不含正文） |
| `<工作区>/dist/<标题>-<日期>.zip` | 交付包 |
| `<工作区>/dist/prototype-html/` | 多页面 HTML 原型工程（每页一份 HTML + 公共 CSS/JS + 素材） |
| `<工作区>/.editor/` | 需求级编辑器（可运行；从上一需求继承，独立演进） |
| `ae/logs/spec/` | 日志 |

> 内置目录 **81 个组件 / 图表**（含 38 张离线地图，全国 + 省级 + 市级，广州 / 成都 / 杭州 / 武汉可下钻）、
> 视频监控墙 / 播放器 / 签字画板等。准确清单用 `node scripts/spec.mjs catalog` 打印，不手工维护。

写入前确认目标路径就是执行会话当前目录；只写 `ae/spec/` 与 `ae/logs/spec/`。

## 角色卡调度

- `references/roles/spec-author.md`：规格作者角色卡，负责把需求写成 `spec.json`、驱动编辑/批注闭环并完成检查与构建。
- 若宿主支持子代理派发能力，可按角色卡派发；否则在当前会话内顺序执行。

## 参考文档

- 规格模型与检查规则：[references/spec-model.md](references/spec-model.md)
- 编辑器使用与本地 API：[references/editor-guide.md](references/editor-guide.md)
- 目录模块契约与扩展：[references/catalog.md](references/catalog.md)
- 批注规则：[references/annotation-rules.md](references/annotation-rules.md)
- 多页面原型工程：[references/prototype-export.md](references/prototype-export.md)

## 安全边界

- 不修改本技能目录以外、也不修改目标项目内与本技能无关的文件。
- 不执行来源不明的脚本；不把密钥、令牌写入 `spec.json`、产物或日志。
- 技能文件不得写死任何用户本机绝对路径；产物根、技能目录一律从 cwd 或脚本自身位置推导。
- 目录加载、素材服务与文档写入均做路径安全校验，禁止目录穿越；静态导出只读、无外部请求。
- 编辑项目只依赖 Vue / Vite 官方包，不引 CDN、不加载远程资源。

## 完成标准

- [ ] `<工作区>/spec.json` 合法，章节 / 页面 / 元素 / 批注结构符合 `references/spec-model.md`；章节不内嵌正文。
- [ ] `<工作区>/docs/` 下一章一份 `.md`；新增 / 改名 / 删除章节时文件同步增删，旧文件不残留，手写未登记文档不误删。
- [ ] 产物位于 `ae/spec/<YYYYMMDD>/<需求名>/`；编辑器位于该工作区的 `.editor/`；不同日期 / 需求名互不覆盖。
- [ ] 编辑器产物不含本机绝对路径，换机 / 搬家后 `npm run dev` 仍可用。
- [ ] 文档视图可增删章节、编辑 Markdown（编辑 / 分栏 / 预览），改动实时写回 `docs/*.md` 与 `spec.json`。
- [ ] Mermaid（flowchart / sequenceDiagram / stateDiagram / pie）在编辑器与导出页都渲染为 SVG；不支持的图保留源码并提示。
- [ ] 章节可**按需**关联多个原型页，页面可反查所属章节，双方可互相跳转；独立章节不关联页面也不报警。
- [ ] 批注只存 `targetId`；锚章节的在文档视图、锚页面/元素的在原型视图；删除锚点时批注同步删除。
- [ ] 目录条目可被加载、合并与覆盖；非法模块被跳过并记录；`spec.mjs catalog` 打印的清单与实现一致。
- [ ] 缺组件时可在编辑器内联表单新建，模块写入 `<工作区>/catalog/<id>.js`，刷新后可拖入、可导出。
- [ ] `spec.mjs editor --date --name` 在工作区内生成 `.editor/`（缺省继承最近一个需求）；`npm install` 后 `npm run dev` 可启动。
- [ ] 组件库可拖拽到画布，元素显示 `render()` 的真实 DOM/SVG；属性面板由 `propSchema` 生成，改动实时写回。
- [ ] 同页文字元素互不重叠（`element-overlap` 为 0）；有意叠放的组合件用同一 `groupId`。
- [ ] 组件库按类型分组、可折叠、可搜索；元素可拖动、8 向缩放、框选、`Alt` 拖拽复制、方向键微调、吸附参考线。
- [ ] 多选可组合 / 取消组合；组合整体复制 / 移动 / 删除，粘贴后组合关系保留且 id 全部换新。
- [ ] 撤销 / 重做覆盖全部改动，连续输入与连续拖拽合并成一步。
- [ ] 双击文字就地改写；每处文字可单独改字号 / 颜色 / 字重，画布与导出页表现一致。
- [ ] 右键菜单覆盖复制 / 粘贴 / 组合 / 整页复制 / 删除等高频操作；完整动作与按键见「⌨ 快捷键」。
- [ ] 组件内每个按钮可独立配置跳转 / 返回 / 关闭热区；自检覆盖越界与悬空目标。
- [ ] 组件内所有菜单项 / 按钮 / 页签 / 分页 / 树节点都带 `data-ctrl` 语义标记；目录自测覆盖「可点击处无遗漏、控件都有标签」。
- [ ] 导出页与预览里，每个 `data-ctrl` 都有响应：有目标则跳转，页签 / 折叠 / 下拉 / 分页 / 步进做本地切换，没目标时给出可见提示，绝不静默无反应。
- [ ] 菜单、工具条、表单底栏等控件按页面名自动接线；同名热区、显式 `page` / `link` 优先于按名匹配，歧义时不乱跳。
- [ ] 多页面交互（换页 / 弹窗 / 左抽屉 / 右抽屉 / 返回 / 关闭）在画布与导出页中均可运行。
- [ ] 文档视图不显示页面页签、呈现 / 底色 / 分辨率与画布专属操作（无效交互不出现）。
- [ ] `npm run check` 只读、退出码为 0（渲染与素材问题清零），不产生 `dist/`。
- [ ] `npm run build` 检查通过才产出 `dist/spec.html` + `dist/spec.json`；失败时不写任何产物。
- [ ] `spec.html` **双击即可离线打开**，不依赖本地服务；不出现外部请求。
- [ ] 「导出原型工程」产出 `dist/prototype-html/`：每页一份 HTML、公共 CSS/JS、素材齐全，双击任意页面可开。
- [ ] 多页面工程里整页跳转打开对应文件；弹窗 / 抽屉在页面内叠加，返回与关闭行为与 `spec.html` 一致。
- [ ] 原型工程不出现本机绝对路径；检查未通过时不写产物。
- [ ] 编辑器「预览导出」用当前内存内容渲染只读页：不写产物、图片内联、从当前页起步；原型内显式跳转 / 热区可交互，与页面名一致的文字（如左侧菜单项）点击可跳到对应页面；热区错位时按点击处文字找回对应热区；浮层内可直接导出 zip 交付包。
- [ ] 交付包含 `spec.html`、`spec.json`、`docs/`、`assets/`、`catalog/`、`README.md`，放回工作区后可继续编辑。
- [ ] `dist/` 下的 `spec.html`、`spec.json`、zip 与设计图都是构建产物，未做任何手工修改；一切改动只落在真源。
- [ ] 页面分辨率、底色可设；同一组件在深底页与白底页自动切换深浅配色。
- [ ] 页面用 `comp-rule` 写明必要规则，规则在导出页中可见。
- [ ] 地图可下钻 / 区域跳转；大屏可用地图 / 视频墙；媒体场景有播放器 / 签字画板。
- [ ] 图表元素为真实 SVG 图元，改数据 JSON 后重绘；图片可上传 / 引用并在导出时内联。
- [ ] 产物始终在会话当前目录，未事后搬运；所有 `.mjs` 通过 `node --check`。
