import { esc, num, field, box, ctrl, cssValue } from './_helpers.js'

/**
 * 视频播放器占位：画面 + 进度条 + 播放控制。
 * 与「视频监控墙」不同，这是点播型播放器（课程、录像回放、宣传片）。
 */

export default {
  id: 'comp-player',
  kind: 'component',
  group: '大屏装饰',
  name: '视频播放器',
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><rect x="2" y="3" width="12" height="10" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.1"/><path d="M6.6 5.8l3.6 2.2-3.6 2.2z" fill="currentColor"/></svg>',
  size: { w: 520, h: 300 },
  defaultProps: {
    title: '系统培训视频',
    duration: '08:24',
    current: '02:16',
    progress: 27,
    accent: '#3b6ef5',
    poster: '产品介绍',
    showControls: true,
  },
  propSchema: [
    { key: 'title', label: '标题', type: 'text' },
    { key: 'poster', label: '封面文字', type: 'text' },
    { key: 'duration', label: '总时长', type: 'text' },
    { key: 'current', label: '当前进度', type: 'text' },
    { key: 'progress', label: '进度百分比', type: 'number' },
    { key: 'accent', label: '主色', type: 'color' },
    { key: 'showControls', label: '显示控制条', type: 'boolean', group: '显示' },
  ],
  render(props, ctx) {
    const theme = ctx && ctx.theme === 'dark' ? 'dark' : 'light'
    const dark = theme === 'dark'
    const accent = cssValue(props.accent, '#3b6ef5')
    const progress = Math.max(0, Math.min(100, num(props.progress, 0)))
    const ink = dark ? '#dbe7f5' : '#1f2430'
    const muted = dark ? '#94a3b8' : '#6b7280'

    const controls = props.showControls === false
      ? ''
      : '<div style="position:absolute;left:0;right:0;bottom:0;padding:8px 10px;display:flex;align-items:center;gap:8px;background:linear-gradient(0deg,rgba(2,8,18,.78),transparent)">' +
        '<span ' + ctrl('player', '播放', { act: 'local' }) + ' style="width:22px;height:22px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;background:' + accent + ';color:#fff">' +
        '<svg viewBox="0 0 24 24" width="10" height="10"><path d="M8 5l11 7-11 7z" fill="currentColor"/></svg></span>' +
        '<div style="flex:1;height:3px;border-radius:2px;background:rgba(255,255,255,.28);overflow:hidden">' +
        '<div style="width:' + progress + '%;height:100%;background:' + accent + '"></div></div>' +
        '<span style="font-size:10px;font-family:ui-monospace,Consolas,monospace;color:#e6edf7">' + field('current', props.current) + ' / ' + field('duration', props.duration) + '</span>' +
        '</div>'

    return box(
      '<div style="width:100%;height:100%;display:flex;flex-direction:column;gap:0;overflow:hidden;border-radius:10px;border:1px solid ' + (dark ? 'rgba(120,160,220,.22)' : '#e3e6ec') + ';background:' + (dark ? '#0b2338' : '#f2f5fa') + '">' +
      '<div style="position:relative;flex:1;min-height:0;display:flex;align-items:center;justify-content:center;background:' + (dark ? 'linear-gradient(160deg,#0b2338,#071626)' : 'linear-gradient(160deg,#eef3fb,#dfe7f3)') + '">' +
      '<div style="position:absolute;inset:0;background:repeating-linear-gradient(0deg,rgba(88,200,255,.05) 0 1px,transparent 1px 4px)"></div>' +
      '<div style="position:relative;display:flex;flex-direction:column;align-items:center;gap:6px;color:' + (dark ? '#9fc4ee' : '#64748b') + '">' +
      '<span ' + ctrl('player', '播放', { act: 'local' }) + ' style="width:46px;height:46px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;border:2px solid currentColor;opacity:.85">' +
      '<svg viewBox="0 0 24 24" width="18" height="18"><path d="M8 5l11 7-11 7z" fill="currentColor"/></svg></span>' +
      '<span style="font-size:11px">' + field('poster', props.poster) + '</span>' +
      '</div>' + controls +
      '</div>' +
      '<div style="padding:7px 10px;font-size:12px;font-weight:600;color:' + ink + ';border-top:1px solid ' + (dark ? 'rgba(120,160,220,.18)' : '#e3e6ec') + ';background:' + (dark ? 'rgba(12,32,54,.72)' : '#fff') + '">' + field('title', props.title) + '</div>' +
      '</div>',
      {},
    )
  },
}
