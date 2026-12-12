/**
 * 结果文本报告（零依赖，供 CLI 与编辑器 tools 共用）。
 * 只负责格式化，不写盘、不改变退出码。
 */

export function formatCheckReport(result) {
  const check = result.render
  const lines = []
  lines.push('需求规格检查')
  lines.push(`  工作区     ${result.workspace.dir}`)
  lines.push(`  原型页面   ${check.pages} 页 / ${check.elements} 元素`)
  lines.push(`  目录问题   ${result.catalogErrors.length} 个`)
  for (const problem of result.catalogErrors.slice(0, 10)) {
    lines.push(`    · [${problem.layer}/${problem.file}] ${problem.error}`)
  }
  lines.push(`  渲染问题   ${check.problems.length} 个`)
  for (const problem of check.problems.slice(0, 30)) {
    lines.push(`    · 页面 ${problem.pageId} 元素 ${problem.elementId} [${problem.kind}] ${problem.detail}`)
  }
  const interactions = check.interactions || []
  lines.push(`  交互提醒   ${interactions.length} 个（控件可点，但还没有跳转目标）`)
  for (const item of interactions.slice(0, 20)) {
    lines.push(`    · 页面 ${item.pageId} 元素 ${item.elementId} [${item.kind}] ${item.detail}`)
  }
  lines.push(`  一致性问题 ${result.consistency.problems.length} 个`)
  for (const problem of result.consistency.problems.slice(0, 20)) {
    lines.push(`    · [${problem.kind}] ${problem.detail}`)
  }
  lines.push(`  阻断问题   ${result.hardConsistency.length} 个`)
  lines.push(`  图片问题   ${result.imageProblems.length} 个`)
  for (const item of result.imageProblems.slice(0, 10)) {
    lines.push(`    · ${item.src}${item.reason ? `（${item.reason}）` : ''}`)
  }
  lines.push(`  缺失文档   ${result.missingDocs.length} 个`)
  for (const doc of result.missingDocs.slice(0, 10)) {
    const reason = doc.reason === 'outside' ? '（越界）' : doc.reason === 'not-file' ? '（不是文件）' : ''
    lines.push(`    · ${doc.file}${reason}`)
  }
  if (result.missingSpec) {
    lines.push('  缺失目录   spec.json 不存在（先在需求工作区运行 editor 命令）')
  }
  return lines.join('\n')
}

/** 汇总一行结论（CLI 退出码提示用） */
export function checkConclusion(result) {
  return result.ok
    ? '检查通过（未写任何文件）。'
    : '检查未通过：先修复渲染问题、缺失素材 / 文档与阻断项，再构建交付物。'
}

/** 多页面 HTML 原型工程的产物摘要 */
export function formatPrototypeReport(result) {
  return [
    '多页面 HTML 原型工程导出完成',
    `  工作区     ${result.workspace.dir}`,
    `  工程       ${result.projectDir}`,
    `  页面       ${result.pages} 页`,
    `  文件       ${result.entries.length} 个`,
    `  图片       ${result.images} 张`,
  ].join('\n')
}

/** 构建成功的产物摘要 */
export function formatBuildReport(result) {
  return [
    '需求规格静态导出完成',
    `  工作区     ${result.workspace.dir}`,
    `  只读页面   ${result.htmlPath}`,
    `  目录       ${result.specTocPath}`,
    `  文档       ${result.docCount} 篇（工作区 docs/）`,
    `  内联图片   ${result.inlinedImages} 张`,
    `  批注合计   ${result.counts.total} 条`,
  ].join('\n')
}
