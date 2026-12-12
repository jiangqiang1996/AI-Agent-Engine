/**
 * 交付压缩包（零依赖）
 *
 * 包内固定为：
 *   spec.html                     自包含只读页面（双击即看，离线）
 *   spec.json                     规格目录（可放回工作区继续编辑）
 *   docs/*.md                     文档正文真源（图片保持工作区相对路径）
 *   assets/*                      引用的图片素材（spec.html 已内嵌，这里供再编辑）
 *   catalog/*.js                  本期自定义目录模块（如有）
 *   README.md                     包内说明
 *
 * 构建检查未通过时不生成压缩包。
 */

import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'

import { runBuild } from './build.mjs'
import { sectionDocFile, toManifest } from './docs.mjs'
import { isImageFile } from './model.mjs'
import { artifactName, isInside, isInsideReal, workspaceDirs } from './paths.mjs'
import { createZip } from './zip.mjs'

/** 递归收集目录下的文件（相对 root 的正斜杠路径） */
export function walkFiles(root, options = {}) {
  const skip = new Set(options.skip || [])
  const out = []
  if (!root || !existsSync(root)) return out
  const visit = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (skip.has(entry.name)) continue
      const full = join(dir, entry.name)
      if (entry.isDirectory()) visit(full)
      else if (entry.isFile()) out.push(relative(root, full).split(sep).join('/'))
    }
  }
  visit(root)
  return out.sort()
}

/** 包内说明：打开方式、包内容与继续编辑的方法 */
export function bundleReadme({ title, version, updatedAt, pages, elements, counts, docs }) {
  return [
    `# ${title || '需求规格'} · 交付包`,
    '',
    `- 版本：${version || '1.0.0'}`,
    `- 更新时间：${updatedAt || ''}`,
    `- 文档：${docs} 篇 Markdown（\`docs/\`，一章一文件）`,
    `- 原型：${pages} 页 / ${elements} 个元素`,
    `- 批注：${counts?.total ?? 0} 条`,
    '',
    '## 怎么打开',
    '',
    '1. 直接双击 `spec.html`，用浏览器打开即可（离线、无需任何服务）。',
    '2. 页面顶部可切换「原型 / 文档」；原型可按页面页签切换、点击带跳转的元素。',
    '3. 需要全屏演示时点右上角「全屏预览」，按 Esc 退出。',
    '',
    '> `spec.html` 是构建期生成的自包含快照：文档正文、原型、批注、图片全部内嵌，',
    '> 不读取外部文件、不发网络请求。',
    '',
    '## 包内文件',
    '',
    '| 文件 | 说明 |',
    '|---|---|',
    '| `spec.html` | 自包含只读页面（原型 + 文档 + 批注） |',
    '| `spec.json` | 规格目录：元信息、章节清单、原型页面与批注 |',
    '| `docs/*.md` | 文档正文真源，一章一个文件，可直接用任意 Markdown 工具编辑 |',
    '| `assets/` | 图片素材（文档与原型都以工作区相对路径引用） |',
    '| `catalog/` | 自定义组件目录模块（如有） |',
    '',
    '## 继续编辑',
    '',
    '把 `spec.json`、`docs/`、`assets/`（以及 `catalog/`）一起放到需求工作区',
    '`<项目根>/ae/spec/<日期>/<需求名>/`，再执行：',
    '',
    '```bash',
    'node <技能目录>/scripts/spec.mjs editor --date <日期> --name <需求名>',
    '```',
    '',
  ].join('\n')
}

/**
 * 打包导出。
 * @param {{cwd?:string,slug?:string,date?:string,name?:string,workspace?:object}} opts
 */
export async function runExport(opts = {}) {
  const workspace = opts.workspace || workspaceDirs(opts.cwd || process.cwd(), {
    slug: opts.slug,
    date: opts.date,
    name: opts.name,
  })
  if (!existsSync(workspace.specPath)) {
    throw new Error(`未找到 ${workspace.specPath}，请先创建并编辑规格`)
  }

  const build = await runBuild({ ...opts, workspace })
  if (!build.ok) {
    const error = new Error('检查未通过，未生成交付包。先修复渲染问题、缺失素材与阻断项后重试。')
    // 命令行拿到完整检查报告，而不是只剩一句结论
    error.checkResult = build
    throw error
  }

  const entries = []
  const push = (name, data) => entries.push({ name, data })
  push('spec.html', readFileSync(build.htmlPath))
  push('spec.json', readFileSync(build.specTocPath))

  const manifest = toManifest(build.spec)
  for (const section of manifest.sections || []) {
    const rel = sectionDocFile(section)
    const full = resolve(workspace.dir, rel)
    if (!isInside(workspace.docsDir, full) || !isInsideReal(workspace.dir, full) || !isInsideReal(workspace.docsDir, full) || !existsSync(full)) {
      throw new Error(`交付包缺少文档文件：${rel}`)
    }
    push(rel, readFileSync(full))
  }
  // assets/ 与 catalog/ 本身可能是指向工作区外的链接：整目录复制前先确认真实位置
  for (const dir of [workspace.assetsDir, workspace.catalogDir]) {
    if (existsSync(dir) && !isInsideReal(workspace.dir, dir)) {
      throw new Error(`素材 / 目录路径指向工作区外：${dir}`)
    }
  }
  for (const rel of walkFiles(workspace.assetsDir)) {
    // assets/ 是图片素材目录：只交付受支持的图片，别把误放进去的任意文件打进包
    if (!isImageFile(rel)) continue
    push(`assets/${rel}`, readFileSync(join(workspace.assetsDir, rel)))
  }
  for (const rel of walkFiles(workspace.catalogDir)) {
    push(`catalog/${rel}`, readFileSync(join(workspace.catalogDir, rel)))
  }

  const meta = build.spec.meta || {}
  push('README.md', bundleReadme({
    title: meta.title,
    version: meta.version,
    updatedAt: meta.updatedAt,
    pages: build.render.pages,
    elements: build.render.elements,
    counts: build.counts,
    docs: build.docCount,
  }))

  const zip = createZip(entries)
  // 与工作区日期层使用同一个日期戳：同一份规格无论哪天导出，文件名都稳定
  const safeSlugName = artifactName(meta.title || workspace.name, workspace.name)
  const outPath = join(workspace.distDir, `${safeSlugName}-${workspace.date}.zip`)
  mkdirSync(dirname(outPath), { recursive: true })
  // 先写临时文件再改名：中途失败不会留下半个 zip
  const tmpPath = `${outPath}.tmp-${process.pid}`
  try {
    writeFileSync(tmpPath, zip)
    renameSync(tmpPath, outPath)
  } catch (error) {
    rmSync(tmpPath, { force: true })
    throw error
  }

  return {
    workspace,
    outPath,
    fileName: basename(outPath),
    buffer: zip,
    entries: entries.map((entry) => entry.name),
    size: zip.length,
    pages: build.render.pages,
    elements: build.render.elements,
    counts: build.counts,
    docCount: build.docCount,
    build,
  }
}
