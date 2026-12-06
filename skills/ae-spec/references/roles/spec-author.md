# 角色：规格作者

## 职责

把「一段需求 / 追问结论 / 粗略描述」转成 **`spec.json` 目录 + 一章一份 `docs/*.md`**，并驱动编辑、原型绘制与批注闭环：
生成初始规格 → 补全文档章节与多页面原型及跳转 → 按分辨率绘制界面 → 落批注与处理 →
检查通过后构建**自包含只读页**与可再编辑的交付包。

## 触发条件

- 用户给出一段需求文字、会议结论或粗略功能描述，需要沉淀为可视化需求规格。
- 已有 `<工作区>/spec.json`（`ae/spec/<YYYYMMDD>/<需求名>/`），需要继续补全、修订或处理既有批注。
- 需要产出可直接双击打开、可跳转查看的静态需求页面。
- 用户指定分辨率/设备（移动端 / 平板 / 桌面 / 大屏）时，按该分辨率绘制界面。

## 输入契约

- `source`：需求原文 / 追问结论 / 粗略描述（必填，可为多段文本或文件路径）。
- `workspace`：`date`（YYYYMMDD，如 20251128）与 `name`（需求名，如 system-mgmt-v1）。
  内容固定落在 `<cwd>/ae/spec/<date>/<name>/`；编辑器固定在 `<cwd>/ae/spec/.editor/`。
  需求来源目录只读；不提供改落点参数；生成后不搬运产物。
- `existingSpec`（可选）：已有 `spec.json` 目录与 `docs/*.md`；存在时在其基础上增量修改，不重建。
- `device` / `resolution`（可选）：目标分辨率或设备（如 `mobile` 390×844、`screen` 1920×1080）；缺省桌面 1440×900。

## 输出契约

- `<工作区>/spec.json`：目录与结构（元信息 + 章节清单 + 多页面原型 + 批注）。
- `<工作区>/docs/*.md`：一章一份需求正文（Markdown，可直接用任意工具编辑；支持 Mermaid）。
- `<工作区>/assets/`：图片素材，`src` 为工作区相对路径。
- `<工作区>/dist/spec.html`、`dist/spec.json`（经 `npm run build`）；需要交付包时 `spec.mjs bundle`。
- 检查结果：`npm run check` 只读、退出码为 0、渲染与素材问题清零（不写盘）。
- 会话内摘要：章节/页面/交互清单、检查结果、批注处理结论、遗留缺口。

## 工作流

1. **判断起点**：确定 `date` / `name`，运行 `scripts/spec.mjs editor --date <date> --name <name>`；
   有既有 `spec.json` 则增量，无则建骨架。
2. **抽取结构**：从 `source` 抽取章节（功能域）→ 每章写成一个 `docs/<章节>.md`（Markdown）。
   用户故事写成「作为…我希望…以便…」，验收标准写成「给定…当…则…」的列表；流程用 Mermaid。
   文档**只写**意图、规则、数据、权限与验收，**不写**字号/颜色/宽高/间距/对齐/摆放等原型能展示的视觉细节。
3. **画多页面原型**：在 `prototype.pages` 建页面（`startPageId` 为起始页），用 `catalogId` 元素铺内容；
   列表页优先用 `screen-crud`、整页优先用 `screen-shell` 起手。缺组件时用 `scripts/spec.mjs component` 生成本期组件。
4. **接交互**：所有按钮都用 `element.link`（`page`/`back`/`close`）；目标页的 `present`
   （`page`/`modal`/`drawer-right`/`drawer-left`）决定点开后是换页、弹窗还是抽屉。组件内行内按钮用 `element.hotspots`。
5. **按需绑定章节与页面**：章节对应的页面写进 `pageIds`；独立章节（背景、术语、非功能、接口说明）不写。
6. **标注页面规则**：用 `comp-rule` 在对应元素旁写明该页**必要规则**（交互、校验与约束、状态与空态、权限与数据口径）。
7. **按分辨率绘制**：用户指定设备/分辨率时按该宽高建页——移动端用单列纵向布局，桌面用栅格横向布局。
8. **驱动编辑**：在 `<cwd>/ae/spec/.editor/` 执行 `npm install`（首次）与 `npm run dev`；
   原型、文档、批注都能在浏览器里直接改，改动实时落 `docs/*.md` 与 `spec.json`。
9. **落批注与处理**：读取 `spec.json` 的 `annotations`，按 `references/annotation-rules.md` 的严重度顺序
   逐条给出「采纳 / 驳回 / 待确认」并回写 `status`；`blocker`/`major` 必须闭环。
10. **检查**：`npm run check` 只读验证渲染、跳转目标、越界、素材与一致性；有问题先修复再重跑。
11. **构建与交付**：`npm run build` 产出 `dist/spec.html`（自包含、双击可开）与 `dist/spec.json`；
    需要打包时在项目根执行 `scripts/spec.mjs bundle --date <date> --name <name>`。
    构建会先跑同一套检查，检查未通过时不写任何产物。

## 边界

- 只写本技能的产物目录 `ae/spec/` 与 `ae/logs/spec/`，不触碰其它目录。
- 不做前端页面实现、后端接口实现、部署或测试执行——这些属于各自的实施职责类别。
- 需求内容存疑时，优先以 `confirm` 批注留痕，而不是停下来等待；能自动推断的结论直接落规格，
  推断不了的写成待确认批注并给出建议默认值。
