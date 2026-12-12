import { esc, num, field, box, ctrl, cssValue } from './_helpers.js'

/**
 * 音频播放器占位：波形 + 播放键 + 时间轴 + 音量。
 * 用于语音播报、会议录音、客服通话回放等场景。
 */

function wavePath(seed, bars, height) {
  let d = ''
  for (let i = 0; i < bars; i += 1) {
    const h = (Math.sin((i + seed) * 1.7) * 0.5 + 0.5) * height
    const x = (i / bars) * 100
    d += `M${(x).toFixed(1)} ${((height - h) / 2).toFixed(1)}v${h.toFixed(1)}`
  }
  return d
}

export default {
  id: 'comp-audio',
  kind: 'component',
  group: '大屏装饰',
  name: '音频播放器',
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><path d="M4 3v10M7 5v6M10 2.5v11M13 5.5v5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>',
  size: { w: 460, h: 88 },
  defaultProps: {
    title: '会议录音',
    duration: '12:36',
    current: '03:12',
    progress: 25,
    playing: true,
    accent: '#3b6ef5',
    bars: 48,
  },
  propSchema: [
    { key: 'title', label: '标题', type: 'text' },
    { key: 'duration', label: '总时长', type: 'text' },
    { key: 'current', label: '当前进度', type: 'text' },
    { key: 'progress', label: '进度百分比', type: 'number' },
    { key: 'playing', label: '播放中', type: 'boolean' },
    { key: 'accent', label: '主色', type: 'color' },
    { key: 'bars', label: '波形条数', type: 'number' },
  ],
  render(props, ctx) {
    const theme = ctx && ctx.theme === 'dark' ? 'dark' : 'light'
    const dark = theme === 'dark'
    const accent = cssValue(props.accent, '#3b6ef5')
    const progress = Math.max(0, Math.min(100, num(props.progress, 0)))
    const bars = Math.max(8, Math.min(160, num(props.bars, 48)))
    const ink = dark ? '#dbe7f5' : '#1f2430'
    const muted = dark ? '#94a3b8' : '#6b7280'

    const played = Math.round((progress / 100) * bars)
    const wave = wavePath(3, bars, 26)
    const playedWave = wavePath(3, Math.max(1, played), 26)

    return box(
      '<div style="width:100%;height:100%;display:flex;align-items:center;gap:12px;padding:10px 14px;border-radius:10px;border:1px solid ' + (dark ? 'rgba(120,160,220,.22)' : '#e3e6ec') + ';background:' + (dark ? 'rgba(12,32,54,.72)' : '#ffffff') + ';overflow:hidden">' +
      /* 播放键 */
      '<span ' + ctrl('player', props.playing === false ? '播放' : '暂停', { act: 'local' }) + ' style="flex:0 0 auto;width:38px;height:38px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;background:' + accent + ';color:#fff">' +
      (props.playing === false
        ? '<svg viewBox="0 0 24 24" width="16" height="16"><path d="M8 5l11 7-11 7z" fill="currentColor"/></svg>'
        : '<svg viewBox="0 0 24 24" width="16" height="16"><rect x="7" y="5" width="3.4" height="14" fill="currentColor"/><rect x="13.6" y="5" width="3.4" height="14" fill="currentColor"/></svg>') +
      '</span>' +
      '<div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:5px">' +
      '<div style="display:flex;align-items:baseline;gap:8px;min-width:0">' +
      '<span style="font-size:13px;font-weight:600;color:' + ink + ';overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + field('title', props.title) + '</span>' +
      '<span style="margin-left:auto;font-size:11px;font-family:ui-monospace,Consolas,monospace;color:' + muted + '">' + field('current', props.current) + ' / ' + field('duration', props.duration) + '</span>' +
      '</div>' +
      '<div style="position:relative;height:28px">' +
      '<svg viewBox="0 0 100 26" preserveAspectRatio="none" width="100%" height="100%"><path d="' + wave + '" stroke="' + (dark ? 'rgba(148,197,255,.42)' : '#c3cbd9') + '" stroke-width="1.6" stroke-linecap="round"/></svg>' +
      '<div style="position:absolute;inset:0;width:' + progress + '%;overflow:hidden">' +
      '<svg viewBox="0 0 100 26" preserveAspectRatio="none" width="100%" height="100%"><path d="' + playedWave + '" stroke="' + accent + '" stroke-width="1.6" stroke-linecap="round"/></svg>' +
      '</div>' +
      '</div>' +
      '</div></div>',
      {},
    )
  },
}
