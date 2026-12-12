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
    const list = Array.isArray(page?.elements) ? page.elements : []
    const found = list.find((el) => el && el.id === id)
    if (found) return found
  }
  return null
}

/** 生成唯一 id */
export function newId(prefix = 'el') {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}

/**
 * propSchema 字段的默认值：结构化编辑器「添加一项」时用它生成初始数据。
 * 字段可用 `default` 显式覆盖。
 */
export function defaultForSchema(schema) {
  const s = schema && typeof schema === 'object' ? schema : {}
  if (s.default !== undefined) return JSON.parse(JSON.stringify(s.default))
  switch (s.type) {
    case 'boolean':
      return false
    case 'number':
      return 0
    case 'color':
      return '#3b6ef5'
    case 'select':
      return Array.isArray(s.options) && s.options.length ? s.options[0] : ''
    case 'object': {
      const value = {}
      for (const field of Array.isArray(s.fields) ? s.fields : []) {
        if (!field || !field.key) continue
        setByPath(value, field.key, defaultForSchema(field))
      }
      return value
    }
    case 'list':
    case 'tree':
      return []
    case 'page':
      return ''
    case 'json':
      return {}
    default:
      return ''
  }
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
