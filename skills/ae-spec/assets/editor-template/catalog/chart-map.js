import { esc, fmt, num, ctrl } from './_helpers.js'
import { MAP_OPTIONS, alpha, childMapsOf, mapForRegion, resolveMap } from './_geo.js'

/**
 * 通用地图渲染（供「地图」图表与「大屏地图」共用）。
 * 区域交互两种方式：
 *   regionLinks  { "广东省": { type: "page", pageId: "..." } }  显式跳转 / 弹窗 / 关闭
 *   drill        ["guangdong", "chongqing"]                    内嵌的下钻目标地图 key
 * 区域名能匹配到已内嵌的下钻地图时优先生效（点省进省），否则用 regionLinks。
 */

/** 渲染一张地图的 SVG（不含外框），regions 可点击 */
export function mapSvg(map, options) {
  const {
    theme = 'light', accent = '#3b6ef5', palette = [], style = 'area',
    showLabels = true, highlight = [], values = {},
    embedded = new Set(), props = {}, markerSvg = '',
  } = options

  const valueMax = Object.keys(values).reduce((max, key) => Math.max(max, num(values[key], 0)), 0) || 1
  const stroke = theme === 'dark' ? 'rgba(148,197,255,.55)' : '#ffffff'
  const labelColor = theme === 'dark' ? '#cfe4ff' : '#475569'
  const labelSize = Math.max(7, Math.min(12, Math.round(map.width / 105)))
  const links = props.regionLinks && typeof props.regionLinks === 'object' ? props.regionLinks : {}

  const pickColor = (region, index) => {
    const active = highlight.includes(region.name)
    if (style === 'single') {
      if (theme === 'dark') return active ? alpha(accent, 0.72) : alpha(accent, 0.16)
      // 浅底：实色填充 + 白描边，保证在白色页面上看得清
      return active ? accent : alpha(accent, 0.3)
    }
    if (style === 'heat') {
      const ratio = Math.min(1, Math.max(0, num(values[region.name], 0) / valueMax))
      return alpha(accent, (theme === 'dark' ? 0.14 : 0.1) + ratio * (theme === 'dark' ? 0.78 : 0.8))
    }
    // area：用户显式给了色板才用彩虹配色，否则按主色深浅分层，跟着页面底色走
    if (palette.length) return palette[index % palette.length]
    const step = 0.14
    const base = theme === 'dark' ? 0.16 : 0.22
    const level = (index % 5) * step
    return active ? alpha(accent, theme === 'dark' ? 0.78 : 0.72) : alpha(accent, Math.min(0.62, base + level))
  }

  const body = map.regions
    .map((region, index) => {
      const active = highlight.includes(region.name)
      const fill = pickColor(region, index)
      const drillTarget = mapForRegion(region.name)
      const canDrill = drillTarget && embedded.has(drillTarget.key)
      const link = links[region.name]
      const attrs = [`data-region="${esc(region.name)}"`]
      if (canDrill) attrs.push(`data-drill="${esc(drillTarget.key)}"`)
      if (link && typeof link === 'object' && link.type) {
        attrs.push(`data-link="${esc(link.type === 'page' && link.pageId ? `page:${link.pageId}` : link.type)}"`)
      }
      if (canDrill || (link && link.type)) {
        attrs.push(ctrl('map-region', region.name, { act: canDrill ? 'toggle' : 'nav' }))
        attrs.push('style="cursor:pointer"')
      }
      const path = `<path d="${region.d}" fill="${fill}" stroke="${stroke}" stroke-width="${fmt(active ? 1.8 : 0.8)}" stroke-opacity="${active ? 1 : 0.7}" ${attrs.join(' ')}><title>${esc(region.name)}${values[region.name] != null ? '：' + esc(values[region.name]) : ''}</title></path>`
      if (!showLabels || !region.name || !region.center) return path
      return path + `<text x="${fmt(region.center[0])}" y="${fmt(region.center[1])}" font-size="${labelSize}" fill="${labelColor}" text-anchor="middle" dominant-baseline="middle" pointer-events="none">${esc(region.name)}</text>`
    })
    .join('')

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${fmt(map.width)} ${fmt(map.height)}" width="100%" height="100%" preserveAspectRatio="xMidYMid meet" role="img">${body}${markerSvg}</svg>`
}

/**
 * 渲染带下钻的地图容器：当前地图 + 若干内嵌的下钻目标（放 <template>，不占布局）。
 * 运行时点区域即用对应模板替换当前 SVG，永不发网络请求。
 */
export function mapDrillContainer(map, options) {
  const embedded = new Set(options.drillKeys || [])
  const dark = options.theme === 'dark'
  const current = mapSvg(map, { ...options, embedded })

  const templates = [...embedded]
    .map((key) => {
      const child = mapForRegion(key)
      if (!child) return ''
      return `<template data-map-template="${esc(key)}" data-map-label="${esc(child.label)}">${mapSvg(child, {
        ...options,
        highlight: [],
        values: {},
        embedded: new Set(childMapsOf(key).map((m) => m.key)),
        props: options.props,
      })}</template>`
    })
    .join('')

  const parentMap = map.parent ? mapForRegion(map.parent) : null
  const back = parentMap
    ? `<template data-map-template="__back" data-map-label="${esc(parentMap.label)}">${mapSvg(parentMap, { ...options, highlight: [], values: {}, embedded, props: options.props })}</template>`
    : ''

  return `<div class="map-drill" data-map-key="${esc(map.key)}" data-map-parent="${esc(map.parent || '')}" style="position:relative;width:100%;height:100%">` +
    `<div class="map-drill-stage" style="width:100%;height:100%">${current}</div>` +
    '<div class="map-drill-bar" style="position:absolute;left:6px;bottom:6px;display:flex;gap:6px;align-items:center;font-size:11px">' +
    `<span class="map-drill-name" style="padding:1px 8px;border-radius:10px;background:${dark ? 'rgba(88,200,255,.18)' : 'rgba(59,110,245,.1)'};color:${dark ? '#bfe3ff' : '#3b6ef5'}">${esc(map.label)}</span>` +
    `<span class="map-drill-back" data-drill-back="1" ${ctrl('map-back', '返回上级', { act: 'local' })} style="cursor:pointer;padding:1px 8px;border-radius:10px;border:1px solid ${dark ? 'rgba(120,160,220,.4)' : '#d0d7e6'};color:${dark ? '#cbd5e1' : '#374151'}"${map.parent ? '' : ' hidden'}>← 返回</span>` +
    '</div>' + templates + back + '</div>'
}

export default {
  id: 'chart-map',
  kind: 'chart',
  group: '图表',
  name: '地图',
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><path d="M2 4l4-1 4 1.4 4-1.4v9l-4 1.4L6 12l-4 1.4z" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/><path d="M6 3v9M10 4.4v9" stroke="currentColor" stroke-width="1.1"/></svg>',
  size: { w: 720, h: 560 },
  defaultProps: {
    title: '',
    map: 'china',
    style: 'area',
    accent: '#3b6ef5',
    colors: [],
    highlight: ['广东省', '江苏省', '浙江省', '四川省', '重庆市'],
    values: {},
    showLabels: true,
    drill: [],
    regionLinks: {},
  },
  propSchema: [
    { key: 'map', label: '地图', type: 'select', options: MAP_OPTIONS },
    { key: 'title', label: '标题', type: 'text' },
    { key: 'style', label: '配色方式', type: 'select', options: ['area', 'single', 'heat'] },
    { key: 'accent', label: '主色', type: 'color' },
    { key: 'showLabels', label: '显示区域名', type: 'boolean', group: '显示' },
    { key: 'highlight', label: '高亮区域 JSON', type: 'json', group: '数据' },
    { key: 'values', label: '区域数值 JSON', type: 'json', group: '数据' },
    { key: 'regionLinks', label: '区域跳转 JSON', type: 'json', group: '交互' },
    { key: 'drill', label: '下钻地图 JSON（如 ["guangdong"]）', type: 'json', group: '交互' },
    { key: 'colors', label: '色板 JSON（留空跟随主色）', type: 'json', group: '样式' },
  ],
  render(props, ctx) {
    const theme = ctx && ctx.theme === 'dark' ? 'dark' : 'light'
    const map = resolveMap(props)
    const drillKeys = Array.isArray(props.drill) ? props.drill.map(String) : []
    const body = mapDrillContainer(map, {
      theme,
      accent: props.accent || '#3b6ef5',
      palette: Array.isArray(props.colors) ? props.colors : [],
      style: props.style === 'single' || props.style === 'heat' ? props.style : 'area',
      showLabels: props.showLabels !== false,
      highlight: Array.isArray(props.highlight) ? props.highlight.map(String) : [],
      values: props.values && typeof props.values === 'object' ? props.values : {},
      drillKeys,
      props,
    })

    if (!props.title) return body
    return `<div style="position:relative;width:100%;height:100%">${body}<span style="position:absolute;left:4px;top:1px;font-size:13px;font-weight:600;color:${theme === 'dark' ? '#e6f0ff' : '#1f2430'}">${fieldTitle(props.title)}</span></div>`
  },
}

/** 标题用 data-prop 标记，编辑器里可就地改字 */
function fieldTitle(text) {
  return `<span class="cfield" data-prop="title">${esc(text)}</span>`
}
