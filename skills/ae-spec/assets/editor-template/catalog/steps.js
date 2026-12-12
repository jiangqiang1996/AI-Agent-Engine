import { esc, num, field, box } from './_helpers.js'

/**
 * 步骤条 / 审批流：多步骤流程、审批节点、进度追踪都用它。
 * steps 支持状态：done / active / pending / error。
 */

const STATE_STYLE = {
  done: { dot: '#0aa46b', fg: '#ffffff', text: '#0a7a3d', line: '#0aa46b' },
  active: { dot: '#3b6ef5', fg: '#ffffff', text: '#3b6ef5', line: '#c9d8fb' },
  pending: { dot: '#c3cbd9', fg: '#ffffff', text: '#9aa4b2', line: '#e3e6ec' },
  error: { dot: '#dc2626', fg: '#ffffff', text: '#dc2626', line: '#f3c2c2' },
}

export default {
  id: 'comp-steps',
  kind: 'component',
  group: '导航与布局',
  name: '步骤条',
  icon: '<svg viewBox="0 0 16 16" width="14" height="14"><circle cx="3.5" cy="8" r="1.6" fill="currentColor"/><circle cx="8" cy="8" r="1.6" fill="none" stroke="currentColor" stroke-width="1.1"/><circle cx="12.5" cy="8" r="1.6" fill="none" stroke="currentColor" stroke-width="1.1"/><path d="M5.4 8h1.2M9.9 8h1.2" stroke="currentColor" stroke-width="1.1"/></svg>',
  size: { w: 620, h: 76 },
  defaultProps: {
    steps: [
      { title: '申请提交', desc: '张三 09:12', state: 'done' },
      { title: '部门审批', desc: '李四 09:40', state: 'done' },
      { title: '财务审批', desc: '进行中', state: 'active' },
      { title: '归档', desc: '', state: 'pending' },
    ],
    direction: 'horizontal',
  },
  propSchema: [
    {
      key: 'steps',
      label: '步骤',
      type: 'list',
      addLabel: '＋ 添加步骤',
      item: {
        type: 'object',
        fields: [
          { key: 'title', label: '标题', type: 'text' },
          { key: 'desc', label: '描述', type: 'text' },
          { key: 'state', label: '状态', type: 'select', options: ['done', 'active', 'pending', 'error'] },
        ],
      },
    },
    { key: 'direction', label: '方向', type: 'select', options: ['horizontal', 'vertical'] },
  ],
  render(props, ctx) {
    const theme = ctx && ctx.theme === 'dark' ? 'dark' : 'light'
    const dark = theme === 'dark'
    const steps = Array.isArray(props.steps) ? props.steps : []
    const vertical = props.direction === 'vertical'
    const muted = dark ? '#94a3b8' : '#9aa4b2'
    const ink = dark ? '#dbe7f5' : '#374151'

    if (vertical) {
      return box(
        '<div style="width:100%;height:100%;overflow:auto;padding:8px 4px">' +
        steps.map((step, index) => {
          const state = STATE_STYLE[step && step.state] ? step.state : 'pending'
          const style = STATE_STYLE[state]
          const dotColor = dark && state === 'pending' ? '#334155' : style.dot
          const last = index === steps.length - 1
          return (
            '<div style="display:flex;gap:10px">' +
            '<div style="display:flex;flex-direction:column;align-items:center">' +
            '<span style="width:22px;height:22px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:11px;color:#fff;background:' + dotColor + '">' + (state === 'done' ? '✓' : state === 'error' ? '!' : index + 1) + '</span>' +
            (last ? '' : '<span style="flex:1;width:2px;min-height:28px;background:' + (dark && state === 'pending' ? 'rgba(120,160,220,.25)' : style.line) + '"></span>') +
            '</div>' +
            '<div style="padding-bottom:14px;min-width:0">' +
            '<div style="font-size:13px;font-weight:600;color:' + (state === 'pending' ? muted : ink) + '">' + field('steps.' + index + '.title', step && step.title) + '</div>' +
            (step && step.desc ? '<div style="font-size:11px;color:' + muted + ';margin-top:2px">' + esc(step.desc) + '</div>' : '') +
            '</div></div>'
          )
        }).join('') +
        '</div>',
        {},
      )
    }

    return box(
      '<div style="width:100%;height:100%;display:flex;align-items:flex-start;gap:0;overflow:hidden">' +
      steps.map((step, index) => {
        const state = STATE_STYLE[step && step.state] ? step.state : 'pending'
        const style = STATE_STYLE[state]
        const last = index === steps.length - 1
        const dotColor = dark && state === 'pending' ? '#334155' : style.dot
        const lineColor = dark && state === 'pending' ? 'rgba(120,160,220,.25)' : style.line
        return (
          '<div style="flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;position:relative">' +
          (last ? '' : '<span style="position:absolute;left:50%;top:11px;width:100%;height:2px;background:' + lineColor + '"></span>') +
          '<span style="position:relative;z-index:1;width:24px;height:24px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:11px;color:#fff;background:' + dotColor + '">' + (state === 'done' ? '✓' : state === 'error' ? '!' : index + 1) + '</span>' +
          '<div style="margin-top:6px;text-align:center;font-size:12px;font-weight:600;color:' + (state === 'pending' ? muted : ink) + '">' + field('steps.' + index + '.title', step && step.title) + '</div>' +
          (step && step.desc ? '<div style="font-size:11px;color:' + muted + ';margin-top:2px;text-align:center">' + esc(step.desc) + '</div>' : '') +
          '</div>'
        )
      }).join('') +
      '</div>',
      {},
    )
  },
}
