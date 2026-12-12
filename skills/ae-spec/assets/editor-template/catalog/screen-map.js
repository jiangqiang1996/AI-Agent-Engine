import { esc, fmt, num, cssValue } from './_helpers.js'
import { MAP_OPTIONS, alpha, resolveMap } from './_geo.js'
import { mapDrillContainer } from './chart-map.js'

/**
 * 大屏地图：深色配色 + 高亮区域 + 涟漪标记点 + 区域点击（跳转 / 下钻）。
 * 大屏正中间的主视觉，也可换成视频监控占位。
 */

const DEFAULT_POINTS = [
  { name: '北京', x: 632, y: 300, value: 1280 },
  { name: '上海', x: 782, y: 442, value: 1640 },
  { name: '广州', x: 700, y: 610, value: 980 },
  { name: '成都', x: 520, y: 470, value: 760 },
]

export default {
  id: 'screen-map',
  kind: 'component',
  group: '大屏装饰',
  name: '大屏地图',
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><path d="M2 4l4-1 4 1.4 4-1.4v9l-4 1.4L6 12l-4 1.4z" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/><circle cx="8" cy="7.4" r="1.3" fill="currentColor"/></svg>',
  size: { w: 960, h: 680 },
  defaultProps: {
    map: '中国',
    accent: '#58c8ff',
    highlight: ['广东省', '江苏省', '浙江省', '四川省', '重庆市', '北京市'],
    points: DEFAULT_POINTS,
    showPoints: true,
    showRipple: true,
    showLabels: false,
    style: 'single',
    drill: [],
    regionLinks: {},
  },
  propSchema: [
    { key: 'map', label: '地图', type: 'select', options: MAP_OPTIONS },
    { key: 'accent', label: '主色', type: 'color' },
    { key: 'style', label: '配色方式', type: 'select', options: ['single', 'area', 'heat'] },
    { key: 'showLabels', label: '显示区域名', type: 'boolean', group: '显示' },
    { key: 'highlight', label: '高亮区域 JSON', type: 'json', group: '数据' },
    { key: 'points', label: '标记点 JSON', type: 'json', group: '数据' },
    { key: 'showPoints', label: '显示标记点', type: 'boolean', group: '显示' },
    { key: 'showRipple', label: '涟漪动画', type: 'boolean', group: '显示' },
    { key: 'regionLinks', label: '区域跳转 JSON', type: 'json', group: '交互' },
    { key: 'drill', label: '下钻地图 JSON', type: 'json', group: '交互' },
  ],
  render(props, ctx) {
    const theme = ctx && ctx.theme === 'dark' ? 'dark' : 'light'
    const map = resolveMap(props)
    const accent = cssValue(props.accent, theme === 'dark' ? '#58c8ff' : '#3b6ef5')
    const highlight = Array.isArray(props.highlight) ? props.highlight.map(String) : []
    const points = Array.isArray(props.points) ? props.points : []
    const showPoints = props.showPoints !== false
    const showRipple = props.showRipple !== false
    const drillKeys = Array.isArray(props.drill) ? props.drill.map(String) : []
    const labelColor = theme === 'dark' ? '#d6ecff' : '#334155'

    const markers = showPoints
      ? points
          .filter((point) => point && typeof point === 'object')
          .map((point) => {
            const x = num(point.x, 0)
            const y = num(point.y, 0)
            const label = String(point.name == null ? '' : point.name)
            const ripple = showRipple
              ? `<circle cx="${fmt(x)}" cy="${fmt(y)}" r="6" fill="${alpha(accent, 0.3)}"><animate attributeName="r" values="5;15;5" dur="2.4s" repeatCount="indefinite"/><animate attributeName="opacity" values="0.6;0;0.6" dur="2.4s" repeatCount="indefinite"/></circle>`
              : ''
            const text = label
              ? `<text x="${fmt(x)}" y="${fmt(y - 9)}" font-size="11" fill="${labelColor}" text-anchor="middle">${esc(label)}</text>`
              : ''
            return `${ripple}<circle cx="${fmt(x)}" cy="${fmt(y)}" r="4" fill="${accent}" stroke="#ffffff" stroke-opacity="0.65" stroke-width="1"><title>${esc(label)}${point.value != null ? '：' + esc(point.value) : ''}</title></circle>${text}`
          })
          .join('')
      : ''

    return mapDrillContainer(map, {
      // 底色由所在页面决定：大屏（深底）用深色配色，普通页（浅底）用浅色配色
      theme,
      accent,
      style: props.style === 'area' || props.style === 'heat' ? props.style : 'single',
      showLabels: props.showLabels === true,
      highlight,
      values: {},
      embedded: new Set(drillKeys),
      drillKeys,
      props,
      markerSvg: markers,
    })
  },
}
