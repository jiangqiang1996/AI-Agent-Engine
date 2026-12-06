/**
 * 导出预览：把当前内存里的规格交给 /api/preview，拿回与 npm run build 同源的只读页。
 *
 * 只渲染、不写盘：预览不产出 dist/，也不会把编辑中的草稿当成已保存内容。
 * 从当前页开始预览，点开就是正在编辑的那一页。
 */

import { ref } from 'vue'

export function usePreview({ spec, currentPageId, setStatus }) {
  const open = ref(false)
  const html = ref('')
  const loading = ref(false)
  const error = ref('')

  /** 并发保护：连点刷新时只认最后一次响应 */
  let seq = 0

  /** 预览从当前页起步；当前页不存在时按规格自己的起始页 */
  function payloadOf() {
    const value = spec.value
    if (!value) return null
    const pageId = currentPageId.value
    const pages = (value.prototype && value.prototype.pages) || []
    if (!pageId || !pages.some((page) => page.id === pageId)) return value
    return { ...value, prototype: { ...value.prototype, startPageId: pageId } }
  }

  async function refresh() {
    const payload = payloadOf()
    if (!payload) return
    const current = ++seq
    loading.value = true
    error.value = ''
    try {
      const res = await fetch('/api/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      let data = null
      try {
        data = await res.json()
      } catch {
        data = null
      }
      if (!res.ok || !data || !data.ok) throw new Error((data && data.error) || `HTTP ${res.status}`)
      if (current !== seq) return
      html.value = data.html
      if (Array.isArray(data.missing) && data.missing.length) {
        setStatus(`预览已生成，${data.missing.length} 张图片缺失`)
      } else {
        setStatus('预览已生成')
      }
    } catch (err) {
      if (current === seq) error.value = err.message
    } finally {
      if (current === seq) loading.value = false
    }
  }

  function openPreview() {
    open.value = true
    refresh()
  }

  function closePreview() {
    open.value = false
  }

  return {
    previewOpen: open,
    previewHtml: html,
    previewLoading: loading,
    previewError: error,
    openPreview,
    closePreview,
    refreshPreview: refresh,
  }
}
