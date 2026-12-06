/**
 * 目录加载：元数据来自本地 /api/catalog，渲染函数由浏览器动态 import 模块拿到。
 *
 * 目录模块是原生 ESM `.js`（不是 Vue 组件），因此这里保持与框架无关：
 * Vue 侧只负责把 render() 返回的 HTML 塞进 v-html。
 */

import { ref, shallowRef } from 'vue'

export async function loadCatalogEntries() {
  const res = await fetch('/api/catalog')
  const data = await res.json()
  if (!data.ok) throw new Error(data.error || '目录加载失败')
  // 并行 import 全部模块：串行 await 会把几十个模块排成一队，刷新后要等很久才出组件库
  const list = await Promise.all(
    data.entries.map(async (item) => {
      let def = null
      try {
        const mod = await import(/* @vite-ignore */ item.moduleUrl)
        const exported = mod && mod.default
        const defs = Array.isArray(exported) ? exported : [exported]
        def = defs.find((d) => d && d.id === item.id) || defs[0] || null
      } catch {
        def = null
      }
      return { ...item, def }
    }),
  )
  const byId = new Map()
  for (const entry of list) {
    if (entry.def) byId.set(entry.id, entry.def)
  }
  return { list, byId, errors: data.errors || [] }
}

/** 图片 src 一律是工作区相对路径（assets/xxx.png）或 data URL */
export async function resolveSrc(src) {
  if (!src) return ''
  if (src.startsWith('data:')) return src
  const relative = src.startsWith('assets/') ? src.slice('assets/'.length) : ''
  if (!relative || relative.includes('/')) return ''
  const res = await fetch(`/api/asset/${encodeURIComponent(relative)}`)
  if (!res.ok) return ''
  const blob = await res.blob()
  return await new Promise((resolve) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => resolve('')
    reader.readAsDataURL(blob)
  })
}

/** 目录 composable：一次加载，全应用共享 */
export function useCatalog() {
  const list = ref([])
  const byId = shallowRef(new Map())
  const errors = ref([])

  async function load() {
    const data = await loadCatalogEntries()
    list.value = data.list
    byId.value = data.byId
    errors.value = data.errors
    return data
  }

  function entryOf(id) {
    return list.value.find((item) => item.id === id) || null
  }

  function defOf(id) {
    return byId.value.get(id) || null
  }

  return { list, byId, errors, load, entryOf, defOf }
}
