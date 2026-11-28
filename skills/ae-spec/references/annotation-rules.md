# 批注规则（文档批注 + 元素批注）

批注是「人留下的、锚定到需求章节或原型元素的问题/建议/确认/待办」。这套规则同时服务人（在编辑器里处理）
与 AI（读取结构化清单后批量处理），并由 `scripts/build-spec.mjs` 原样导出为
`<工作区>/dist/annotation-rules.json`，供其它流程直接消费。

## 两种作用域

| scope | 锚点 | 展示位置 | 额外字段 |
|---|---|---|---|
| `document` | 需求章节（`section.id`） | 文档视图右侧「文档批注」抽屉 | `pageId` 可选，记录对应原型页 |
| `prototype` | 页面 / 元素 / 热区 | 原型视图右侧「批注」页签 | 无 |

两类批注**互不混显**，通过文档批注的 `pageId` 跳转到原型页。

## 字段定义

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `id` | string | 是 | 批注唯一 id |
| `scope` | enum | 是 | `document` / `prototype` |
| `targetId` | string | 是 | 文档批注锚章节 id；元素批注锚页面 / 元素 / 热区 id |
| `pageId` | string | 否 | 仅文档批注：关联的原型页 id，用于点击跳转 |
| `category` | enum | 是 | `issue` / `suggestion` / `confirm` / `todo` |
| `severity` | enum | 是 | `blocker` / `major` / `minor` |
| `status` | enum | 是 | `open` / `resolved` / `wontfix` |
| `author` | string | 否 | 批注作者 |
| `createdAt` | string(date-time) | 否 | 创建时间（ISO 8601） |
| `text` | string | 是 | 批注正文 |
| `replies` | array | 否 | 回复串，元素为 `{id,author,createdAt,text}` |

导出时每个批注会附加 `targetLabel`（锚点可读标签）、`pageLabel` / `pageJump`（文档批注的页面跳转）
与 `orphan`（锚点是否失效）等只读字段。

## 锚点语义

- 批注绑定 **id**，不绑定坐标。
- 可锚定对象：需求章节、原型页面、页面元素 / 热区（id 空间全局唯一）。
- 文档批注的 `pageId` 只是「关联页面」，锚点仍是章节；`pageId` 指向不存在的页面 → `missing-annotation-page`。
- 元素被移动、缩放或修改文本时，锚点仍然有效（`targetId` 不变）。
- **删除锚点时同步删除批注**：删除元素 / 整页 / 章节时，锚定它的批注在同一次变更里一起移除；
  撤销时一起恢复。删除页面时，文档批注的 `pageId` 会被清空而不是删掉批注。
- 只有**从外部导入的旧规格**里已经悬空的批注才会在导出中标记 `orphan: true`，
  在 `annotations.json` 的 `orphans` 与静态页面的「孤立批注」区单列。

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

读取 `<工作区>/dist/annotations.json` 后：

1. 按 `severity` 从高到低聚合（`blocker` → `major` → `minor`）。
2. 逐条给出「采纳 / 驳回 / 待确认」结论，并把结论回写到元素的规格文本与批注 `status`。
3. `blocker` 与 `major` **不得忽略**：要么闭环（改需求/改设计并置 `resolved`），
   要么升级为一条新的 `blocker` 批注并说明阻塞原因。
4. 对 `orphan` 批注，先确认锚点元素是否被替换：能重新挂载就改 `targetId`，否则置 `wontfix` 并说明。
5. 处理完成后重新导出，确保 `annotations.json` 的 `counts.byStatus` 与页面一致。

## 导出的规则结构

`annotation-rules.json` 采用 JSON Schema 风格：

```jsonc
{
  "version": "1.0.0",
  "title": "页面批注规则",
  "anchorSemantics": { "binding": "id", "orphan": "...", "targetIdSpace": ["section", "block", "prototype-page", "prototype-element"] },
  "fields": {
    "type": "object",
    "required": ["id", "targetId", "category", "severity", "status", "text"],
    "properties": { "category": { "enum": ["issue", "suggestion", "confirm", "todo"] }, "..." : {} }
  },
  "handling": { "blocker": "...", "major": "...", "minor": "..." },
  "aiConsumption": { "steps": ["..."], "mustResolve": ["blocker", "major"] }
}
```

字段与枚举的完整取值以脚本 `scripts/build-spec.mjs` 的 `buildAnnotationRules()` 为准。
