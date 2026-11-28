/**
 * 导出能力：压缩包 / HTML / PNG / SVG（Vue composable）
 */

import { buildDesignSvg, svgDataUrl } from '../export-image.js'
import { downloadBlob } from '../model.js'
import { pageBackground } from '../constants.js'

export function useExport({ setStatus, stageRef, page }) {
  function triggerDownload(url, name) {
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = name
    anchor.click()
  }

  async function exportBundle() {
    setStatus('正在打包交付压缩包…')
    try {
      const res = await fetch('/api/export-bundle')
      const data = await res.json()
      if (!data.ok) throw new Error(data.error || '打包失败')
      triggerDownload(data.downloadUrl, data.fileName)
      setStatus(`已导出压缩包（${data.files} 个文件 / ${(data.size / 1024).toFixed(0)} KB）`)
    } catch (error) {
      setStatus(`打包失败：${error.message}`)
    }
  }

  async function exportHtml() {
    setStatus('正在导出 HTML 原型…')
    try {
      const res = await fetch('/api/build', { method: 'POST' })
      const data = await res.json()
      if (!data.ok) throw new Error(data.error || '导出失败')
      triggerDownload('/api/dist/spec.html?download=1', 'spec.html')
      setStatus(`已导出 HTML 原型（${data.pages || 0} 页）`)
    } catch (error) {
      setStatus(`导出失败：${error.message}`)
    }
  }

  /** 把画布 DOM 包成设计图（PNG / SVG 同源） */
  function designSvg() {
    const pageValue = page.value
    const stage = stageRef.value
    if (!stage || !pageValue) return ''
    const clone = stage.cloneNode(true)
    clone.querySelectorAll('.resize-handle').forEach((node) => node.remove())
    clone.querySelectorAll('[contenteditable]').forEach((node) => node.removeAttribute('contenteditable'))
    clone.querySelectorAll('.is-selected').forEach((node) => node.classList.remove('is-selected'))
    clone.classList.remove('is-selected')
    return buildDesignSvg({
      width: Number(pageValue.width) || 1440,
      height: Number(pageValue.height) || 900,
      background: pageBackground(pageValue),
      innerHtml: new XMLSerializer().serializeToString(clone),
    })
  }

  function exportSvg() {
    const svg = designSvg()
    if (!svg) return
    downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `${page.value.name || 'design'}.svg`)
    setStatus('已导出 SVG 设计图')
  }

  function exportPng() {
    const svg = designSvg()
    if (!svg) return
    const w = Number(page.value.width) || 1440
    const h = Number(page.value.height) || 900
    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      canvas.getContext('2d').drawImage(img, 0, 0)
      canvas.toBlob((blob) => {
        if (!blob) {
          setStatus('PNG 生成失败，请改用 SVG 导出')
          return
        }
        downloadBlob(blob, `${page.value.name || 'design'}.png`)
        setStatus('已导出 PNG 设计图')
      }, 'image/png')
    }
    img.onerror = () => setStatus('PNG 生成失败，请改用 SVG 导出')
    img.src = svgDataUrl(svg)
  }

  return { exportBundle, exportHtml, exportSvg, exportPng, designSvg }
}
