/**
 * 导出页（dist/spec.html）的原型运行时。
 *
 * 构建期以内联函数形式塞进 HTML：`(<runPrototype 的源码>)()`。
 * 因此这里必须**完全自包含**：不 import、不引用模块作用域变量，只依赖 DOM 与内嵌的 spec-data。
 *
 * 职责：页面页签 / 跳转历史 / 弹窗与抽屉叠加 / 返回与关闭 / 地图下钻 / 未打开全屏时不调用全屏 API /
 * 视图（原型 / 文档）切换 / 批注按「锚点类型 + 当前页」过滤 / hash 深链。
 */

export function runPrototype() {
  const root = document.getElementById('proto')
  if (!root) return

  const layout = document.querySelector('.layout')
  const start = root.getAttribute('data-start') || ''
  const pages = {}
  root.querySelectorAll('.proto-page').forEach((page) => {
    pages[page.getAttribute('data-page')] = page
  })

  const tabs = Array.from(root.querySelectorAll('[data-goto]'))
  const cards = Array.from(document.querySelectorAll('[data-anno-target]'))
  const annoCount = document.querySelector('.anno-visible')
  const viewport = root.querySelector('.proto-viewport')
  const fit = root.querySelector('.proto-fit')
  const stage = root.querySelector('.proto-stage')

  /** 内嵌规格：只保留批注过滤与跳转需要的 id 结构 */
  let specData = null
  try {
    const node = document.getElementById('spec-data')
    if (node) specData = JSON.parse(node.textContent || '{}')
  } catch {
    specData = null
  }

  const sectionIds = new Set((specData && specData.sections) || [])
  /** 元素 id → 所属页面 id */
  const elementPage = {}
  const specPages = (specData && specData.prototype && specData.prototype.pages) || []
  for (const page of specPages) {
    for (const element of page.elements || []) elementPage[element.id] = page.id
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

  function nav(id) {
    if (!pages[id]) return
    if (isOverlay(id)) {
      stack.push(id)
    } else {
      if (stack[0] !== id) history.push(stack[0])
      stack = [id]
      basePage = id
    }
    render()
  }

  function back() {
    if (stack.length > 1) {
      stack.pop()
    } else if (history.length) {
      const previous = history.pop()
      stack = [previous]
      basePage = previous
    } else {
      stack = [start]
      basePage = start
    }
    render()
  }

  function jumpTo(id) {
    if (!id || !specData || !specData.prototype) return
    const pageId = pageOfTarget(id)
    if (pageId && pages[pageId]) {
      setView('proto')
      nav(pageId)
      const node = document.getElementById(id)
      if (node) {
        node.classList.add('anno-hl')
        setTimeout(() => node.classList.remove('anno-hl'), 2500)
      }
      return
    }
    setView('doc')
    const anchor = document.getElementById(id)
    if (anchor && anchor.scrollIntoView) anchor.scrollIntoView({ block: 'center' })
  }

  function setView(view) {
    if (!layout || (view !== 'proto' && view !== 'doc')) return
    layout.setAttribute('data-view', view)
    const buttons = document.querySelectorAll('[data-view-btn]')
    for (const button of buttons) button.classList.toggle('active', button.getAttribute('data-view-btn') === view)
    if (view === 'proto') fitPage()
    filterAnnotations()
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

  /* ---------------- 地图下钻 ---------------- */
  function drillTo(box, key) {
    if (!box || !key) return
    const template = box.querySelector(`template[data-map-template="${key}"]`)
    if (!template) return
    const mapStage = box.querySelector('.map-drill-stage')
    const name = box.querySelector('.map-drill-name')
    if (!mapStage) return
    if (!box.getAttribute('data-origin-html')) {
      box.setAttribute('data-origin-html', mapStage.innerHTML)
      box.setAttribute('data-origin-label', name ? name.textContent : '')
    }
    mapStage.innerHTML = template.innerHTML
    const label = template.getAttribute('data-map-label') || key
    if (name) name.textContent = label
    const backBtn = box.querySelector('.map-drill-back')
    if (backBtn) backBtn.hidden = false
  }

  function drillBack(box) {
    if (!box) return
    const origin = box.getAttribute('data-origin-html')
    if (origin == null) return
    const mapStage = box.querySelector('.map-drill-stage')
    if (mapStage) mapStage.innerHTML = origin
    const label = box.getAttribute('data-origin-label')
    box.removeAttribute('data-origin-html')
    box.removeAttribute('data-origin-label')
    const name = box.querySelector('.map-drill-name')
    if (name) name.textContent = label || box.getAttribute('data-map-key') || ''
    if (!box.getAttribute('data-map-parent')) {
      const backBtn = box.querySelector('.map-drill-back')
      if (backBtn) backBtn.hidden = true
    }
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
    const goto = target.closest('[data-goto]')
    if (goto) {
      setView('proto')
      nav(goto.getAttribute('data-goto'))
      return
    }
    const drillBackBtn = target.closest('[data-drill-back]')
    if (drillBackBtn) return drillBack(drillBackBtn.closest('.map-drill'))
    const drillRegion = target.closest('[data-drill]')
    if (drillRegion) return drillTo(drillRegion.closest('.map-drill'), drillRegion.getAttribute('data-drill'))
    const linked = target.closest('[data-link]')
    if (linked) {
      const value = linked.getAttribute('data-link')
      if (value === 'back' || value === 'close') back()
      else if (value.indexOf('page:') === 0) nav(value.slice(5))
      event.preventDefault()
    }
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
      if (viewLink) setView(viewLink.getAttribute('data-view-link'))
      // 文档章节里的「对应原型」按钮在 #proto 之外，必须在这里处理
      const goto = target.closest('[data-goto]')
      if (goto && !root.contains(goto)) {
        setView('proto')
        nav(goto.getAttribute('data-goto'))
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
    const hash = (location.hash || '').replace('#', '')
    if (!hash) return
    if (hash === 'proto') {
      setView('proto')
      return
    }
    if (document.getElementById(hash)) setView('doc')
  }

  if (layout) setView(layout.getAttribute('data-view') || 'proto')
  render()
  window.addEventListener('hashchange', applyHash)
  applyHash()
  if (location.search && location.search.indexOf('preview') >= 0) setFullscreen(true)
}
