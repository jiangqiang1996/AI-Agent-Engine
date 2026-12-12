/**
 * 组件库分组（纯函数，无框架依赖）
 *
 * 100+ 条目如果按文件加载顺序平铺，找东西要滚很久。这里把「分组顺序、分组说明、搜索过滤」
 * 抽成纯函数：编辑器只负责渲染，测试可以直接断言分组结果。
 */

/** 分组展示顺序；与目录模块的 group 字段对齐 */
export const GROUP_ORDER = ['页面模板', '基础', '表单', '数据展示', '导航与布局', '反馈', '大屏装饰', '图表', '需求标注']

/** 分组说明，帮使用者判断该拖哪一类 */
export const GROUP_HINTS = {
  页面模板: '整页起手：外壳、列表页与菜单布局',
  基础: '标题、正文、按钮、标签、水印',
  表单: '输入、选择、穿梭、级联、滑块、上传',
  数据展示: '表格、树、详情、指标、空态',
  导航与布局: '菜单、页签、步骤、分段、锚点、分割面板',
  反馈: '提示、通知、加载、结果页、引导与确认',
  大屏装饰: '地图、监控墙、播放器、光效',
  图表: '折线、柱状、饼图、地图等 14 种',
  需求标注: '规则标注，写清页面必要规则',
}

/** 条目归属分组；缺 group 时按 kind 兜底 */
export function groupOf(entry) {
  if (!entry) return '基础'
  return entry.group || (entry.kind === 'chart' ? '图表' : '基础')
}

/** 分组排序权重：已登记按顺序，未登记排最后 */
export function groupRank(name) {
  const index = GROUP_ORDER.indexOf(name)
  return index < 0 ? GROUP_ORDER.length : index
}

function matches(entry, keyword) {
  if (!keyword) return true
  const hay = `${entry.name || ''} ${entry.id || ''} ${groupOf(entry)}`.toLowerCase()
  return hay.includes(keyword)
}

/**
 * 把条目按分组归拢。
 * @param {object[]} entries 目录条目
 * @param {string} [keyword] 搜索关键字（匹配名称 / id / 分组）
 * @returns {{name:string, hint:string, items:object[]}[]} 已排序的分组
 */
export function groupEntries(entries, keyword = '') {
  const list = Array.isArray(entries) ? entries.filter(Boolean) : []
  const text = String(keyword || '').trim().toLowerCase()
  const map = new Map()
  for (const entry of list) {
    if (!matches(entry, text)) continue
    const key = groupOf(entry)
    if (!map.has(key)) map.set(key, [])
    map.get(key).push(entry)
  }
  return [...map.entries()]
    .map(([name, items]) => ({ name, hint: GROUP_HINTS[name] || '', items }))
    .sort((a, b) => groupRank(a.name) - groupRank(b.name) || a.name.localeCompare(b.name, 'zh-CN'))
}
