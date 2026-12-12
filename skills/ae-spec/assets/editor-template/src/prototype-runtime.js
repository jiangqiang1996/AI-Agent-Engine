/**
 * 导出页（dist/spec.html）的原型运行时。
 *
 * 构建期以内联函数形式塞进 HTML：`(<runPrototype 的源码>)()`。
 * 因此这里必须**完全自包含**：不 import、不引用模块作用域变量，只依赖 DOM 与内嵌的 spec-data。
 *
 * 职责：页面页签 / 跳转历史 / 弹窗与抽屉叠加 / 返回与关闭 / 地图下钻 / 未打开全屏时不调用全屏 API /
 * 视图（原型 / 文档）切换 / 批注按「锚点类型 + 当前页」过滤 / hash 深链。
 *
 * 多页面静态工程导出时传入 adapter：本文档只承载当前页与叠加页，
 * 跳到别的整页交给 `adapter.navigate(id)`，没有页内历史时交给 `adapter.back()`。
 * 不传 adapter 时行为与单文件导出完全一致。
 *
 * @param {{navigate?: (id: string) => void, back?: () => void}|null} [adapter]
 */

export function runPrototype(adapter = null) {
  const layout = document.querySelector('.layout')
  const viewDoc = layout ? layout.querySelector('.view-doc') : null
  const outlineLinks = Array.from(document.querySelectorAll('.outline a[href^="#"]'))
  const docSections = Array.from(document.querySelectorAll('.view-doc .sec'))

  /** 目录高亮：当前阅读 / 跳转到的章节 */
  function setActiveSection(id) {
    for (const link of outlineLinks) {
      const href = link.getAttribute('href') || ''
      link.classList.toggle('active', href.charAt(0) === '#' && href.slice(1) === id)
    }
  }

  /** 文档栏是否自身可滚动；窄屏下整页滚动，退回到窗口滚动 */
  function docScroller() {
    return viewDoc && viewDoc.scrollHeight > viewDoc.clientHeight + 1 ? viewDoc : null
  }

  function syncActiveSection() {
    if (!viewDoc || !docSections.length) return
    const scroller = docScroller()
    const top = scroller ? scroller.getBoundingClientRect().top + 24 : 24
    let currentId = docSections[0].id
    for (const section of docSections) {
      if (section.getBoundingClientRect().top <= top) currentId = section.id
      else break
    }
    setActiveSection(currentId)
  }

  function flash(node) {
    if (!node || !node.classList) return
    node.classList.add('anno-hl')
    setTimeout(() => node.classList.remove('anno-hl'), 2500)
  }

  /** 锚点节点：章节 / 元素有 id，原型页只有 data-page */
  function targetNode(id) {
    return document.getElementById(id) || document.querySelector(`.proto-page[data-page="${id}"]`)
  }

  /** 跳到章节：标题对齐视口顶部，目录同步高亮，章节短暂描边 */
  function scrollToSection(id) {
    const anchor = document.getElementById(id)
    if (!anchor) return
    const heading = (anchor.querySelector && anchor.querySelector('h2')) || anchor
    const scroller = docScroller()
    if (scroller && scroller.contains(heading)) {
      // 只滚文档栏，避免 scrollIntoView 连带滚动外层容器
      const offset = heading.getBoundingClientRect().top - scroller.getBoundingClientRect().top
      scroller.scrollTop += offset - 12
    } else if (heading.scrollIntoView) {
      heading.scrollIntoView({ block: 'start' })
    }
    setActiveSection(id)
    flash(anchor)
  }

  /** 读取 hash：浏览器可能把中文 / 空格编码，解析失败时用原文 */
  function hashTarget() {
    const raw = (location.hash || '').replace('#', '')
    try {
      return decodeURIComponent(raw)
    } catch {
      return raw
    }
  }

  if (viewDoc) viewDoc.addEventListener('scroll', syncActiveSection, { passive: true })
  window.addEventListener('scroll', syncActiveSection, { passive: true })

  const root = document.getElementById('proto')
  if (!root) {
    // 纯文档规格：没有原型，也要让全屏、批注跳转与 hash 深链可用
    const fullscreenButton = document.getElementById('btn-fullscreen')
    if (fullscreenButton) {
      const syncFullscreenLabel = () => {
        fullscreenButton.textContent = document.fullscreenElement ? '退出全屏' : '全屏预览'
      }
      fullscreenButton.addEventListener('click', () => {
        try {
          if (!document.fullscreenElement) document.documentElement.requestFullscreen?.()
          else document.exitFullscreen?.()
        } catch {
          /* 用户拒绝全屏时保持原状 */
        }
      })
      document.addEventListener('fullscreenchange', syncFullscreenLabel)
    }
    for (const card of document.querySelectorAll('[data-anno-target]')) {
      card.addEventListener('click', () => scrollToSection(card.getAttribute('data-anno-target')))
    }
    const scrollHash = () => {
      const hash = hashTarget()
      if (hash && hash !== 'proto') scrollToSection(hash)
    }
    window.addEventListener('hashchange', scrollHash)
    syncActiveSection()
    scrollHash()
    return
  }

  const start = root.getAttribute('data-start') || ''
  const pages = {}
  root.querySelectorAll('.proto-page').forEach((page) => {
    pages[page.getAttribute('data-page')] = page
  })

  // 只有页面页签参与选中态；组件里的 data-goto 按钮不是导航页签
  const tabs = Array.from(root.querySelectorAll('.proto-tab'))
  const cards = Array.from(document.querySelectorAll('[data-anno-target]'))
  const annos = document.querySelector('.annos')
  const annoCount = document.querySelector('.anno-visible')
  const annoTotal = document.querySelector('.anno-total')
  const protoTotal = annos ? Number(annos.getAttribute('data-proto-total')) || 0 : 0
  const docTotal = annos ? Number(annos.getAttribute('data-doc-total')) || 0 : 0
  const viewport = root.querySelector('.proto-viewport')
  const fit = root.querySelector('.proto-fit')
  const stage = root.querySelector('.proto-stage')

  /** 内嵌规格：批注跳转需要的「元素 → 页面」结构，以及页面名 → 页面（原型内同名文字可点击） */
  let specData = null
  try {
    const node = document.getElementById('spec-data')
    if (node) specData = JSON.parse(node.textContent || '{}')
  } catch {
    specData = null
  }

  /** 元素 id → 所属页面 id */
  const elementPage = {}
  /** 页面名（归一化）→ 页面 id；同名只认第一个 */
  const pageByName = {}
  const specPages = (specData && specData.prototype && specData.prototype.pages) || []
  for (const page of specPages) {
    for (const element of page.elements || []) {
      if (element && element.id) elementPage[element.id] = page.id
    }
    const key = labelKey(page.name || page.id)
    if (key && !pageByName[key]) pageByName[key] = page.id
  }

  /** 文字归一化：折叠空白、忽略大小写，用于「菜单项 == 页面名」匹配 */
  function labelKey(value) {
    return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().toLowerCase()
  }

  /**
   * 从点击处向上找第一个整段文字恰好等于页面名的节点（不越过当前页）。
   * 只做精确匹配：模板里的菜单项「用户管理」命中页面「用户管理」，
   * 而「系统管理」这类分组标题、正文里偶然出现的词都不会误跳。
   */
  function autoPageId(node) {
    if (!node || !node.closest) return ''
    const scope = node.closest('.proto-page')
    if (!scope) return ''
    const control = node.closest('[data-ctrl]')
    if (control) {
      const matched = pageByName[labelKey(control.getAttribute('data-label'))]
      if (matched) return matched
    }
    let el = node
    while (el && el !== scope) {
      const matched = pageByName[labelKey(el.textContent)]
      if (matched) return matched
      el = el.parentElement
    }
    return ''
  }

  /** 跟随 data-link 取值；返回是否有可执行目标 */
  function followLink(value, transition) {
    if (value === 'back' || value === 'close') {
      back()
      return true
    }
    if (value && value.indexOf('page:') === 0) return nav(value.slice(5), transition)
    return false
  }

  /** 点击目标所在链路上的转场动画（写在元素 / 热区的 data-transition 上） */
  function transitionOf(node) {
    if (!node || !node.closest) return ''
    const holder = node.closest('[data-transition]')
    return holder ? holder.getAttribute('data-transition') || '' : ''
  }

  /** 播放一次进入动画；动画结束即移除，避免影响后续切换 */
  function playTransition(id, transition) {
    if (!transition) return
    const page = pages[id]
    if (!page) return
    const cls = 'proto-enter-' + transition
    page.classList.remove(cls)
    // 强制重排，让同名动画可以重新播放
    void page.offsetWidth
    page.classList.add(cls)
    const done = () => {
      page.classList.remove(cls)
      page.removeEventListener('animationend', done)
    }
    page.addEventListener('animationend', done)
  }

  /**
   * 热区是按坐标画的，字号 / 行高变化会让它压到别的行上。
   * 因此热区被点击时先看它下面真正盖着什么：内容自己声明了跳转（data-goto / data-link）就以内容为准。
   * 只往热区下方看，不越过热区的祖先，避免把外层元素的 link 误当成命中。
   */
  function linkBelowPoint(event, overlay) {
    if (!document.elementsFromPoint) return null
    for (const el of document.elementsFromPoint(event.clientX, event.clientY)) {
      // 热区彼此叠放时，下面那层热区也是坐标化的，不算「内容自己的语义」
      if (el.closest('.hotspot')) continue
      if (el.contains(overlay)) break
      const goto = el.closest('[data-goto]')
      if (goto && !goto.contains(overlay)) return { goto: goto.getAttribute('data-goto'), transition: transitionOf(goto) }
      const link = el.closest('[data-link]')
      if (link && !link.contains(overlay)) return { link: link.getAttribute('data-link'), transition: transitionOf(link) }
      // 透明热区不能吞掉下面控件的本地交互（页签 / 折叠 / 下拉…）
      const control = el.closest('[data-ctrl]')
      if (control && !control.contains(overlay)) return { control }
    }
    return null
  }

  /** 元素自身的直接文字（不含子元素），用来判断点击点真正压着哪段文字 */
  function ownText(el) {
    let text = ''
    for (const node of el.childNodes) {
      if (node.nodeType === 3) text += node.nodeValue
    }
    return labelKey(text)
  }

  /** 点击点下方最内层的直接文字；没有就返回空串 */
  function textBelowPoint(event, boundary) {
    if (!document.elementsFromPoint) return ''
    for (const el of document.elementsFromPoint(event.clientX, event.clientY)) {
      if (el.closest('.hotspot')) continue
      if (el.contains(boundary)) break
      const text = ownText(el)
      if (text) return text
    }
    return ''
  }

  /**
   * 热区按坐标摆放，字号变化后可能压到相邻按钮上，甚至整段落在文字之间的空隙里。
   * 以点击处真正压着的文字为准，在同一元素的热区里找标签一致、离点击点最近的那个。
   */
  function hotspotByText(event, host) {
    const text = textBelowPoint(event, host)
    if (!text || !host) return null
    let best = null
    let bestRank = 2
    let bestDist = Infinity
    for (const hotspot of host.querySelectorAll('.hotspot')) {
      const label = labelKey(hotspot.getAttribute('title'))
      if (!label) continue
      // 整段文字完全一致优先于「包含」，避免短标签误命中
      const rank = label === text ? 0 : text.indexOf(label) >= 0 ? 1 : -1
      if (rank < 0) continue
      const rect = hotspot.getBoundingClientRect()
      const dx = Math.max(rect.left - event.clientX, 0, event.clientX - rect.right)
      const dy = Math.max(rect.top - event.clientY, 0, event.clientY - rect.bottom)
      const dist = dx * dx + dy * dy
      if (rank < bestRank || (rank === bestRank && dist < bestDist)) {
        best = hotspot
        bestRank = rank
        bestDist = dist
      }
    }
    return best
  }

  /** 叠加层栈：栈底是当前整页，栈上是弹窗 / 抽屉 */
  let stack = start ? [start] : []
  /** 整页跳转历史 */
  let history = []
  let basePage = start

  function isOverlay(id) {
    const page = pages[id]
    return Boolean(page && page.getAttribute('data-overlay') === 'true')
  }

  function current() {
    return stack.length ? stack[0] : basePage
  }

  /** 批注锚点属于哪一页（章节返回 ''） */
  function pageOfTarget(targetId) {
    if (elementPage[targetId]) return elementPage[targetId]
    return pages[targetId] ? targetId : ''
  }

  function pageSize(id) {
    const page = pages[id]
    if (!page) return null
    return {
      w: Number(page.getAttribute('data-w')) || page.offsetWidth || 1440,
      h: Number(page.getAttribute('data-h')) || page.offsetHeight || 900,
    }
  }

  function fitPage() {
    if (!viewport || !fit || !stage) return
    const base = pageSize(current()) || pageSize(start)
    if (!base) return
    const cs = getComputedStyle(viewport)
    let availableW = viewport.clientWidth - parseFloat(cs.paddingLeft || 0) - parseFloat(cs.paddingRight || 0)
    let availableH = viewport.clientHeight - parseFloat(cs.paddingTop || 0) - parseFloat(cs.paddingBottom || 0)
    if (!availableW || !availableH) {
      availableW = base.w
      availableH = base.h
    }
    const scale = Math.min(2, Math.max(0.2, Math.min(availableW / base.w, availableH / base.h)))
    fit.style.width = `${base.w * scale}px`
    fit.style.height = `${base.h * scale}px`
    stage.style.width = `${base.w}px`
    stage.style.height = `${base.h}px`
    stage.style.transform = `scale(${scale})`
  }

  function filterAnnotations() {
    const inDoc = Boolean(layout && layout.getAttribute('data-view') === 'doc')
    const visiblePage = stack.length ? stack[stack.length - 1] : current()
    let shown = 0
    for (const card of cards) {
      const kind = card.getAttribute('data-anno-kind')
      const target = card.getAttribute('data-anno-target')
      const hit = kind === 'document' ? inDoc : (!inDoc && pageOfTarget(target) === visiblePage)
      card.hidden = !hit
      if (hit) shown += 1
    }
    if (annoCount) annoCount.textContent = String(shown)
    if (annoTotal) annoTotal.textContent = String(inDoc ? docTotal : protoTotal)
  }

  function render() {
    Object.keys(pages).forEach((id) => pages[id].classList.remove('active'))
    stack.forEach((id) => {
      if (pages[id]) pages[id].classList.add('active')
    })
    const top = stack[0]
    tabs.forEach((button) => button.classList.toggle('active', button.getAttribute('data-goto') === top))
    fitPage()
    filterAnnotations()
  }

  function nav(id, transition) {
    // 多页面工程里目标页可能是另一份文档：交给 adapter 做真实文件跳转
    if (!pages[id]) {
      if (adapter && typeof adapter.navigate === 'function') {
        adapter.navigate(id)
        return true
      }
      return false
    }
    if (isOverlay(id)) {
      // 同一个弹层重复打开不叠第二层：返回一次就应该回到下层
      if (stack[stack.length - 1] !== id) stack.push(id)
    } else {
      if (stack[0] !== id) history.push(stack[0])
      stack = [id]
      basePage = id
    }
    render()
    playTransition(id, transition)
    return true
  }

  function back() {
    if (stack.length > 1) {
      stack.pop()
    } else if (history.length) {
      const previous = history.pop()
      stack = [previous]
      basePage = previous
    } else if (adapter && typeof adapter.back === 'function') {
      // 多页面工程：没有页内历史时退回浏览器历史（或索引页）
      adapter.back()
      return
    } else {
      stack = [start]
      basePage = start
    }
    render()
  }

  function jumpTo(id) {
    if (!id) return
    const pageId = pageOfTarget(id)
    if (pageId && pages[pageId]) {
      setView('proto')
      nav(pageId)
      flash(targetNode(id))
      return
    }
    setView('doc')
    scrollToSection(id)
  }

  function setView(view) {
    if (!layout || (view !== 'proto' && view !== 'doc')) return
    layout.setAttribute('data-view', view)
    const buttons = document.querySelectorAll('[data-view-btn]')
    for (const button of buttons) button.classList.toggle('active', button.getAttribute('data-view-btn') === view)
    if (view === 'proto') fitPage()
    filterAnnotations()
    if (view === 'doc') syncActiveSection()
  }

  function setFullscreen(on, gesture) {
    if (on) setView('proto')
    on = Boolean(on)
    root.classList.toggle('proto-fs', on)
    if (document.body) document.body.classList.toggle('proto-fs', on)
    const exit = root.querySelector('[data-proto-fs-exit]')
    if (exit) exit.hidden = !on
    const button = document.getElementById('btn-fullscreen')
    if (button) button.textContent = on ? '退出全屏' : '全屏预览'
    fitPage()
    // 自动预览只应用样式；真实全屏必须由用户手势触发，否则浏览器会拦截
    if (!gesture) return
    try {
      if (on && !document.fullscreenElement && document.documentElement.requestFullscreen) {
        const pending = document.documentElement.requestFullscreen()
        if (pending && pending.catch) pending.catch(() => {})
      } else if (!on && document.fullscreenElement && document.exitFullscreen) {
        const pending = document.exitFullscreen()
        if (pending && pending.catch) pending.catch(() => {})
      }
    } catch {
      /* 用户拒绝全屏时保持内联全屏样式 */
    }
  }

  function toggleFullscreen() {
    setFullscreen(!root.classList.contains('proto-fs'), true)
  }

  /* ---------------- 控件交互（菜单 / 按钮 / 页签） ---------------- */

  /** 选中态样式族：只互换颜色 / 背景 / 字重等状态属性，内边距与尺寸保持各自不变 */
  const STATE_FAMILIES = [
    ['background', 'background-color', 'background-image', 'background-position', 'background-size'],
    ['color'],
    ['border-color', 'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color', 'border', 'border-top', 'border-right', 'border-bottom', 'border-left'],
    ['font-weight'],
    ['box-shadow'],
    ['opacity'],
  ]

  function cssEscape(value) {
    if (window.CSS && CSS.escape) return CSS.escape(String(value))
    return String(value).replace(/["\\]/g, '\\$&')
  }

  function styleDecls(node) {
    return String(node.getAttribute('style') || '')
      .split(';')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((text) => {
        const at = text.indexOf(':')
        return { prop: at < 0 ? text.toLowerCase() : text.slice(0, at).trim().toLowerCase(), text }
      })
  }

  function swapFamily(a, b, props) {
    const da = styleDecls(a)
    const db = styleDecls(b)
    const own = (list) => list.filter((d) => props.indexOf(d.prop) >= 0).map((d) => d.text)
    const keep = (list) => list.filter((d) => props.indexOf(d.prop) < 0).map((d) => d.text)
    const aOwn = own(da)
    const bOwn = own(db)
    if (!aOwn.length && !bOwn.length) return
    a.setAttribute('style', keep(da).concat(bOwn).join(';'))
    b.setAttribute('style', keep(db).concat(aOwn).join(';'))
  }

  function swapState(a, b) {
    if (!a || !b || a === b) return
    for (const family of STATE_FAMILIES) swapFamily(a, b, family)
  }

  function scopeOf(node) {
    return node.closest('.el') || node.closest('.proto-page') || document
  }

  /** 有展开的面板时允许溢出元素框（下拉菜单 / 折叠内容），否则恢复裁切 */
  function syncOverflow(scope) {
    const element = scope && scope.closest ? scope.closest('.el') : null
    if (!element) return
    // 先恢复上一次为展开面板放开的裁切
    for (const node of element.querySelectorAll('[data-ctrl-overflow]')) {
      node.style.overflow = node.getAttribute('data-ctrl-overflow') || ''
      node.removeAttribute('data-ctrl-overflow')
    }
    const open = Array.from(element.querySelectorAll('[data-ctrl-panel]')).some((panel) => !panel.hidden)
    element.style.overflow = open ? 'visible' : ''
    element.style.zIndex = open ? '20' : ''
    if (!open) return
    // 组件自己的外层容器常带 overflow:hidden，逐层放开直到元素根
    for (const panel of element.querySelectorAll('[data-ctrl-panel]:not([hidden])')) {
      let node = panel.parentElement
      while (node && node !== element) {
        const style = getComputedStyle(node)
        if (style.overflow === 'hidden' || style.overflowY === 'hidden') {
          node.setAttribute('data-ctrl-overflow', node.style.overflow || '')
          node.style.overflow = 'visible'
        }
        node = node.parentElement
      }
    }
  }

  /** 同组互斥：选中态样式互换，受控面板跟着显示 / 隐藏 */
  function activateGroup(control) {
    const group = control.getAttribute('data-toggle-group') || ''
    const scope = scopeOf(control)
    const members = group
      ? Array.from(scope.querySelectorAll('[data-toggle-group="' + cssEscape(group) + '"]'))
      : [control]
    const previous = members.find((member) => member.getAttribute('data-active') === 'true') || null
    for (const member of members) {
      const on = member === control
      if (on) member.setAttribute('data-active', 'true')
      else member.removeAttribute('data-active')
      member.classList.toggle('ctrl-active', on)
      const panelId = member.getAttribute('data-panel')
      if (!panelId) continue
      const panel = scope.querySelector('[data-ctrl-panel="' + cssEscape(panelId) + '"]')
      if (panel) panel.hidden = !on
    }
    // 下拉选项：选中后把值写回触发器并收起菜单
    const optionValue = control.getAttribute('data-option-value')
    if (optionValue != null) {
      const display = scope.querySelector('[data-select-value]')
      if (display) display.textContent = optionValue
    }
    const closePanel = control.getAttribute('data-close-panel')
    if (closePanel) {
      const panel = scope.querySelector('[data-ctrl-panel="' + cssEscape(closePanel) + '"]')
      if (panel) panel.hidden = true
      for (const trigger of scope.querySelectorAll('[data-panel="' + cssEscape(closePanel) + '"]')) {
        trigger.setAttribute('data-open', 'false')
        trigger.setAttribute('aria-expanded', 'false')
      }
    }
    swapState(previous, control)
    syncOverflow(scope)
  }

  /** 展开 / 收起：切换受控面板、箭头与 aria-expanded */
  function toggleOpen(control) {
    const scope = scopeOf(control)
    const panelId = control.getAttribute('data-panel') || ''
    const panel = panelId ? scope.querySelector('[data-ctrl-panel="' + cssEscape(panelId) + '"]') : null
    const open = panel ? panel.hidden : control.getAttribute('data-open') !== 'true'
    if (panel) panel.hidden = !open
    control.setAttribute('data-open', open ? 'true' : 'false')
    control.setAttribute('aria-expanded', open ? 'true' : 'false')
    const caret = control.querySelector('[data-caret]')
    if (caret) caret.textContent = open ? '▾' : '▸'
    syncOverflow(scope)
  }

  function stepControl(control) {
    const scope = scopeOf(control)
    // 一个组件里可能有多个步进器：从控件向上找最近的、带步进值的容器，避免全更新第一个
    let host = control.parentElement
    let value = null
    while (host && host !== scope) {
      value = host.querySelector('[data-step-value]')
      if (value) break
      host = host.parentElement
    }
    if (!value) value = scope.querySelector('[data-step-value]')
    if (!value) return
    const delta = Number(control.getAttribute('data-step')) || 0
    let next = (Number(value.textContent) || 0) + delta
    // 只有显式声明了边界才夹取；缺省表示无界，不能把 null 当成 0
    if (control.hasAttribute('data-step-min')) {
      const min = Number(control.getAttribute('data-step-min'))
      if (Number.isFinite(min)) next = Math.max(min, next)
    }
    if (control.hasAttribute('data-step-max')) {
      const max = Number(control.getAttribute('data-step-max'))
      if (Number.isFinite(max)) next = Math.min(max, next)
    }
    value.textContent = String(next)
  }

  let hintTimer = null

  /** 控件可读名：优先 data-label，其次可见文字 */
  function labelOf(control) {
    return control.getAttribute('data-label')
      || String(control.textContent || '').replace(/\s+/g, ' ').trim()
      || control.getAttribute('data-ctrl')
      || '控件'
  }

  /** 没有目标时的可见反馈：贴在控件上方的小提示，不打断浏览 */
  function showHint(control, message) {
    const label = labelOf(control)
    const previous = document.querySelector('.ctrl-hint')
    if (previous) previous.remove()
    const hint = document.createElement('div')
    hint.className = 'ctrl-hint'
    hint.textContent = message || (label ? '「' + label + '」还没有配置跳转' : '这个控件还没有配置跳转')
    document.body.appendChild(hint)
    const rect = control.getBoundingClientRect()
    const left = Math.max(8, Math.min(window.innerWidth - hint.offsetWidth - 8, rect.left + rect.width / 2 - hint.offsetWidth / 2))
    const top = Math.max(8, rect.top - hint.offsetHeight - 8)
    hint.style.left = left + 'px'
    hint.style.top = top + 'px'
    if (hintTimer) clearTimeout(hintTimer)
    hintTimer = setTimeout(() => hint.remove(), 1800)
  }

  /** 执行控件交互：显式跳转 → 本地切换 → 通用反馈，任何控件都有响应 */
  function activateControl(control) {
    if (!control) return false
    const goto = control.getAttribute('data-goto')
    if (goto) {
      setView('proto')
      if (!nav(goto, transitionOf(control))) showHint(control, `「${labelOf(control)}」的目标页面不存在`)
      return true
    }
    // 地图区域 / 返回与鼠标点击保持同一优先级
    if (control.hasAttribute('data-drill-back')) {
      drillBack(control.closest('.map-drill'))
      return true
    }
    const drillKey = control.getAttribute('data-drill')
    if (drillKey) {
      drillTo(control.closest('.map-drill'), drillKey)
      return true
    }
    const link = control.getAttribute('data-link')
    if (link) {
      if (!followLink(link, transitionOf(control))) showHint(control, `「${labelOf(control)}」的跳转目标不可用`)
      return true
    }
    const act = control.getAttribute('data-act') || 'nav'
    // 显式声明的本地动作优先于按页面名猜测：组件说“这是本地切换”，就不能被同名页面带跑
    if (act === 'fullscreen') {
      setFullscreen(!root.classList.contains('proto-fs'), true)
      return true
    }
    if (act === 'step') {
      stepControl(control)
      return true
    }
    if (act === 'hide') {
      const card = control.closest('[data-card]') || control.closest('.el')
      if (card) card.hidden = true
      return true
    }
    if (act === 'local') {
      control.classList.add('ctrl-pulse')
      setTimeout(() => control.classList.remove('ctrl-pulse'), 320)
      return true
    }
    // 控件文字与页面名一致时优先跳转（菜单项 / 页签 / 面包屑的默认行为；展开类控件先展开）
    const toggle = control.getAttribute('data-toggle')
    if ((act === 'nav' || (act === 'toggle' && toggle === 'group')) && toggle !== 'open') {
      const auto = autoPageId(control)
      if (auto) {
        nav(auto, transitionOf(control))
        return true
      }
    }
    if (toggle === 'open') {
      toggleOpen(control)
      return true
    }
    if (toggle === 'group') {
      activateGroup(control)
      return true
    }
    showHint(control)
    return true
  }

  /** 补上可点击、可聚焦、可键盘激活的语义 */
  function prepareControls() {
    for (const control of root.querySelectorAll('[data-ctrl]')) {
      control.setAttribute('role', 'button')
      if (!control.hasAttribute('tabindex')) control.setAttribute('tabindex', '0')
      control.classList.add('ui-ctrl')
      if (control.getAttribute('data-toggle') === 'open') {
        const open = control.getAttribute('data-open') !== 'false'
        control.setAttribute('aria-expanded', open ? 'true' : 'false')
        const caret = control.querySelector('[data-caret]')
        if (caret && !caret.textContent.trim()) caret.textContent = open ? '▾' : '▸'
      }
      if (control.getAttribute('data-toggle') === 'group' && control.getAttribute('data-active') === 'true') {
        control.classList.add('ctrl-active')
      }
    }
  }

  /* ---------------- 地图下钻 ---------------- */
  /** 每个地图容器自己的下钻栈：记录进入下一层前的 HTML 与标题，支持逐层返回 */
  function drillStackOf(box) {
    if (!Array.isArray(box.__drillStack)) box.__drillStack = []
    return box.__drillStack
  }

  function drillTo(box, key) {
    if (!box || !key) return
    const template = box.querySelector(`template[data-map-template="${key}"]`)
    if (!template) return
    const mapStage = box.querySelector('.map-drill-stage')
    const name = box.querySelector('.map-drill-name')
    if (!mapStage) return
    drillStackOf(box).push({
      html: mapStage.innerHTML,
      label: name ? name.textContent : '',
    })
    mapStage.innerHTML = template.innerHTML
    const label = template.getAttribute('data-map-label') || key
    if (name) name.textContent = label
    const backBtn = box.querySelector('.map-drill-back')
    if (backBtn) backBtn.hidden = false
    prepareControls()
  }

  function drillBack(box) {
    if (!box) return
    const stack = drillStackOf(box)
    const previous = stack.pop()
    if (!previous) return
    const mapStage = box.querySelector('.map-drill-stage')
    if (mapStage) mapStage.innerHTML = previous.html
    const name = box.querySelector('.map-drill-name')
    if (name) name.textContent = previous.label
    if (!stack.length) {
      const backBtn = box.querySelector('.map-drill-back')
      if (backBtn) backBtn.hidden = true
    }
    prepareControls()
  }

  /* ---------------- 事件 ---------------- */
  root.addEventListener('click', (event) => {
    const target = event.target
    if (target.closest('[data-proto-back]')) return back()
    if (target.closest('[data-proto-reset]')) {
      stack = [start]
      basePage = start
      history = []
      render()
      return
    }
    if (target.closest('[data-proto-fs-exit]')) return setFullscreen(false, true)
    // 热区优先找它下面真正压着的语义跳转；没有才按热区自己的 link 走
    const hotspot = target.closest('.hotspot')
    const below = hotspot ? linkBelowPoint(event, hotspot) : null
    if (below && (below.goto != null || below.link != null)) {
      event.preventDefault()
      if (below.goto != null) {
        setView('proto')
        nav(below.goto, below.transition)
      } else {
        followLink(below.link, below.transition)
      }
      return
    }
    // 热区压在别的文字上时，按文字找对应标签的热区，而不是按错位的矩形
    const host = target.closest('.el')
    const named = host ? hotspotByText(event, host) : null
    const namedLink = named ? named.getAttribute('data-link') : null
    if (namedLink != null) {
      event.preventDefault()
      followLink(namedLink, named.getAttribute('data-transition') || '')
      return
    }
    // 透明热区下面是可本地操作的控件（页签 / 折叠 / 下拉…）时交给控件
    if (below && below.control) {
      event.preventDefault()
      activateControl(below.control)
      return
    }
    const goto = target.closest('[data-goto]')
    if (goto) {
      event.preventDefault()
      setView('proto')
      nav(goto.getAttribute('data-goto'), transitionOf(goto))
      return
    }
    const drillBackBtn = target.closest('[data-drill-back]')
    if (drillBackBtn) return drillBack(drillBackBtn.closest('.map-drill'))
    const drillRegion = target.closest('[data-drill]')
    if (drillRegion) return drillTo(drillRegion.closest('.map-drill'), drillRegion.getAttribute('data-drill'))
    const linked = target.closest('[data-link]')
    if (linked) {
      followLink(linked.getAttribute('data-link'), transitionOf(linked))
      event.preventDefault()
      return
    }
    // 控件兜底：页签 / 折叠 / 菜单互斥 / 步进 / 无目标提示，任何菜单和按钮都有响应
    const control = target.closest('[data-ctrl]')
    if (control) {
      event.preventDefault()
      activateControl(control)
      return
    }
    // 没有显式交互时按名匹配：原型内文字（如左侧菜单项）与页面名一致就跳过去
    const auto = autoPageId(target)
    if (auto) {
      event.preventDefault()
      nav(auto, transitionOf(target))
    }
  })

  root.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return
    const control = event.target.closest ? event.target.closest('[data-ctrl]') : null
    if (!control) return
    event.preventDefault()
    activateControl(control)
  })

  if (layout) {
    document.addEventListener('click', (event) => {
      const target = event.target
      const viewButton = target.closest('[data-view-btn]')
      if (viewButton) {
        setView(viewButton.getAttribute('data-view-btn'))
        window.scrollTo(0, 0)
        return
      }
      const viewLink = target.closest('[data-view-link]')
      if (viewLink) {
        const href = viewLink.getAttribute('href') || ''
        if (href.charAt(0) === '#') {
          event.preventDefault()
          setView('doc')
          scrollToSection(href.slice(1))
        } else {
          setView(viewLink.getAttribute('data-view-link'))
        }
      }
      // 文档章节里的「对应原型」按钮在 #proto 之外，必须在这里处理
      const goto = target.closest('[data-goto]')
      if (goto && !root.contains(goto)) {
        event.preventDefault()
        setView('proto')
        nav(goto.getAttribute('data-goto'), transitionOf(goto))
        return
      }
      const anno = target.closest('[data-anno-target]')
      if (anno) jumpTo(anno.getAttribute('data-anno-target'))
    })
  }

  const fullscreenButton = document.getElementById('btn-fullscreen')
  if (fullscreenButton) fullscreenButton.addEventListener('click', toggleFullscreen)
  window.addEventListener('resize', fitPage)
  window.addEventListener('fullscreenchange', () => {
    if (root.classList.contains('proto-fs') && !document.fullscreenElement) setFullscreen(false)
  })
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && root.classList.contains('proto-fs')) setFullscreen(false)
  })

  function applyHash() {
    const hash = hashTarget()
    if (!hash) return
    if (hash === 'proto') {
      setView('proto')
      return
    }
    const node = targetNode(hash)
    if (!node) {
      // 深链指向另一份页面文档（或其中的元素）时，多页面工程交给 adapter 跳转
      if (adapter && typeof adapter.navigate === 'function') {
        const owner = elementPage[hash]
        if (owner) adapter.navigate(owner, hash)
        else if (specPages.some((page) => page.id === hash)) adapter.navigate(hash)
      }
      return
    }
    const pageId = pageOfTarget(hash)
    if (pageId && pages[pageId]) {
      setView('proto')
      nav(pageId)
      flash(node)
    } else {
      setView('doc')
      scrollToSection(hash)
    }
  }

  if (layout) setView(layout.getAttribute('data-view') || 'proto')
  prepareControls()
  render()
  syncActiveSection()
  window.addEventListener('hashchange', applyHash)
  applyHash()
  if (location.search && location.search.indexOf('preview') >= 0) setFullscreen(true)
}
