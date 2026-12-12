/**
 * 静态只读页面：构建期把原型、文档、批注与运行时写成一个自包含 HTML。
 *
 * 导出物不依赖本地服务、不读取同目录文件、不执行目录脚本。
 */

import { renderMarkdown } from '../src/markdown.js'
import { pageBackground, pageTheme } from '../src/constants.js'
import { escapeHtml } from '../src/render.js'
import { runPrototype } from '../src/prototype-runtime.js'
import {
  buildAnnotations,
  elementLinkValue,
  findPage,
  normalizePresent,
  prototypePages,
  renderElementInner,
  wireControls,
} from './model.mjs'

export function jsonForScript(value) {
  return JSON.stringify(value == null ? null : value)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}

function severityRank(severity) {
  return { blocker: 0, major: 1, minor: 2 }[severity] ?? 3
}

function renderPins(targetId, annotationsByTarget) {
  const list = annotationsByTarget.get(targetId)
  if (!list || list.length === 0) return ''
  const first = [...list].sort((a, b) => severityRank(a.severity) - severityRank(b.severity))[0]
  return `<span class="pin pin-${escapeHtml(first.severity || 'minor')}" title="${escapeHtml(first.text || '')}">${list.length}</span>`
}

function renderPageElements(page, annotationsByTarget, catalog, pageIndex, options = {}) {
  const theme = pageTheme(page)
  const bg = pageBackground(page)
  const overlay = normalizePresent(page.present) !== 'page'
  return (Array.isArray(page.elements) ? page.elements : []).filter((element) => element && !element.hidden).map((element) => {
    const style = `position:absolute;left:${Math.round(Number(element.x) || 0)}px;top:${Math.round(Number(element.y) || 0)}px;width:${Math.round(Number(element.w) || 100)}px;height:${Math.round(Number(element.h) || 60)}px`
    const link = elementLinkValue(element)
    const transition = element.link && element.link.transition ? ` data-transition="${escapeHtml(element.link.transition)}"` : ''
    const inner = renderElementInner(element, {
      width: Number(element.w) || 100,
      height: Number(element.h) || 60,
      theme,
      bg,
      elementId: element.id,
    }, catalog, options)
    // 组件内的菜单 / 按钮统一接线：显式目标 > 同名热区 > 页面名 > 通用动作
    const wired = wireControls(inner, pageIndex, { overlay, hotspots: element.hotspots, elementLink: link })
    const hotspots = (Array.isArray(element.hotspots) ? element.hotspots : []).map((hotspot) => {
      const hotspotLink = elementLinkValue(hotspot)
      const hotspotTransition = hotspot.link && hotspot.link.transition ? ` data-transition="${escapeHtml(hotspot.link.transition)}"` : ''
      const hotspotStyle = `position:absolute;left:${Math.round(Number(hotspot.x) || 0)}px;top:${Math.round(Number(hotspot.y) || 0)}px;width:${Math.round(Number(hotspot.w) || 40)}px;height:${Math.round(Number(hotspot.h) || 30)}px`
      return `<div class="hotspot"${hotspotLink ? ` data-link="${escapeHtml(hotspotLink)}"` : ''}${hotspotTransition} title="${escapeHtml(hotspot.label || '按钮交互')}" style="${hotspotStyle}"></div>`
    }).join('')
    return `<div class="el el-${escapeHtml(element.kind)}${link ? ' linked' : ''}" id="${escapeHtml(element.id)}"${link ? ` data-link="${escapeHtml(link)}"` : ''}${transition} style="${style}">${renderPins(element.id, annotationsByTarget)}${wired.html}${hotspots}</div>`
  }).join('')
}

/**
 * 原型栏：页面页签 + 返回 / 重置 / 退出全屏。
 * @param {object[]} pages
 */
export function renderProtoBar(pages) {
  const tabs = pages
    .map((page) => `<button class="proto-tab" data-goto="${escapeHtml(page.id)}">${escapeHtml(page.name || page.id)}</button>`)
    .join('')
  return [
    '<div class="proto-bar">',
    '<span class="proto-label">原型</span>',
    `<div class="proto-tabs">${tabs}</div>`,
    '<button class="proto-btn" data-proto-back>← 返回</button>',
    '<button class="proto-btn" data-proto-reset>重置</button>',
    '<button class="proto-btn" data-proto-fs-exit hidden>退出全屏</button>',
    `<span class="proto-count">${pages.length} 页</span>`,
    '</div>',
  ].join('')
}

/**
 * 单个页面的原型 DOM（含弹层呈现方式）。
 * @param {object} page
 * @param {Map<string,object[]>} annotationsByTarget
 * @param {Map<string,object>|object[]} catalog
 * @param {{id:string,name:string}[]} pageIndex
 * @param {{interactive?:boolean}} [options] 原型工程导出时用 interactive 渲染真实控件
 */
export function renderPageMarkup(page, annotationsByTarget, catalog, pageIndex, options = {}) {
  const present = normalizePresent(page.present)
  const stacked = present !== 'page'
  const w = Math.round(Number(page.width) || 1440)
  const h = Math.round(Number(page.height) || 900)
  // 弹窗按设计尺寸显示；抽屉保持整页高度、只锁宽度
  const sizeStyle = stacked ? `width:${w}px;${present === 'modal' ? `height:${h}px;` : ''}` : ''
  const innerStyle = sizeStyle ? ` style="${sizeStyle}background:${escapeHtml(pageBackground(page))}"` : ''
  // 叠加页的外层只做遮罩：底色写在内容层，避免外层背景盖住遮罩与底层页
  const outerBackground = stacked ? '' : `background:${escapeHtml(pageBackground(page))}`
  return `<div class="proto-page" data-page="${escapeHtml(page.id)}" data-present="${escapeHtml(present)}" data-theme="${pageTheme(page)}" data-overlay="${stacked ? 'true' : 'false'}" data-w="${w}" data-h="${h}" style="width:${w}px;height:${h}px;${outerBackground}"><div class="page-inner"${innerStyle}>${renderPageElements(page, annotationsByTarget, catalog, pageIndex, options)}</div>${renderPins(page.id, annotationsByTarget)}</div>`
}

function renderPrototype(spec, annotationsByTarget, catalog) {
  const pages = prototypePages(spec)
  if (!pages.length) return ''
  const pageIndex = pages.map((page) => ({ id: page.id, name: page.name || page.id }))
  const startPageId = findPage(spec, spec.prototype && spec.prototype.startPageId)
    ? spec.prototype.startPageId
    : pages[0].id
  const pageHtml = pages.map((page) => renderPageMarkup(page, annotationsByTarget, catalog, pageIndex)).join('')
  return [
    `<section class="proto" id="proto" data-start="${escapeHtml(startPageId)}">`,
    renderProtoBar(pages),
    `<div class="proto-viewport"><div class="proto-fit"><div class="proto-stage">${pageHtml}</div></div></div>`,
    '</section>',
  ].join('')
}

function renderAnnotationCard(annotation) {
  const replies = (Array.isArray(annotation.replies) ? annotation.replies : [])
    .map((reply) => `<li class="reply"><span class="reply-meta">${escapeHtml(reply.author || '匿名')} · ${escapeHtml(reply.createdAt || '')}</span>${escapeHtml(reply.text || '')}</li>`)
    .join('')
  return [
    `<article class="anno anno-${escapeHtml(annotation.severity || 'minor')}" data-anno-kind="${escapeHtml(annotation.scope)}" data-anno-target="${escapeHtml(annotation.targetId || '')}" title="点击跳转到锚点">`,
    `<header><span class="badge badge-${escapeHtml(annotation.severity || 'minor')}">${escapeHtml(annotation.severity || '')}</span>`,
    `<span class="cat">${escapeHtml(annotation.category || '')}</span>`,
    `<span class="scope">${annotation.scope === 'document' ? '文档' : '原型'}</span>`,
    `<span class="status status-${escapeHtml(annotation.status || 'open')}">${escapeHtml(annotation.status || 'open')}</span>`,
    '</header>',
    `<p class="target">锚点：${escapeHtml(annotation.targetLabel || annotation.targetId || '')}</p>`,
    `<p class="text">${escapeHtml(annotation.text || '')}</p>`,
    replies ? `<ul class="replies">${replies}</ul>` : '',
    '</article>',
  ].join('')
}

const BASE_STYLE = [
  ':root{--bg:#f6f7f9;--card:#fff;--ink:#1f2430;--muted:#6b7280;--line:#e3e6ec;--accent:#3b6ef5;--blocker:#dc2626;--major:#ea8a04;--minor:#6b7280}',
  '*{box-sizing:border-box}',
  'body{margin:0;font:15px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;color:var(--ink);background:var(--bg)}',
]

/** 文档视图专属样式（大纲 / 正文 / Markdown / 视图栏） */
const DOC_STYLE = [
  'body.has-viewbar{display:flex;flex-direction:column;height:100vh;height:100dvh;overflow:hidden}',
  'body.has-viewbar .doc-head,body.has-viewbar .viewbar{flex:0 0 auto}',
  '.doc-head{padding:24px 32px;border-bottom:1px solid var(--line);background:var(--card);position:relative}',
  '.doc-head h1{margin:0;font-size:24px}',
  '.doc-head .meta{color:var(--muted);font-size:13px;margin-top:4px}',
  '.doc-btn{position:absolute;right:24px;top:28px;border:1px solid var(--line);background:#fff;border-radius:8px;padding:6px 12px;cursor:pointer;font:inherit}',
  '.doc-btn:hover{background:#eef1f7}',
  '.layout{display:grid;grid-template-columns:minmax(0,1fr);gap:0;align-items:start}',
  '.layout.has-annos{grid-template-columns:minmax(0,1fr) 340px}',
  '.layout.has-viewbar{flex:1 1 auto;min-height:0;grid-template-rows:minmax(0,1fr);align-items:stretch}',
  '.layout.has-viewbar .doc{height:auto;min-height:0;overflow:hidden;display:flex;flex-direction:column}',
  '.layout.has-viewbar .view{flex:1 1 auto;min-height:0}',
  '.view-proto{display:flex;flex-direction:column;min-height:0}',
  '.view-proto .proto{height:100%;min-height:0;display:flex;flex-direction:column;margin:0}',
  '.view-doc{display:grid;grid-template-columns:200px minmax(0,1fr);align-items:start;height:100%;overflow:auto}',
  '.outline{position:sticky;top:0;padding:20px 16px;font-size:13px;border-right:1px solid var(--line);height:auto;max-height:100dvh;overflow:auto;align-self:start}',
  '.doc{padding:0;min-width:0;overflow:auto}',
  '.doc-body{padding:28px 36px 120px;min-width:0}',
  '.outline a{display:block;color:var(--muted);text-decoration:none;padding:4px 8px;border-radius:6px;margin-bottom:2px}',
  '.outline a:hover{background:#eef1f7;color:var(--ink)}',
  '.outline a.active{background:#e4ebfd;color:var(--accent);font-weight:600}',
  '.viewbar{position:sticky;top:0;z-index:30;display:flex;align-items:center;gap:8px;height:46px;padding:0 20px;background:var(--card);border-bottom:1px solid var(--line)}',
  '.vb-btn{border:1px solid var(--line);background:#fff;border-radius:8px;padding:5px 16px;cursor:pointer;font:inherit;font-weight:600;color:var(--muted)}',
  '.vb-btn:hover{background:#eef1f7;color:var(--ink)}',
  '.vb-btn.active{background:var(--accent);color:#fff;border-color:var(--accent)}',
  '.vb-hint{color:var(--muted);font-size:12px;margin-left:auto;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
  '.layout[data-view="proto"] .view-doc{display:none}',
  '.layout[data-view="doc"] .view-proto{display:none}',
  '.ol-group{margin-bottom:16px}',
  '.ol-head{font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted);margin:0 8px 6px}',
  '.sec{margin-bottom:36px;position:relative;scroll-margin-top:58px}',
  '.sec.anno-hl{outline:3px solid var(--accent);outline-offset:6px;border-radius:8px}',
  '.sec>h2{font-size:18px;border-left:3px solid var(--accent);padding-left:10px;margin:0 0 12px}',
  '.sec-pages{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:14px 0 0;font-size:12px;color:var(--muted)}',
  '.sec-page-link{border:1px solid var(--line);background:#fff;border-radius:14px;padding:2px 10px;font:inherit;font-size:12px;color:var(--accent);cursor:pointer}',
  '.sec-page-link:hover{background:#eef1f7}',
  '.md{font-size:14px;line-height:1.75;color:var(--ink)}',
  '.md>p{white-space:pre-wrap;margin:10px 0}',
  '.md h1{font-size:22px;margin:20px 0 10px}.md h2{font-size:19px;margin:18px 0 8px}.md h3{font-size:16px;margin:16px 0 6px}',
  '.md h4,.md h5,.md h6{font-size:14px;margin:14px 0 6px}',
  '.md ul,.md ol{margin:8px 0;padding-left:24px}.md li{margin:3px 0}',
  '.md code{background:#f2f4f8;border-radius:4px;padding:1px 5px;font:12px/1.6 ui-monospace,Menlo,Consolas,monospace}',
  '.md-code{background:#f2f4f8;border:1px solid var(--line);border-radius:6px;padding:10px 12px;overflow:auto;font:12px/1.6 ui-monospace,Menlo,Consolas,monospace}',
  '.md-code code{background:none;padding:0}',
  '.md blockquote{margin:12px 0;padding:6px 12px;border-left:3px solid var(--accent);background:#f5f8ff;color:#4b5563}',
  '.md blockquote p{margin:4px 0}',
  '.md img.md-img{max-width:100%;border-radius:8px;display:block;margin:8px 0}',
  '.md a{color:var(--accent)}',
  '.md-mermaid{margin:14px 0;padding:12px;border:1px solid var(--line);border-radius:10px;background:#fff;overflow:auto;text-align:center}',
  '.md-mermaid svg{max-width:100%;height:auto}',
  '.md-mermaid-fallback{margin:14px 0;padding:10px 12px;border:1px dashed #f59e0b;border-radius:8px;background:#fffbeb}',
  '.md-mermaid-note{color:#92400e;font-size:12px;margin-bottom:6px}',
  '.md-table{overflow:auto;margin:10px 0}',
  '.md table{border-collapse:collapse;width:100%;font-size:13px}',
  '.md th,.md td{border:1px solid var(--line);padding:6px 8px;text-align:left}',
  '.md th{background:#f2f4f8}',
  'hr{border:0;border-top:1px solid var(--line);margin:16px 0}',
]

/** 批注图钉与批注栏 */
const ANNO_STYLE = [
  '.pin{display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 4px;border-radius:9px;color:#fff;font-size:11px;font-weight:700;margin-left:8px;vertical-align:middle;cursor:default;position:relative;z-index:2}',
  '.pin-blocker{background:var(--blocker)}.pin-major{background:var(--major)}.pin-minor{background:var(--minor)}',
]

/** 原型画布、弹层与全屏 */
const PROTO_STYLE = [
  '.proto{margin:0 0 36px}',
  '.proto-bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px;flex:0 0 auto}',
  '.proto-label{font-weight:700;color:var(--accent)}',
  '.proto-tabs{display:flex;gap:6px;flex-wrap:wrap}',
  '.proto-tab{border:1px solid var(--line);background:#fff;border-radius:7px;padding:4px 10px;cursor:pointer;font:inherit}',
  '.proto-tab.active{background:var(--accent);color:#fff;border-color:var(--accent)}',
  '.proto-btn{border:1px solid var(--line);background:#fff;border-radius:7px;padding:4px 10px;cursor:pointer;font:inherit}',
  '.proto-count{color:var(--muted);font-size:12px}',
  '.proto-viewport{overflow:auto;border:1px solid var(--line);border-radius:10px;background:#e9edf4;max-height:none;flex:1 1 auto;min-height:240px;display:flex;align-items:center;justify-content:center;padding:16px;transition:background .15s}',
  '.proto-fit{position:relative;transform-origin:top left}',
  '.proto-stage{position:relative;transform-origin:top left}',
  '.proto-page{position:relative;display:none;overflow:hidden}',
  '.proto-page[data-present="page"].active{display:block}',
  '.proto-page[data-present="modal"],.proto-page[data-present="drawer-right"],.proto-page[data-present="drawer-left"]{position:absolute;left:0;top:0;width:100%!important;height:100%!important;z-index:20;background:rgba(15,23,42,.45)}',
  '.proto-page[data-present="modal"] .page-inner{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);border-radius:12px;box-shadow:0 18px 50px rgba(15,23,42,.35);overflow:auto;max-width:96%;max-height:92%}',
  '.proto-page[data-present="drawer-right"] .page-inner{position:absolute;right:0;top:0;height:100%!important;max-width:100%;box-shadow:-18px 0 50px rgba(15,23,42,.32);overflow:auto;animation:proto-drawer-right .22s ease-out}',
  '.proto-page[data-present="drawer-left"] .page-inner{position:absolute;left:0;top:0;height:100%!important;max-width:100%;box-shadow:18px 0 50px rgba(15,23,42,.32);overflow:auto;animation:proto-drawer-left .22s ease-out}',
  '@keyframes proto-drawer-right{from{transform:translateX(100%)}to{transform:translateX(0)}}',
  '@keyframes proto-drawer-left{from{transform:translateX(-100%)}to{transform:translateX(0)}}',
  // 元素跳转的转场动画（data-transition）：进入目标页时播放一次
  '.proto-page.proto-enter-dissolve{animation:proto-enter-dissolve .18s ease-out}',
  '.proto-page.proto-enter-slide-left{animation:proto-enter-slide-left .22s ease-out}',
  '.proto-page.proto-enter-slide-right{animation:proto-enter-slide-right .22s ease-out}',
  '.proto-page.proto-enter-slide-up{animation:proto-enter-slide-up .22s ease-out}',
  '.proto-page.proto-enter-slide-down{animation:proto-enter-slide-down .22s ease-out}',
  '.proto-page.proto-enter-smart-animate{animation:proto-enter-smart-animate .24s ease-out}',
  '@keyframes proto-enter-dissolve{from{opacity:0}to{opacity:1}}',
  '@keyframes proto-enter-slide-left{from{opacity:.45;transform:translateX(32px)}to{opacity:1;transform:translateX(0)}}',
  '@keyframes proto-enter-slide-right{from{opacity:.45;transform:translateX(-32px)}to{opacity:1;transform:translateX(0)}}',
  '@keyframes proto-enter-slide-up{from{opacity:.45;transform:translateY(32px)}to{opacity:1;transform:translateY(0)}}',
  '@keyframes proto-enter-slide-down{from{opacity:.45;transform:translateY(-32px)}to{opacity:1;transform:translateY(0)}}',
  '@keyframes proto-enter-smart-animate{from{opacity:.2;transform:scale(.97)}to{opacity:1;transform:scale(1)}}',
  '.proto-page[data-overlay="true"].active{display:block}',
  '#proto.proto-fs{position:fixed;inset:0;z-index:1000;margin:0;background:#0f172a;display:flex;flex-direction:column;padding:0}',
  'body.proto-fs{overflow:hidden}',
  '#proto.proto-fs .proto-bar{margin:0;padding:10px 16px;background:#111c2e;border-bottom:1px solid #1e2b40;flex:0 0 auto}',
  '#proto.proto-fs .proto-label{color:#93c5fd}',
  '#proto.proto-fs .proto-tab{background:#1b2942;color:#e6edf7;border-color:#2b3d5c}',
  '#proto.proto-fs .proto-tab.active{background:var(--accent);color:#fff;border-color:var(--accent)}',
  '#proto.proto-fs .proto-btn{background:#1b2942;color:#e6edf7;border-color:#2b3d5c}',
  '#proto.proto-fs .proto-btn:hover{background:#243553}',
  '#proto.proto-fs .proto-count{color:#8fb2e0}',
  '#proto.proto-fs .proto-viewport{flex:1;width:100%;border:0;border-radius:0;background:#0f172a;max-height:none;align-items:center}',
  '.page-inner{position:relative;width:100%;height:100%}',
  '.el{overflow:hidden}',
  '.el.linked{cursor:pointer}',
  '.el.linked:hover{outline:2px solid var(--accent);outline-offset:-2px}',
]

/** 组件内控件、热区与提示 */
const CONTROL_STYLE = [
  '.hotspot{position:absolute;z-index:5;cursor:pointer;background:transparent;border:1px dashed transparent}',
  '.hotspot:hover{border-color:var(--accent);background:rgba(59,110,245,.07)}',
  '.ui-ctrl{cursor:pointer;transition:filter .12s ease}',
  '.ui-ctrl:hover{filter:brightness(1.08)}',
  '.ui-ctrl:active{filter:brightness(.92)}',
  '.ui-ctrl:focus-visible{outline:2px solid var(--accent);outline-offset:1px}',
  '.ui-ctrl.ctrl-pulse{filter:brightness(1.22)}',
  '[data-ctrl-panel][hidden]{display:none!important}',
  '.ctrl-hint{position:fixed;z-index:1200;max-width:280px;padding:6px 10px;border-radius:8px;background:rgba(15,23,42,.92);color:#fff;font-size:12px;line-height:1.5;pointer-events:none;box-shadow:0 8px 24px rgba(15,23,42,.28)}',
]

/** 批注在元素上的高亮 / 图钉定位与批注栏 */
const ANNO_EXTRA_STYLE = [
  '.el.anno-hl{outline:3px solid var(--accent);outline-offset:2px;box-shadow:0 0 0 6px rgba(59,110,245,.18)}',
  '.proto-page.anno-hl{outline:3px solid var(--accent);outline-offset:-3px}',
  '.el>.pin{position:absolute;margin:0;transform:translate(-50%,-50%)}',
  '.proto-page>.pin{position:absolute;right:10px;top:10px;margin:0;z-index:30}',
  '.annos{padding:20px 16px 60px;border-left:1px solid var(--line);height:auto;max-height:100dvh;overflow:auto;position:sticky;top:0;background:var(--card)}',
  '.annos h2{font-size:15px;margin:0 0 12px}',
  '.anno{border:1px solid var(--line);border-radius:10px;padding:10px 12px;margin-bottom:12px;cursor:pointer}',
  '.anno-blocker{border-left:4px solid var(--blocker)}.anno-major{border-left:4px solid var(--major)}.anno-minor{border-left:4px solid var(--minor)}',
  '.anno header{display:flex;gap:6px;flex-wrap:wrap;align-items:center;font-size:12px}',
  '.badge{padding:1px 6px;border-radius:10px;color:#fff;font-weight:700;font-size:11px}',
  '.badge-blocker{background:var(--blocker)}.badge-major{background:var(--major)}.badge-minor{background:var(--minor)}',
  '.cat{color:var(--accent);font-weight:600}.scope{color:var(--muted);font-size:11px;border:1px solid var(--line);border-radius:8px;padding:0 5px}.status{color:var(--muted)}.status-resolved{color:#0a7a3d}.status-wontfix{color:#9aa4b2}',
  '.anno[hidden]{display:none}',
  '.anno-visible{font-weight:700;color:var(--accent)}',
  '.anno .target{color:var(--muted);font-size:12px;margin:6px 0 2px}',
  '.anno .text{margin:2px 0}',
  '.replies{list-style:none;margin:6px 0 0;padding:0}',
  '.reply{border-top:1px dashed var(--line);padding:6px 0;font-size:13px}',
  '.reply-meta{display:block;color:var(--muted);font-size:11px}',
]

/** 窄屏适配 */
const RESPONSIVE_STYLE = [
  '@media(max-width:1000px){body.has-viewbar{display:block;height:auto;overflow:auto}.layout,.layout.has-annos{grid-template-columns:1fr}.layout.has-viewbar{display:block;min-height:0}.layout.has-viewbar .doc{display:block;height:auto;overflow:visible}.view-doc{height:auto;overflow:visible;grid-template-columns:1fr}.outline{display:flex;flex-wrap:wrap;gap:4px 6px;padding:10px 12px;position:static;height:auto;max-height:none;border:0}.ol-group{display:flex;flex-wrap:wrap;gap:4px 6px;margin:0;width:100%}.ol-head{width:100%;margin:0 0 2px}.outline a{display:inline-block;border:1px solid var(--line);border-radius:999px;padding:2px 10px;margin:0;font-size:12px}.annos{position:static;height:auto;max-height:none;border:0}}',
]

/** 原型工程只需要原型、控件与基础样式 */
export { BASE_STYLE, CONTROL_STYLE, PROTO_STYLE }

/** 规格只读页：按原顺序拼全集，样式级联与拆分前一致 */
export const STATIC_STYLE = [
  ...BASE_STYLE,
  ...DOC_STYLE,
  ...ANNO_STYLE,
  ...PROTO_STYLE,
  ...CONTROL_STYLE,
  ...ANNO_EXTRA_STYLE,
  ...RESPONSIVE_STYLE,
].join('\n')

/**
 * 渲染只读静态页面（原型 + 文档正文 + 批注），构建期一次渲染成自包含 HTML。
 * @param {object} spec
 * @param {{catalog?:Map<string,object>|object[]}} [options]
 */
export function renderStaticHtml(spec, options = {}) {
  let catalog = options.catalog
  if (Array.isArray(catalog)) catalog = new Map(catalog.map((item) => [item.id, item]))

  const sections = Array.isArray(spec && spec.sections)
    ? spec.sections.filter((section) => section && typeof section === 'object' && !Array.isArray(section))
    : []
  const pages = prototypePages(spec)
  const pageNameById = new Map(pages.map((page) => [page.id, page.name || page.id]))
  const { items, counts } = buildAnnotations(spec)

  const docAnnotationsByTarget = new Map()
  const protoAnnotationsByTarget = new Map()
  for (const annotation of items) {
    const bucket = annotation.scope === 'document' ? docAnnotationsByTarget : protoAnnotationsByTarget
    if (!bucket.has(annotation.targetId)) bucket.set(annotation.targetId, [])
    bucket.get(annotation.targetId).push(annotation)
  }

  const docOutlineHtml = sections
    .map((section, index) => `<a href="#${escapeHtml(section.id)}" data-view-link="doc">${index + 1}. ${escapeHtml(section.title || '未命名章节')}</a>`)
    .join('')
  const outlineHtml = sections.length
    ? `<div class="ol-group ol-doc"><div class="ol-head">文档章节</div>${docOutlineHtml}</div>`
    : ''

  const docHtml = sections.map((section) => {
    const linked = (Array.isArray(section.pageIds) ? section.pageIds : []).filter((id) => pageNameById.has(id))
    const linkedHtml = linked.length
      ? `<div class="sec-pages">对应原型：${linked.map((id) => `<button class="sec-page-link" type="button" data-goto="${escapeHtml(id)}">${escapeHtml(pageNameById.get(id))}</button>`).join('')}</div>`
      : ''
    const body = renderMarkdown(section && typeof section.markdown === 'string' ? section.markdown : '')
    return `<section class="sec" id="${escapeHtml(section.id)}"><h2>${escapeHtml(section.title || '未命名章节')}${renderPins(section.id, docAnnotationsByTarget)}</h2><div class="md">${body}</div>${linkedHtml}</section>`
  }).join('')

  const protoHtml = renderPrototype(spec, protoAnnotationsByTarget, catalog)
  const cardsHtml = items.map(renderAnnotationCard).join('')

  const hasProto = Boolean(protoHtml)
  const hasDoc = sections.length > 0
  const defaultView = hasProto ? 'proto' : 'doc'

  // 批注按作用域独立统计：原型视图看原型批注，文档视图看文档批注
  const protoTotal = counts.byScope.prototype || 0
  const docTotal = counts.byScope.document || 0
  const startPageId = findPage(spec, spec.prototype && spec.prototype.startPageId)
    ? spec.prototype.startPageId
    : (pages[0] ? pages[0].id : '')
  const initialTotal = defaultView === 'doc' ? docTotal : protoTotal
  const initialVisible = defaultView === 'doc'
    ? docTotal
    : items.filter((item) => item.scope === 'prototype' && item.pageId === startPageId).length
  const viewbarHtml = hasProto && hasDoc
    ? [
        '<div class="viewbar" role="tablist">',
        `<button class="vb-btn${defaultView === 'proto' ? ' active' : ''}" type="button" role="tab" data-view-btn="proto">原型</button>`,
        `<button class="vb-btn${defaultView === 'doc' ? ' active' : ''}" type="button" role="tab" data-view-btn="doc">文档</button>`,
        '<span class="vb-hint">「原型」可点击跳转；「文档」阅读章节正文</span>',
        '</div>',
      ].join('')
    : ''

  const meta = (spec && spec.meta) || {}
  const specJson = jsonForScript({
    prototype: {
      pages: pages.map((page) => ({
        id: page.id,
        name: page.name || page.id,
        elements: (Array.isArray(page.elements) ? page.elements : [])
          .filter((element) => element && element.id)
          .map((element) => ({ id: element.id })),
      })),
    },
  })
  // 运行时源码内联进 <script>：源码里出现 </script 会提前闭合标签，必须转义
  const runtimeSource = runPrototype.toString().replace(/<\/script/gi, '<\\/script')
  const runtime = protoHtml || sections.length ? `<script>(${runtimeSource})()</script>` : ''

  return [
    '<!doctype html>',
    '<html lang="zh-CN">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(meta.title || '需求规格')}</title>`,
    `<style>${STATIC_STYLE}</style>`,
    '<noscript><style>body.has-viewbar{display:block;height:auto;overflow:auto}.layout.has-viewbar{display:block;min-height:0}.layout.has-viewbar .doc{display:block;height:auto;overflow:visible}.view-doc{height:auto;overflow:visible}.view-doc,.view-proto,.ol-doc{display:block!important}</style></noscript>',
    '</head>',
    `<body${viewbarHtml ? ' class="has-viewbar"' : ''}>`,
    '<header class="doc-head">',
    `<h1>${escapeHtml(meta.title || '需求规格')}</h1>`,
    `<div class="meta">版本 ${escapeHtml(meta.version || '')} · 更新于 ${escapeHtml(meta.updatedAt || '')} · 原型 ${pages.length} 页 · 批注 ${counts.total} 条</div>`,
    '<button class="doc-btn" id="btn-fullscreen" type="button">全屏预览</button>',
    '</header>',
    viewbarHtml,
    `<div class="layout${viewbarHtml ? ' has-viewbar' : ''}${counts.total ? ' has-annos' : ''}" data-view="${defaultView}">`,
    `<main class="doc"><div class="view view-proto">${protoHtml}</div><div class="view view-doc"><nav class="outline">${outlineHtml}</nav><div class="doc-body">${docHtml}</div></div></main>`,
    counts.total ? `<aside class="annos" data-proto-total="${protoTotal}" data-doc-total="${docTotal}"><h2>批注清单（<span class="anno-visible">${initialVisible}</span> / <span class="anno-total">${initialTotal}</span>）</h2><div class="anno-list">${cardsHtml}</div></aside>` : '',
    '</div>',
    `<script id="spec-data" type="application/json">${specJson}</script>`,
    runtime,
    '</body>',
    '</html>',
  ].join('\n')
}
