# 批注规则（单一锚点）

批注是「人留下的、锚定到需求章节 / 原型页面 / 页面元素的问题、建议、确认或待办」。
这套规则同时服务人（在编辑器里处理）与 AI（读取 `spec.json` 的结构化批注后批量处理），
并在导出的 `spec.html` 中按视图与当前页过滤展示：原型视图只统计原型批注，文档视图只统计文档批注。

## 一条批注只记一个锚点

| 锚点 `targetId` | 属于 | 展示位置 |
|---|---|---|
| 章节 `section.id` | 文档 | 文档视图「文档批注」抽屉 |
| 页面 `page.id` | 原型 | 原型视图右侧「批注」页签，跟着该页显示 |
| 元素 `element.id` | 原型 | 原型视图，跟着元素所在页显示 |

- **不存 `scope`、不存 `pageId`**：作用域看锚点是章节还是页面/元素；所属页面看元素在哪个页面。
  这两项在读取时派生，避免手填值与真实结构不一致。
- 文档批注不再单独记录「关联页面」：章节与原型页的关系由 `section.pageIds` 唯一承载。
- 导出的只读字段：`scope`（`document` / `prototype`）、`pageId`、`targetKind`、`targetLabel`。

## 互补原则

批注是三件产物里**只记录未决信息**的那一件，不与文档 / 原型抢内容：

- **批注写**：还没有结论的问题、评审分歧、缺陷、改进建议、待确认项（以及确认后的结论）。
- **批注不写**：已经写进文档的业务规则与验收标准、原型上已经画清楚的布局与样式、页面的逐步操作说明。
- 同一件事的归属：需要长期保留的结论 → 文档；页面必须遵守的约束 → 原型里的 `comp-rule`；尚未定的问题 → 批注。
- 批注处理完成后应把结论回写文档或原型，再把批注置 `resolved`；不要把「结论」长期留在批注里。

## 字段定义

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `id` | string | 是 | 批注唯一 id |
| `targetId` | string | 是 | 章节 / 页面 / 页面元素 id（全局唯一） |
| `category` | enum | 否（默认 `issue`） | `issue` / `suggestion` / `confirm` / `todo` |
| `severity` | enum | 否（默认 `minor`） | `blocker` / `major` / `minor` |
| `status` | enum | 否（默认 `open`） | `open` / `resolved` / `wontfix` |
| `author` | string | 否 | 批注作者 |
| `createdAt` | string(date-time) | 否 | 创建时间（ISO 8601） |
| `text` | string | 是 | 批注正文 |
| `replies` | array | 否 | 回复串，元素为 `{id,author,createdAt,text}` |

`npm run check` 校验：`id` 必填且唯一，`category` / `severity` / `status` 只能是上表枚举值，`replies` 必须是数组；
每条回复必须是对象，带唯一的非空 `id` 与非空 `text`，`author` / `createdAt` 若存在必须是字符串。
读取时 `resolveAnnotation` 会给缺失字段补默认值（`issue` / `minor` / `open`），但不会把非法值悄悄改成合法值。

## 锚点语义

- 批注绑定 **id**，不绑定坐标。
- 元素被移动、缩放或修改文本时，锚点仍然有效（`targetId` 不变）。
- **删除锚点时同步删除批注**：删除元素 / 整页 / 章节时，锚定它的批注在同一次变更里一起移除；
  撤销时一起恢复。`targetId` 不存在的批注由 `check` 报 `missing-annotation-target`（阻断构建）。

## 处理规则

| 严重度 / 分类 | 处理要求 |
|---|---|
| `blocker` | 必须闭环：改需求或改设计后置 `status=resolved`，并留下处理说明。 |
| `major` | 必须闭环：同 `blocker`；未闭环不得视为交付完成。 |
| `minor` | 可选择性采纳；采纳置 `resolved`，不采纳置 `wontfix`。 |
| `suggestion` | 可选择性采纳；采纳置 `resolved`，驳回置 `wontfix` 并写明理由。 |
| `confirm` | 必须给出结论：确认后置 `resolved` 并写明结论。 |
| `todo` | 按计划执行，完成后置 `resolved`。 |

`status` 三态语义：`open` 未处理 / `resolved` 已处理 / `wontfix` 明确不处理。

## AI 消费规则

读取 `<工作区>/spec.json` 的 `annotations` 后：

1. 按严重度从高到低聚合（`blocker` → `major` → `minor`）；锚点类型决定回写位置（章节正文 / 页面规则 / 原型）。
2. 逐条给出「采纳 / 驳回 / 待确认」结论，并把结论回写到规格文本与批注 `status`。
3. `blocker` 与 `major` **不得忽略**：要么闭环（改需求/改设计并置 `resolved`），
   要么升级为一条新的 `blocker` 批注并说明阻塞原因。
4. 锚点失效（`check` 报 `missing-annotation-target`）时，先确认对应章节/页面/元素是否被替换：
   能重新挂载就改 `targetId`，否则删除该批注并说明。
5. 处理完成后重新构建，确保 `spec.html` 里的批注状态与实际一致。

批注字段、枚举与锚点语义以本节与 `assets/editor-template/lib/model.mjs` 的实现为准。
