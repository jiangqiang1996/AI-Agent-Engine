import { esc, num, field, box, ctrl } from './_helpers.js'

/**
 * 文件 / 图片上传网格：真实表单里的附件区，支持进度与失败态。
 */

export default {
  id: 'comp-filelist',
  kind: 'component',
  group: '表单',
  name: '附件列表',
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><path d="M9.5 3.5 5 8a2 2 0 002.8 2.8l4.5-4.5a3 3 0 00-4.2-4.2L3.6 6.6" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/></svg>',
  size: { w: 420, h: 140 },
  defaultProps: {
    files: [
      { name: '营业执照.png', size: '1.2 MB', state: 'done' },
      { name: '授权书.pdf', size: '860 KB', state: 'done' },
      { name: '合同扫描件.pdf', size: '2.4 MB', state: 'uploading', progress: 62 },
      { name: '身份证反面.jpg', size: '480 KB', state: 'error', note: '格式不支持' },
    ],
    showAdd: true,
    addText: '上传文件',
  },
  propSchema: [
    { key: 'files', label: '文件 JSON', type: 'json' },
    { key: 'showAdd', label: '显示上传按钮', type: 'boolean', group: '显示' },
    { key: 'addText', label: '上传按钮文字', type: 'text', group: '显示' },
  ],
  render(props, ctx) {
    const theme = ctx && ctx.theme === 'dark' ? 'dark' : 'light'
    const dark = theme === 'dark'
    const files = Array.isArray(props.files) ? props.files : []
    const ink = dark ? '#dbe7f5' : '#374151'
    const muted = dark ? '#94a3b8' : '#6b7280'
    const line = dark ? 'rgba(120,160,220,.2)' : '#eef1f6'

    const rows = files.map((file, index) => {
      const state = file && file.state === 'error' ? 'error' : file && file.state === 'uploading' ? 'uploading' : 'done'
      const icon = state === 'error' ? '⚠' : state === 'uploading' ? '⏳' : '📄'
      const tone = state === 'error' ? '#dc2626' : state === 'uploading' ? '#3b6ef5' : '#0aa46b'
      const progress = Math.max(0, Math.min(100, num(file && file.progress, 0)))
      return '<div data-card style="display:flex;align-items:center;gap:8px;padding:7px 9px;border-radius:6px;border:1px solid ' + line + '">' +
        '<span style="font-size:13px">' + icon + '</span>' +
        '<div style="flex:1;min-width:0">' +
        '<div style="font-size:12px;color:' + ink + ';overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + field('files.' + index + '.name', file && file.name) + '</div>' +
        (state === 'uploading'
          ? '<div style="margin-top:3px;height:4px;border-radius:2px;background:' + (dark ? 'rgba(120,160,220,.2)' : '#eef1f6') + '"><div style="width:' + progress + '%;height:100%;border-radius:2px;background:' + tone + '"></div></div>'
          : '<div style="font-size:11px;color:' + muted + ';margin-top:1px">' + esc(file && file.size || '') + (file && file.note ? ' · ' + esc(file.note) : '') + '</div>') +
        '</div>' +
        '<span ' + ctrl('button', state === 'error' ? '重试' : state === 'uploading' ? '上传中' : '完成', { act: 'local' }) + ' style="font-size:11px;cursor:pointer;color:' + tone + '">' + (state === 'error' ? '重试' : state === 'uploading' ? progress + '%' : '✓') + '</span>' +
        '<span ' + ctrl('button', '移除 ' + (file && file.name || ''), { act: 'hide' }) + ' style="font-size:12px;cursor:pointer;color:' + muted + '">✕</span>' +
        '</div>'
    }).join('')

    const empty = files.length
      ? ''
      : '<div style="padding:18px;text-align:center;font-size:12px;color:' + muted + '">还没有上传任何文件</div>'

    return box(
      '<div style="width:100%;height:100%;display:flex;flex-direction:column;gap:6px;overflow:auto">' + rows + empty +
      (props.showAdd === false ? '' : '<div ' + ctrl('button', props.addText || '上传文件', { act: 'local' }) + ' style="display:flex;align-items:center;justify-content:center;gap:6px;padding:10px;border:1px dashed ' + (dark ? 'rgba(120,160,220,.4)' : '#b6c0d1') + ';border-radius:6px;cursor:pointer;font-size:12px;color:' + (dark ? '#7dd3fc' : '#3b6ef5') + '">＋ ' + field('addText', props.addText || '上传文件') + '</div>') +
      '</div>',
      {},
    )
  },
}
