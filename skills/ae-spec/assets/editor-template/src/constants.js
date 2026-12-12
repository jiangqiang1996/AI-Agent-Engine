/**
 * 页面底色预设：组件据此自动适配深/浅配色。
 * lib/model.mjs 直接透传这里的常量；静态导出与画布共用同一来源。
 */

export const PAGE_BACKGROUNDS = {
  light: { label: '白色', bg: '#ffffff', theme: 'light' },
  dark: { label: '深色', bg: '#0f172a', theme: 'dark' },
  blue: { label: '科技蓝', bg: 'linear-gradient(160deg,#0a2440,#061427)', theme: 'dark' },
  navy: { label: '藏青', bg: '#0b1e33', theme: 'dark' },
  slate: { label: '石板灰', bg: '#1e293b', theme: 'dark' },
  green: { label: '护眼绿', bg: '#eef6ef', theme: 'light' },
  none: { label: '透明', bg: 'transparent', theme: 'light' },
}

/** 页面分辨率预设 */
export const PAGE_PRESETS = {
  desktop: { label: '桌面 1440×900', width: 1440, height: 900 },
  screen: { label: '大屏 1920×1080', width: 1920, height: 1080 },
  tablet: { label: '平板 1024×768', width: 1024, height: 768 },
  mobile: { label: '手机 390×844', width: 390, height: 844 },
  android: { label: '安卓 360×800', width: 360, height: 800 },
}

/** 页面呈现方式 */
export const PAGE_PRESENTS = {
  page: '整页',
  modal: '居中弹窗',
  'drawer-right': '右侧抽屉',
  'drawer-left': '左侧抽屉',
}

/** 全部合法的呈现方式（顺序即下拉顺序） */
export const PAGE_PRESENTATIONS = Object.keys(PAGE_PRESENTS)

/** 规范化页面呈现方式；非法值回退整页 */
export function normalizePresent(value) {
  return PAGE_PRESENTATIONS.includes(value) ? value : 'page'
}

/**
 * 元素跳转的转场动画（Figma 的交互细节）。
 * 空字符串表示即时切换；导出运行时按 key 给目标页加对应的进入动画。
 */
export const LINK_TRANSITIONS = {
  '': '即时切换',
  dissolve: '淡入淡出',
  'slide-left': '向左滑入',
  'slide-right': '向右滑入',
  'slide-up': '向上滑入',
  'slide-down': '向下滑入',
  'smart-animate': '智能动画',
}

/**
 * 页面底色是否可安全写进样式：只拒绝能发起请求 / 执行脚本 / 逃出声明块的写法。
 * 允许颜色关键字、hex、rgb(a) / hsl(a) 与渐变等纯颜色函数。
 */
export function isSafePageBackground(value) {
  const text = String(value == null ? '' : value).trim()
  if (!text) return false
  if (/url\s*\(|image-set\s*\(|@import|expression\s*\(|javascript:/i.test(text)) return false
  if (/[;{}<>]/.test(text)) return false
  return true
}

/** 页面实际底色（语义 token 或任意 CSS 颜色；不安全的写法回退主题色） */
export function pageBackground(page) {
  const value = page && typeof page.bg === 'string' ? page.bg.trim() : ''
  if (value) {
    const preset = PAGE_BACKGROUNDS[value]
    if (preset) return preset.bg
    if (isSafePageBackground(value)) return value
  }
  return page && page.theme === 'dark' ? PAGE_BACKGROUNDS.dark.bg : PAGE_BACKGROUNDS.light.bg
}

/** 页面是否深底（组件据此用深色/浅色配色） */
export function pageTheme(page) {
  const value = page && typeof page.bg === 'string' ? page.bg.trim() : ''
  if (value && PAGE_BACKGROUNDS[value]) return PAGE_BACKGROUNDS[value].theme
  const luminance = hexLuminance(value)
  if (luminance != null) return luminance < 0.55 ? 'dark' : 'light'
  return page && page.theme === 'dark' ? 'dark' : 'light'
}

/** 3 / 6 位十六进制颜色的相对亮度；非 hex 返回 null */
function hexLuminance(value) {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(value || '').trim())
  if (!match) return null
  let hex = match[1]
  if (hex.length === 3) hex = hex.split('').map((ch) => ch + ch).join('')
  const r = parseInt(hex.slice(0, 2), 16)
  const g = parseInt(hex.slice(2, 4), 16)
  const b = parseInt(hex.slice(4, 6), 16)
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
}

/** 当前页是否命中某个分辨率预设 */
export function presetOf(page) {
  if (!page) return ''
  return (
    Object.keys(PAGE_PRESETS).find(
      (key) => PAGE_PRESETS[key].width === Number(page.width) && PAGE_PRESETS[key].height === Number(page.height),
    ) || ''
  )
}
