/**
 * 导出能力：交付压缩包 / PNG / SVG（Vue composable）
 *
 * 构建与检查走 CLI（npm run build / npm run check）；编辑器只保留「导出交付包」与设计图，
 * 避免同一能力出现两个入口。
 */

import { buildDesignSvg, svgDataUrl } from '../export-image.js'
import { downloadBlob } from '../model.js'
import { pageBackground } from '../constants.js'

export function useExport({ setStatus, stageRef, page }) {
  async function exportBundle() {
    setStatus('正在构建并打包交付物…')
    try {
      const res = await fetch('/api/export-bundle')
      if (!res.ok) {
        let detail = `HTTP ${res.status}`
        try {
          const data = await res.json()
          detail = data.error || detail
        } catch {
          /* 非 JSON 错误体，沿用状态码 */
        }
        throw new Error(detail)
      }
      const disposition = res.headers.get('Content-Disposition') || ''
      const matched = /filename="([^"]+)"/.exec(disposition)
      const name = matched ? decodeURIComponent(matched[1]) : 'spec-bundle.zip'
      const blob = await res.blob()
      downloadBlob(blob, name)
      setStatus(`已导出交付包 ${name}（${(blob.size / 1024).toFixed(0)} KB）`)
    } catch (error) {
      setStatus(`打包失败：${error.message}`)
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

  return { exportBundle, exportSvg, exportPng, designSvg }
}
