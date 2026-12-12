import { esc, num, field, box, ctrl, cssValue } from './_helpers.js'

/**
 * 视频监控墙：大屏正中的实时视频占位。
 * 支持单画面、2×2、3×3 宫格；每格可挂跳转或弹窗（热点由编辑器按 grid 生成）。
 */

const LAYOUTS = {
  1: { cols: 1, rows: 1 },
  4: { cols: 2, rows: 2 },
  9: { cols: 3, rows: 3 },
  16: { cols: 4, rows: 4 },
}

export default {
  id: 'comp-videowall',
  kind: 'component',
  group: '大屏装饰',
  name: '视频监控墙',
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><rect x="2" y="3.5" width="12" height="9" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.1"/><path d="M6.6 6.4l3.2 1.6-3.2 1.6z" fill="currentColor"/></svg>',
  size: { w: 760, h: 460 },
  defaultProps: {
    count: '4',
    title: '实时监控',
    cameras: [
      { name: '东门入口', status: 'online' },
      { name: '前台大厅', status: 'online' },
      { name: '机房 A', status: 'offline' },
      { name: '停车场', status: 'online' },
    ],
    accent: '#58c8ff',
    showTimer: true,
  },
  propSchema: [
    { key: 'count', label: '画面数', type: 'select', options: ['1', '4', '9', '16'] },
    { key: 'title', label: '标题', type: 'text' },
    { key: 'cameras', label: '摄像头 JSON', type: 'json' },
    { key: 'accent', label: '主色', type: 'color' },
    { key: 'showTimer', label: '显示时间戳', type: 'boolean', group: '显示' },
  ],
  render(props, ctx) {
    const theme = ctx && ctx.theme === 'dark' ? 'dark' : 'light'
    const dark = theme === 'dark'
    const count = Number(props.count) || 4
    const layout = LAYOUTS[count] || LAYOUTS[4]
    const cameras = Array.isArray(props.cameras) ? props.cameras : []
    const accent = cssValue(props.accent, '#58c8ff')
    const ink = dark ? '#dbe7f5' : '#1f2430'
    const muted = dark ? '#94a3b8' : '#6b7280'

    const cells = []
    for (let i = 0; i < layout.cols * layout.rows; i += 1) {
      const cam = cameras[i] && typeof cameras[i] === 'object' ? cameras[i] : {}
      const online = cam.status !== 'offline'
      cells.push(
        '<div data-camera="' + i + '" ' + ctrl('camera', cam.name || '画面 ' + (i + 1), { act: 'nav' }) + ' style="position:relative;cursor:pointer;overflow:hidden;border-radius:6px;border:1px solid ' + (dark ? 'rgba(120,160,220,.28)' : '#d7dee9') + ';background:' + (dark ? 'linear-gradient(160deg,#0b2338,#071626)' : '#f2f5fa') + '">' +
        /* 扫描线 */
        '<div style="position:absolute;inset:0;background:repeating-linear-gradient(0deg,rgba(88,200,255,.06) 0 1px,transparent 1px 4px)"></div>' +
        (online
          ? '<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:' + accent + ';opacity:.55"><svg viewBox="0 0 24 24" width="26" height="26"><path d="M8 6l10 6-10 6z" fill="currentColor"/></svg></div>'
          : '<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;color:' + muted + ';font-size:11px"><span style="font-size:16px">⚠</span>信号丢失</div>') +
        '<div style="position:absolute;left:6px;top:5px;display:flex;align-items:center;gap:4px;font-size:10px;color:' + (dark ? '#cfe4ff' : '#374151') + '">' +
        '<span style="width:5px;height:5px;border-radius:50%;background:' + (online ? '#0aa46b' : '#dc2626') + ';box-shadow:0 0 5px currentColor"></span>' +
        field('cameras.' + i + '.name', cam.name) + '</div>' +
        (props.showTimer === false ? '' : '<div style="position:absolute;right:6px;bottom:5px;font-size:10px;font-family:ui-monospace,Consolas,monospace;color:' + (dark ? '#7ba3cc' : '#6b7280') + '">2026-11-28 09:41</div>') +
        '</div>',
      )
    }

    const head = props.title
      ? (() => {
        const upto = Math.max(0, Math.min(layout.cols * layout.rows, cameras.length))
        const online = cameras.slice(0, upto).filter((c) => c && c.status !== 'offline').length
        return '<div style="display:flex;align-items:center;gap:6px;font-size:12px;color:' + ink + ';font-weight:600">' +
          '<span style="width:3px;height:12px;border-radius:2px;background:' + accent + '"></span>' +
          field('title', props.title) +
          '<span style="margin-left:auto;font-size:11px;font-weight:400;color:' + muted + '">' + upto + ' 路 · 在线 ' + online + '</span></div>'
      })()
      : ''

    return box(
      '<div style="width:100%;height:100%;display:flex;flex-direction:column;gap:6px;overflow:hidden">' +
      head +
      '<div style="flex:1;display:grid;grid-template-columns:repeat(' + layout.cols + ',minmax(0,1fr));grid-template-rows:repeat(' + layout.rows + ',minmax(0,1fr));gap:5px;min-height:0">' +
      cells.join('') + '</div></div>',
      {},
    )
  },
}
