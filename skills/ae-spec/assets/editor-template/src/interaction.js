/**
 * 原型控件接线（构建期与检查共用）。
 *
 * 目录组件在渲染结果里用 `data-ctrl` / `data-label` 标记菜单项、按钮、页签等可交互子部件。
 * 本模块只做纯字符串处理：
 *   - 解析这些标记，按「显式目标 → 热区同名 → 页面名 → 通用动作」补齐 data-goto / data-link；
 *   - 返回接线后的 HTML 与每个控件的接线结果，供静态导出和 `npm run check` 共用。
 *
 * 运行时不依赖本模块：接线后的目标全部落在标签属性上，导出页只按属性执行。
 */

const TAG_RE = /<([a-zA-Z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g

const ENTITIES = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&#x27;': "'",
  '&nbsp;': ' ',
}

export function decodeEntities(value) {
  return String(value == null ? '' : value).replace(/&(?:amp|lt|gt|quot|#39|#x27|nbsp);/gi, (entity) => ENTITIES[entity.toLowerCase()] || entity)
}

export function escapeAttr(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** 读取一个标签属性串里的属性值（去实体、支持单/双/无引号） */
export function readAttr(attrs, name) {
  const pattern = new RegExp('(?:^|\\s)' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))')
  const match = String(attrs == null ? '' : attrs).match(pattern)
  if (!match) return ''
  const raw = match[1] != null ? match[1] : match[2] != null ? match[2] : match[3]
  return decodeEntities(raw || '')
}

/** 文字归一化：折叠空白、忽略大小写 */
export function normalizeLabel(value) {
  return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().toLowerCase()
}

/** 页面名归一化：去掉末尾「页 / 页面 / 界面」与括号说明，便于菜单名与页面名对齐 */
export function normalizePageName(value) {
  let key = normalizeLabel(value).replace(/[（(][^（()）]*[)）]\s*$/, '').trim()
  key = key.replace(/(页面|界面|页)$/, '').trim()
  return key || normalizeLabel(value)
}

/** 页面名里常见的通用后缀：只在剩余部分是这些词时才做模糊匹配，避免「取消」命中「取消订单」 */
const GENERIC_SUFFIX = /^(页面|界面|页|管理|列表|详情|弹窗|对话框|抽屉|主页|首页)$/

/**
 * 控件文字 → 页面 id。
 * 精确匹配优先；再做「一方是另一方 + 通用后缀」的匹配；最后只在唯一候选时接受包含关系。
 * 任何一层有歧义都返回空串，宁可不跳也不跳错。
 */
export function matchPageName(label, pages) {
  const key = normalizePageName(label)
  if (!key) return ''
  const list = (Array.isArray(pages) ? pages : []).filter((page) => page && page.id)
  const names = list.map((page) => ({ id: page.id, name: normalizePageName(page.name || page.id), raw: normalizeLabel(page.name || page.id) }))

  const exact = names.find((item) => item.name === key || item.raw === key || normalizeLabel(item.id) === key)
  if (exact) return exact.id

  const prefixed = names.filter((item) => item.name.startsWith(key) && GENERIC_SUFFIX.test(item.name.slice(key.length)))
  if (prefixed.length === 1) return prefixed[0].id
  const suffixed = names.filter((item) => key.startsWith(item.name) && GENERIC_SUFFIX.test(key.slice(item.name.length)))
  if (suffixed.length === 1) return suffixed[0].id

  const loose = names.filter((item) => item.name && (item.name.includes(key) || key.includes(item.name)))
  return loose.length === 1 ? loose[0].id : ''
}

/** 去掉按钮文字两端的箭头 / 加号 / 省略号 / 关闭符号等装饰，只留动作词 */
function actionKey(label) {
  const text = normalizeLabel(label)
  // 单独的 × / ✕ / ✖ 本身就是「关闭」，不能被剥成空串
  if (/^[×✕✖]$/.test(text)) return text
  return text
    .replace(/^[←→‹›<>«»+＋·•\s]+/, '')
    .replace(/[←→‹›<>«»…×✕✖\s]+$/, '')
}

const BACK_WORDS = new Set(['返回', '后退', '上一步', 'back', '回到首页'])
const CLOSE_WORDS = new Set(['关闭', '取消', '退出', 'close', '×', '✕', '✖', '×'])
const LOCAL_WORDS = new Set(['重置', '刷新', '搜索', '查询', '筛选', '展开', '收起', '上一页', '下一页', 'reset', 'search', 'refresh'])
const CONFIRM_WORDS = new Set(['确定', '提交', '保存', '完成', 'ok', 'submit', 'save'])

/**
 * 通用动作：没有显式目标时，按按钮文字推断最小可用的交互。
 * 弹层里的「取消 / 确定 / 保存」关闭弹层；普通页里的确认类按钮只做本地反馈。
 */
export function defaultActionFor(label, options) {
  const overlay = Boolean(options && options.overlay)
  const key = actionKey(label)
  if (!key) return null
  if (BACK_WORDS.has(key)) return { act: 'nav', link: 'back' }
  if (CLOSE_WORDS.has(key)) return { act: 'nav', link: 'close' }
  if (CONFIRM_WORDS.has(key)) return overlay ? { act: 'nav', link: 'close' } : { act: 'local' }
  if (LOCAL_WORDS.has(key)) return { act: 'local' }
  if (key === '全屏' || key === '全屏预览') return { act: 'fullscreen' }
  return null
}

function linkValueOf(link) {
  if (!link) return ''
  if (typeof link === 'string') return link
  if (typeof link !== 'object') return ''
  if (link.type === 'page') return link.pageId ? `page:${link.pageId}` : ''
  if (link.type === 'back' || link.type === 'close') return link.type
  return ''
}

/**
 * 给一段目录渲染结果接线。
 *
 * @param {string} html 目录 render() 的输出
 * @param {{id:string,name?:string}[]} pages 当前规格的全部页面（用于按名匹配）
 * @param {{overlay?:boolean, hotspots?:object[], elementLink?:string}} [options]
 *   overlay    当前页是否为弹窗 / 抽屉（决定「取消 / 确定」的默认语义）
 *   hotspots   元素的热区（同名热区唯一时把它的 link 赋给控件）
 *   elementLink 元素自身的 link（整块可点，内部控件视为已接线）
 * @returns {{html:string, controls:Array<object>}}
 */
export function wireControls(html, pages, options) {
  const opts = options || {}
  const hotspots = Array.isArray(opts.hotspots) ? opts.hotspots : []
  const elementLink = linkValueOf(opts.elementLink)
  const controls = []
  const pageIds = new Set((Array.isArray(pages) ? pages : []).filter((page) => page && page.id).map((page) => page.id))

  const out = String(html == null ? '' : html).replace(TAG_RE, (match, tag, attrs, selfClose) => {
    let attrsOut = attrs
    let kind = readAttr(attrsOut, 'data-ctrl')
    if (!kind) {
      // 没有语义标记、却明显可点的节点（内联手型 / button 标签 / role=button）也纳入运行时兜底，
      // 避免自定义组件漏标后变成“点了没反应”。检查会把它列为待接线提醒。
      const interactive = /cursor\s*:\s*pointer/i.test(attrsOut)
        || /^button$/i.test(tag)
        || /role\s*=\s*["']?button/i.test(attrsOut)
      if (!interactive) return match
      const label = readAttr(attrsOut, 'title') || readAttr(attrsOut, 'aria-label') || tag
      attrsOut = attrsOut + ` data-ctrl="auto" data-label="${escapeAttr(label)}"`
      kind = 'auto'
    }

    const label = readAttr(attrsOut, 'data-label')
    let act = readAttr(attrsOut, 'data-act') || 'nav'
    const toggle = readAttr(attrsOut, 'data-toggle')
    // 地图区域的下钻 / 返回是运行时行为，同样算已接线
    const drill = readAttr(attrsOut, 'data-drill') || readAttr(attrsOut, 'data-drill-back')
    let goto = readAttr(attrsOut, 'data-goto')
    let link = readAttr(attrsOut, 'data-link')
    const injected = []
    let source = goto || link ? 'explicit' : toggle ? 'toggle' : act !== 'nav' ? 'act' : drill ? 'drill' : elementLink ? 'element' : kind === 'auto' ? 'auto' : ''
    let invalid = ''
    // 显式目标必须真的能执行：悬空页面 / 无法识别的 link 不能算“已接线”
    if (goto && !pageIds.has(goto)) invalid = `跳转目标页面不存在：${goto}`
    if (!invalid && link) {
      if (link.startsWith('page:')) {
        const target = link.slice('page:'.length)
        if (!target || !pageIds.has(target)) invalid = `跳转目标页面不存在：${target || '(空)'}`
      } else if (link !== 'back' && link !== 'close') {
        invalid = `无法识别的跳转：${link}`
      }
    }
    let wired = Boolean(goto || link || (act === 'toggle' ? toggle : act !== 'nav') || drill || elementLink) && !invalid

    // 同名热区是用户亲手画的精确交互，优先于按页面名做的模糊匹配
    if (!goto && !link && act === 'nav' && !wired) {
      const links = [...new Set(
        hotspots
          .filter((hotspot) => hotspot && normalizeLabel(hotspot.label) === normalizeLabel(label))
          .map((hotspot) => linkValueOf(hotspot.link))
          .filter(Boolean),
      )]
      if (links.length === 1) {
        link = links[0]
        injected.push(`data-link="${escapeAttr(link)}"`)
        wired = true
        source = 'hotspot'
      }
    }

    const canMatchPage = act === 'nav' || (act === 'toggle' && toggle === 'group')
    if (!goto && !link && canMatchPage && !elementLink) {
      const target = matchPageName(label, pages)
      if (target) {
        goto = target
        injected.push(`data-goto="${escapeAttr(target)}"`)
        wired = true
        source = 'page-name'
      }
    }

    if (!goto && !link && act === 'nav' && !wired) {
      const preset = defaultActionFor(label, { overlay: opts.overlay })
      if (preset) {
        if (preset.link) {
          link = preset.link
          injected.push(`data-link="${escapeAttr(link)}"`)
        } else if (preset.act === 'local' || preset.act === 'fullscreen') {
          act = preset.act
          injected.push(`data-act="${preset.act}"`)
        }
        wired = true
        source = 'default'
      }
    }

    controls.push({ tag, kind, label, act, goto, link, toggle, drill, wired, source, invalid })
    return `<${tag}${attrsOut}${injected.length ? ' ' + injected.join(' ') : ''}${selfClose}>`
  })

  return { html: out, controls }
}
