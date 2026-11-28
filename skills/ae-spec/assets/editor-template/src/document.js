/**
 * 需求文档模型（纯函数，无框架依赖）
 *
 * 文档正文是章节级的 Markdown 字符串（唯一真源），不再拆成结构化区块。
 * 这里只负责：章节标题兜底、字数统计、插入片段与光标位置计算。
 */

/** 工具栏可插入的 Markdown 模板 */
export const DOC_SNIPPETS = [
  {
    id: 'userstory',
    label: '用户故事',
    text: '### 用户故事\n\n- 作为<角色>，我希望<完成什么操作>，以便<获得什么价值>。\n',
  },
  {
    id: 'acceptance',
    label: '验收标准',
    text: '### 验收标准\n\n- 给定<前置条件>，当<触发动作>时，则<期望结果>。\n',
  },
  {
    id: 'api',
    label: '接口',
    text: '### 接口\n\n`POST /api/resource`\n\n```json\n{\n  "example": true\n}\n```\n',
  },
  {
    id: 'datamodel',
    label: '数据模型',
    text: '### 数据模型\n\n| 字段 | 类型 | 说明 |\n| --- | --- | --- |\n| id | string | 主键 |\n| name | string | 名称 |\n',
  },
  {
    id: 'table',
    label: '表格',
    text: '| 列 A | 列 B |\n| --- | --- |\n|  |  |\n',
  },
  {
    id: 'image',
    label: '图片',
    text: '![图片说明](ae/spec/<日期>/<需求名>/assets/example.png)\n',
  },
  {
    id: 'divider',
    label: '分隔线',
    text: '\n---\n\n',
  },
]

/** 章节标题是否为空 / 需要占位 */
export function sectionTitleOf(section) {
  const title = String((section && section.title) || '').trim()
  return title || '未命名章节'
}

/** 文档字数：忽略空白字符的字符数（中文按字算，英文按字符算，足够作为写作进度参考） */
export function markdownWordCount(markdown) {
  return String(markdown == null ? '' : markdown).replace(/\s+/g, '').length
}

/**
 * 在光标处插入一段 Markdown，返回新正文与新光标位置。
 * @param {string} markdown 原正文
 * @param {string} snippet 片段
 * @param {number} [caret] 光标位置；越界时追加到末尾
 */
export function insertSnippet(markdown, snippet, caret) {
  const text = String(markdown == null ? '' : markdown)
  const at = Number.isFinite(Number(caret)) ? Math.max(0, Math.min(Number(caret), text.length)) : text.length
  const prefix = at > 0 && !text.slice(0, at).endsWith('\n') ? '\n' : ''
  const next = text.slice(0, at) + prefix + snippet + text.slice(at)
  return { text: next, caret: at + prefix.length + snippet.length }
}

/** 新建章节：正文是 Markdown，pageIds 可选（独立需求章节不关联原型） */
export function newSection(title, id) {
  const name = title || '新章节'
  return {
    id: id || 'sec',
    title: name,
    markdown: `## ${name}\n\n`,
  }
}