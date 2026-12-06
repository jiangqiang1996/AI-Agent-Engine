/**
 * 地图数据辅助（不是目录条目，`_` 前缀不会被加载为部件）
 *
 * 图表「地图」与大屏「大屏地图」共用这里的解析、配色与下钻逻辑。
 */

import { GEO_MAPS } from './_geo-data.js'

/** 全部地图 key */
export const MAP_KEYS = Object.keys(GEO_MAPS)

/** 调色板显示名（按层级排序：全国 → 省级 → 市级） */
export const MAP_OPTIONS = MAP_KEYS.slice().sort((a, b) => {
  const order = { country: 0, province: 1, city: 2 }
  const na = order[GEO_MAPS[a].level] ?? 3
  const nb = order[GEO_MAPS[b].level] ?? 3
  return na - nb || GEO_MAPS[a].label.localeCompare(GEO_MAPS[b].label, 'zh')
}).map((key) => GEO_MAPS[key].label)

/** 按地图 key 或中文名解析地图；未知回退中国地图 */
export function resolveMap(props) {
  const raw = String((props && props.map) || 'china').trim()
  if (GEO_MAPS[raw]) return GEO_MAPS[raw]
  const byLabel = MAP_KEYS.find((key) => GEO_MAPS[key].label === raw)
  return byLabel ? GEO_MAPS[byLabel] : GEO_MAPS.china
}

/**
 * 把一个页面区域名解析为下钻目标地图。
 * 支持「广东省」「广东」「广州市」「广州」等写法；找不到返回 null。
 */
export function mapForRegion(regionName) {
  const raw = String(regionName || '').trim()
  if (!raw) return null
  if (GEO_MAPS[raw]) return GEO_MAPS[raw]
  const normalized = raw.replace(/(省|市|自治区|特别行政区|维吾尔|壮族|回族|土家族苗族)/g, '')
  const hit = MAP_KEYS.find((key) => {
    const map = GEO_MAPS[key]
    return map.label === raw || map.label === normalized || raw.startsWith(map.label) || normalized === map.label
  })
  return hit ? GEO_MAPS[hit] : null
}

/** 某张地图可下钻到的子地图 */
export function childMapsOf(mapKey) {
  const map = GEO_MAPS[mapKey]
  return map && Array.isArray(map.children) ? map.children.map((key) => GEO_MAPS[key]).filter(Boolean) : []
}

function hexToRgb(hex) {
  const text = String(hex || '').replace('#', '')
  const full = text.length === 3 ? text.split('').map((c) => c + c).join('') : text
  const value = parseInt(full, 16)
  if (!Number.isFinite(value)) return [59, 110, 245]
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}

/** #rrggbb + 透明度 → rgba() 字符串 */
export function alpha(hex, a) {
  const [r, g, b] = hexToRgb(hex)
  return `rgba(${r},${g},${b},${a})`
}
