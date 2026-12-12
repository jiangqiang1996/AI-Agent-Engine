/**
 * 导出能力：交付压缩包 / 多页面原型工程 / PNG / SVG（Vue composable）
 *
 * 构建与检查走 CLI（npm run build / npm run prototype / npm run check）；
 * 编辑器只保留「导出交付包」「导出原型工程」与设计图，避免同一能力出现两个入口。
 */

import { buildDesignSvg, svgDataUrl } from '../export-image.js'
import { downloadBlob } from '../model.js'
import { pageBackground } from '../constants.js'

/**
 * 设计图只需要页面本身的观感，但画布依赖编辑器 CSS（元素绝对定位、内层铺满、字体）。
 * 导出后是一个独立文档，这些样式必须随图带上，否则元素会挤成一列、字体退回默认衬线体。
 */
const DESIGN_BASE_CSS = [
  '*{box-sizing:border-box}',
  ".stage{position:relative;overflow:hidden;font:14px/1.5 -apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif;color:#1f2430}",
  '.el{position:absolute}',
  '.el-inner{width:100%;height:100%;overflow:hidden}',
].join('')

/** 清掉编辑器专属装饰（选中框、热区、手柄、参考线），只留真实页面内容 */
function cleanClone(stage) {
  stage.querySelectorAll('.resize-handle, .hotspot, .el-badge, .el-group-flag, .guide, .marquee, .selection-frame, .pin').forEach((node) => node.remove())
  stage.querySelectorAll('.is-selected, .is-primary').forEach((node) => node.classList.remove('is-selected', 'is-primary'))
  stage.querySelectorAll('[contenteditable]').forEach((node) => {
    node.removeAttribute('contenteditable')
    node.removeAttribute('spellcheck')
    node.removeAttribute('data-ae-editable')
  })
  const style = document.createElement('style')
  style.textContent = DESIGN_BASE_CSS
  stage.insertBefore(style, stage.firstChild)
}

/** 图片内联成 data URL：独立 SVG / PNG 已经访问不到本地素材服务 */
async function inlineImages(clone) {
  await Promise.all(Array.from(clone.querySelectorAll('img[src]')).map(async (img) => {
    const src = img.getAttribute('src') || ''
    if (!src || /^data:/i.test(src)) return
    try {
      const res = await fetch(src)
      if (!res.ok) return
      const blob = await res.blob()
      img.setAttribute('src', await new Promise((done, fail) => {
        const reader = new FileReader()
        reader.onload = () => done(String(reader.result || ''))
        reader.onerror = () => fail(reader.error)
        reader.readAsDataURL(blob)
      }))
    } catch {
      /* 取不到就保留原地址：最多少一张图，不阻断导出 */
    }
  }))
}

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

  /** 导出多页面 HTML 原型工程（zip；服务端先检查再生成） */
  async function exportPrototypeProject() {
    setStatus('正在生成多页面原型工程…')
    try {
      const res = await fetch('/api/export-prototype')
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
      const name = matched ? decodeURIComponent(matched[1]) : 'prototype-html.zip'
      const blob = await res.blob()
      downloadBlob(blob, name)
      setStatus(`已导出原型工程 ${name}（${(blob.size / 1024).toFixed(0)} KB）`)
    } catch (error) {
      setStatus(`导出原型工程失败：${error.message}`)
    }
  }

  /** 把画布 DOM 包成设计图（PNG / SVG 同源） */
  async function designSvg() {
    const pageValue = page.value
    const stage = stageRef.value
    if (!stage || !pageValue) return ''
    const clone = stage.cloneNode(true)
    cleanClone(clone)
    await inlineImages(clone)
    return buildDesignSvg({
      width: Number(pageValue.width) || 1440,
      height: Number(pageValue.height) || 900,
      background: pageBackground(pageValue),
      innerHtml: new XMLSerializer().serializeToString(clone),
    })
  }

  async function exportSvg() {
    const target = page.value
    if (!target) return
    const name = target.name || 'design'
    const svg = await designSvg()
    if (!svg) return
    downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `${name}.svg`)
    setStatus('已导出 SVG 设计图')
  }

  async function exportPng() {
    const target = page.value
    if (!target) return
    // 尺寸与文件名在生成前固定：异步解码期间用户可能已经切了页面
    const w = Number(target.width) || 1440
    const h = Number(target.height) || 900
    const name = target.name || 'design'
    const svg = await designSvg()
    if (!svg) return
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
        downloadBlob(blob, `${name}.png`)
        setStatus('已导出 PNG 设计图')
      }, 'image/png')
    }
    img.onerror = () => setStatus('PNG 生成失败，请改用 SVG 导出')
    img.src = svgDataUrl(svg)
  }

  return { exportBundle, exportPrototypeProject, exportSvg, exportPng, designSvg }
}
