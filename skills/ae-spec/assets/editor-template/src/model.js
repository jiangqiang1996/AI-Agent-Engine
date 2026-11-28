/** 属性点路径读写 + 元素查找（纯函数，无框架依赖） */

export function setByPath(obj, path, value) {
  const parts = String(path).split('.')
  let cur = obj
  for (let i = 0; i < parts.length - 1; i += 1) {
    const key = parts[i]
    if (cur[key] == null || typeof cur[key] !== 'object') {
      const nextIsIndex = /^\d+$/.test(parts[i + 1])
      cur[key] = nextIsIndex ? [] : {}
    }
    cur = cur[key]
  }
  cur[parts[parts.length - 1]] = value
  return obj
}

export function getByPath(obj, path) {
  let cur = obj
  for (const part of String(path).split('.')) {
    if (cur == null) return undefined
    cur = cur[part]
  }
  return cur
}

/** 在整份规格里按元素 id 查找（跨页面） */
export function findElement(spec, id) {
  for (const page of spec?.prototype?.pages || []) {
    const found = (page.elements || []).find((el) => el.id === id)
    if (found) return found
  }
  return null
}

/** 生成唯一 id */
export function newId(prefix = 'el') {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}

export function clamp(value, min, max) {
  return Math.min(Math.max(value, min), Math.max(min, max))
}

/** 触发浏览器下载 */
export function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
