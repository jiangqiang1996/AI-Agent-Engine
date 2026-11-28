#!/usr/bin/env node
/**
 * collect-diff.mjs — 收集代码审查范围（随技能自带）
 *
 * 纯 Node 标准库实现，只读仓库：不修改、不暂存、不提交、不写业务代码。
 * 供代码审查流程产出「本次要审什么」的确定性清单，落 ae/<slug>/scope.json。
 *
 * 用法：
 *   node collect-diff.mjs [--mode worktree|staged|range] [--base <ref>] [--head <ref>]
 *     [--paths <glob...>] [--cwd <仓库根>] [--out <文件>]
 *     [--diff-context <n>] [--max-diff-bytes <n>] [--no-diff] [--json]
 *
 *   --mode    缺省按输入推断：给了 --base/--head 视为 range，否则 worktree
 *   --base    range 模式的基准 ref（必填）
 *   --head    range 模式的终点 ref（缺省 HEAD）
 *   --paths   只保留匹配这些 glob 的变更文件；可多次出现或逗号分隔
 *   --cwd     仓库工作目录，缺省当前目录
 *   --out     产物路径，缺省 <cwd>/ae/<slug>/scope.json
 *   选项同时支持 --name value 与 --name=value 两种写法；未知参数一律报错（exit 2）。
 *
 * 输出：
 *   - 文件：scope.json —— { version, generatedAt, repository, range, paths, stats, files, diff, ... }
 *   - stdout：单行 JSON 摘要（--json 时输出完整 payload）
 *   退出码：成功 0；参数错误 / 非 git 仓库 / 无法推导产物目录 均为 2，stderr 中文说明。
 */

import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const MODES = ['worktree', 'staged', 'range']
const STATUS_MAP = {
  A: 'added',
  M: 'modified',
  D: 'deleted',
  R: 'renamed',
  C: 'copied',
  T: 'typechange',
  U: 'unmerged',
  X: 'unknown',
  B: 'unknown',
}
const DEFAULT_DIFF_CONTEXT = 3
const DEFAULT_MAX_DIFF_BYTES = 200000
const MAX_UNTRACKED_DIFF_LINES = 200
const BINARY_PROBE_BYTES = 8000

const OPTION_NAMES = [
  '--mode',
  '--base',
  '--head',
  '--paths',
  '--cwd',
  '--out',
  '--diff-context',
  '--max-diff-bytes',
  '--no-diff',
  '--json',
  '--help',
]
const MULTI_OPTIONS = new Set(['--paths'])
const FLAG_OPTIONS = new Set(['--no-diff', '--json', '--help'])

const USAGE =
  '用法 node collect-diff.mjs [--mode worktree|staged|range] [--base <ref>] [--head <ref>] ' +
  '[--paths <glob...>] [--cwd <仓库根>] [--out <文件>] [--diff-context <n>] ' +
  '[--max-diff-bytes <n>] [--no-diff] [--json]'

/** 参数错误 / 环境错误：写 stderr 并退出 2。 */
export function fail(message) {
  process.stderr.write(String(message) + '\n')
  process.exit(2)
}

function parsePositiveInt(name, value, min) {
  const num = Number(value)
  if (!Number.isInteger(num) || num < min) {
    throw new Error('参数 ' + name + ' 须为不小于 ' + min + ' 的整数，收到：' + value)
  }
  return num
}

/**
 * 解析命令行参数（纯函数，便于单测）。
 * 同时支持 --name value 与 --name=value；未知参数与缺值抛错。
 */
export function parseArgs(argv) {
  const opts = {
    mode: null,
    base: null,
    head: null,
    paths: [],
    cwd: null,
    out: null,
    diffContext: DEFAULT_DIFF_CONTEXT,
    maxDiffBytes: DEFAULT_MAX_DIFF_BYTES,
    noDiff: false,
    json: false,
    help: false,
  }

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (!arg.startsWith('--')) {
      throw new Error('未知参数 "' + arg + '"：位置参数不被接受，请用 --paths 指定路径模式')
    }
    const eq = arg.indexOf('=')
    const name = eq === -1 ? arg : arg.slice(0, eq)
    const inline = eq === -1 ? null : arg.slice(eq + 1)
    if (!OPTION_NAMES.includes(name)) {
      throw new Error('未知参数 ' + name + '：' + USAGE)
    }

    if (FLAG_OPTIONS.has(name)) {
      if (inline !== null) {
        throw new Error('参数 ' + name + ' 不接受取值：' + USAGE)
      }
      if (name === '--no-diff') opts.noDiff = true
      else if (name === '--json') opts.json = true
      else opts.help = true
      continue
    }

    if (MULTI_OPTIONS.has(name)) {
      const values = []
      if (inline !== null) values.push(inline)
      while (i + 1 < argv.length && !argv[i + 1].startsWith('--')) {
        i += 1
        values.push(argv[i])
      }
      if (values.length === 0) {
        throw new Error('参数 ' + name + ' 缺少取值：' + USAGE)
      }
      for (const value of values) {
        for (const part of value.split(',')) {
          const trimmed = part.trim()
          if (trimmed) opts.paths.push(trimmed)
        }
      }
      continue
    }

    let value
    if (inline !== null) {
      value = inline
    } else {
      value = argv[i + 1]
      if (value === undefined || value.startsWith('--')) {
        throw new Error('参数 ' + name + ' 缺少取值：' + USAGE)
      }
      i += 1
    }
    if (value === '') {
      throw new Error('参数 ' + name + ' 缺少取值：' + USAGE)
    }

    if (name === '--mode') opts.mode = value
    else if (name === '--base') opts.base = value
    else if (name === '--head') opts.head = value
    else if (name === '--cwd') opts.cwd = value
    else if (name === '--out') opts.out = value
    else if (name === '--diff-context') opts.diffContext = parsePositiveInt(name, value, 0)
    else if (name === '--max-diff-bytes') opts.maxDiffBytes = parsePositiveInt(name, value, 1)
  }

  return opts
}

/**
 * 归一化审查范围（纯函数）。
 * 未显式给 --mode 时：给了 --base/--head 推断 range，否则 worktree。
 */
export function normalizeRange(opts = {}) {
  const explicit = opts.mode && opts.mode !== 'auto' ? opts.mode : null
  if (explicit && !MODES.includes(explicit)) {
    throw new Error('不支持的 --mode：' + explicit + '（可选：' + MODES.join(' / ') + '）')
  }
  const mode = explicit ?? (opts.base || opts.head ? 'range' : 'worktree')

  if (mode !== 'range') {
    if (opts.base || opts.head) {
      throw new Error('--base / --head 只在 range 模式有效')
    }
    return { mode, base: null, head: null, spec: mode === 'staged' ? '--cached' : 'worktree' }
  }

  if (!opts.base) {
    throw new Error('range 模式需要 --base <ref>（--head 缺省为 HEAD）')
  }
  const head = opts.head || 'HEAD'
  return { mode, base: opts.base, head, spec: opts.base + '...' + head }
}

/**
 * 由归一化范围生成一组或多组「git diff 的修订参数」（纯函数，不含 `diff` 子命令本身）。
 * worktree + 无 HEAD（未产生提交的仓库）时拆成「未暂存 + 已暂存」两组。
 */
export function buildDiffArgSets(range, hasHead = true) {
  if (range.mode === 'staged') return [['--cached']]
  if (range.mode === 'range') return [[range.spec]]
  if (hasHead) return [['HEAD']]
  return [[], ['--cached']]
}

/**
 * 把 glob 编译为正则（纯函数）。
 * `**` 跨目录、`*` 不跨目录、`?` 单字符；结尾 `/` 视为目录前缀，等价追加 `**`。
 */
export function globToRegExp(pattern) {
  let normalized = String(pattern).replace(/\\/g, '/').replace(/^\.\//, '')
  if (normalized.endsWith('/')) normalized += '**'
  let source = '^'
  for (let i = 0; i < normalized.length; i += 1) {
    const ch = normalized[i]
    if (ch === '*') {
      if (normalized[i + 1] === '*') {
        if (normalized[i + 2] === '/') {
          source += '(?:.*/)?'
          i += 2
        } else {
          source += '.*'
          i += 1
        }
      } else {
        source += '[^/]*'
      }
    } else if (ch === '?') {
      source += '[^/]'
    } else if ('+^$()[]{}|.\\'.includes(ch)) {
      source += '\\' + ch
    } else {
      source += ch
    }
  }
  source += '$'
  return new RegExp(source)
}

/** 单文件路径是否命中 glob；无斜杠的模式同时匹配完整路径与基名（纯函数）。 */
export function matchGlob(pattern, filePath) {
  const path = String(filePath).replace(/\\/g, '/')
  const pat = String(pattern).replace(/\\/g, '/').replace(/^\.\//, '')
  const re = globToRegExp(pat)
  if (!pat.includes('/')) {
    const base = path.split('/').pop()
    return re.test(path) || re.test(base)
  }
  return re.test(path)
}

/** 按 glob 列表过滤变更文件（同时看新路径与旧路径），纯函数。 */
export function filterFiles(files, patterns) {
  if (!patterns || patterns.length === 0) return files.slice()
  return files.filter((file) =>
    patterns.some(
      (pattern) => matchGlob(pattern, file.path) || (file.oldPath && matchGlob(pattern, file.oldPath)),
    ),
  )
}

/** 解析 `git diff --name-status -z` 的 NUL 分隔输出（纯函数）。 */
export function parseNameStatusZ(text) {
  const parts = String(text ?? '').split('\0')
  const records = []
  let i = 0
  while (i < parts.length) {
    const status = parts[i]
    if (!status) {
      i += 1
      continue
    }
    const letter = status[0]
    if (letter === 'R' || letter === 'C') {
      const oldPath = parts[i + 1]
      const newPath = parts[i + 2]
      if (newPath === undefined) break
      records.push({ status: STATUS_MAP[letter], oldPath, path: newPath })
      i += 3
    } else {
      const path = parts[i + 1]
      if (path === undefined) break
      records.push({ status: STATUS_MAP[letter] ?? 'modified', oldPath: null, path })
      i += 2
    }
  }
  return records
}

/** 解析 `git diff --numstat -z` 的 NUL 分隔输出（纯函数）。二进制增删记为 null。 */
export function parseNumstatZ(text) {
  const parts = String(text ?? '').split('\0')
  const records = []
  let i = 0
  while (i < parts.length) {
    const header = parts[i]
    if (!header) {
      i += 1
      continue
    }
    const first = header.indexOf('\t')
    const second = header.indexOf('\t', first + 1)
    if (first === -1 || second === -1) {
      i += 1
      continue
    }
    const addRaw = header.slice(0, first)
    const delRaw = header.slice(first + 1, second)
    const rest = header.slice(second + 1)
    const binary = addRaw === '-' || delRaw === '-'
    const additions = binary ? null : Number(addRaw)
    const deletions = binary ? null : Number(delRaw)

    if (rest === '') {
      const oldPath = parts[i + 1]
      const newPath = parts[i + 2]
      if (newPath === undefined) break
      records.push({ path: newPath, oldPath, additions, deletions, binary })
      i += 3
    } else {
      records.push({ path: rest, oldPath: null, additions, deletions, binary })
      i += 1
    }
  }
  return records
}

/** 合并 name-status 与 numstat 记录（纯函数）。 */
export function mergeFileRecords(nameStatus, numstat) {
  const byPath = new Map()
  for (const rec of numstat) byPath.set(rec.path, rec)
  const out = []
  const seen = new Set()
  for (const rec of nameStatus) {
    const stat = byPath.get(rec.path)
    out.push({
      path: rec.path,
      oldPath: rec.oldPath ?? null,
      status: rec.status,
      additions: stat ? stat.additions : null,
      deletions: stat ? stat.deletions : null,
      binary: stat ? stat.binary : false,
      untracked: false,
    })
    seen.add(rec.path)
  }
  for (const rec of numstat) {
    if (seen.has(rec.path)) continue
    out.push({
      path: rec.path,
      oldPath: rec.oldPath ?? null,
      status: 'modified',
      additions: rec.additions,
      deletions: rec.deletions,
      binary: rec.binary,
      untracked: false,
    })
  }
  return out
}

/** 统计变更规模（纯函数）。 */
export function summarizeChanges(files) {
  const byStatus = {}
  for (const key of Object.values(STATUS_MAP)) byStatus[key] = 0
  let additions = 0
  let deletions = 0
  let binary = 0
  for (const file of files) {
    const key = Object.prototype.hasOwnProperty.call(byStatus, file.status) ? file.status : 'unknown'
    byStatus[key] += 1
    if (typeof file.additions === 'number') additions += file.additions
    if (typeof file.deletions === 'number') deletions += file.deletions
    if (file.binary) binary += 1
  }
  return { files: files.length, additions, deletions, binary, byStatus }
}

/** 按上限截断 diff（纯函数）。 */
export function truncateDiff(diff, maxChars) {
  const text = String(diff ?? '')
  if (text.length <= maxChars) return { text, truncated: false }
  return {
    text: text.slice(0, maxChars) + '\n... [diff 已截断：超过 ' + maxChars + ' 字符，完整内容请直接读取文件]',
    truncated: true,
  }
}

/** 统计文本行数，忽略末尾空行（纯函数）。 */
export function countLines(text) {
  if (text === '') return 0
  const lines = String(text).split('\n')
  let count = lines.length
  if (lines[lines.length - 1] === '') count -= 1
  return count
}

/** 前若干字节含 NUL 视为二进制（纯函数）。 */
export function isBinaryBuffer(buffer) {
  const limit = Math.min(buffer.length, BINARY_PROBE_BYTES)
  for (let i = 0; i < limit; i += 1) {
    if (buffer[i] === 0) return true
  }
  return false
}

/** 从脚本自身路径推导所属技能名（不写死技能名）。 */
export function resolveOwningSkillName(scriptPath) {
  let dir = dirname(resolve(scriptPath))
  for (let depth = 0; depth < 6; depth += 1) {
    const name = basename(dir)
    if (/^ae-[a-z0-9-]+$/.test(name)) return name
    const parent = dirname(dir)
    if (parent === dir) break
    dir = parent
  }
  return null
}

/** 技能名 → 产物子目录 slug（去掉 ae- 前缀）。 */
export function skillSlug(skillName) {
  const name = String(skillName ?? '').trim()
  return name.startsWith('ae-') ? name.slice(3) : name
}

function runGit(args, cwd) {
  try {
    const stdout = execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      maxBuffer: 128 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    return { ok: true, stdout: stdout ?? '', stderr: '' }
  } catch (error) {
    return {
      ok: false,
      stdout: error && error.stdout ? String(error.stdout) : '',
      stderr: error && error.stderr ? String(error.stderr) : String((error && error.message) || error),
    }
  }
}

function synthesizeUntrackedDiff(cwd, filePath) {
  const abs = join(cwd, filePath)
  let buffer
  try {
    buffer = readFileSync(abs)
  } catch {
    return ''
  }
  if (isBinaryBuffer(buffer)) {
    return 'diff --git a/' + filePath + ' b/' + filePath + '\nnew file (binary)\n'
  }
  const lines = buffer.toString('utf8').split('\n')
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop()
  const shown = lines.slice(0, MAX_UNTRACKED_DIFF_LINES)
  const header =
    'diff --git a/' + filePath + ' b/' + filePath + '\nnew file mode 100644\n--- /dev/null\n+++ b/' +
    filePath + '\n@@ -0,0 +1,' + shown.length + ' @@\n'
  const body = shown.map((line) => '+' + line).join('\n')
  const tail = lines.length > shown.length
    ? '\n+... [未跟踪文件内容已截断，共 ' + lines.length + ' 行]'
    : ''
  return header + body + tail + '\n'
}

function unionRecords(...lists) {
  const byPath = new Map()
  for (const list of lists) {
    for (const rec of list) {
      if (!byPath.has(rec.path)) byPath.set(rec.path, rec)
    }
  }
  return [...byPath.values()]
}

function main() {
  const argv = process.argv.slice(2)
  let opts
  try {
    opts = parseArgs(argv)
  } catch (error) {
    fail(error.message)
  }

  if (opts.help) {
    process.stdout.write(USAGE + '\n')
    return
  }

  let range
  try {
    range = normalizeRange(opts)
  } catch (error) {
    fail(error.message)
  }

  const cwd = resolve(opts.cwd ?? process.cwd())
  const probe = runGit(['rev-parse', '--is-inside-work-tree'], cwd)
  if (!probe.ok || probe.stdout.trim() !== 'true') {
    fail(
      '当前目录不在 git 仓库内：' + cwd + '\n请用 --cwd <仓库根> 指定，或先执行 git init。' +
      (probe.stderr ? '\ngit: ' + probe.stderr.trim() : ''),
    )
  }

  const rootRes = runGit(['rev-parse', '--show-toplevel'], cwd)
  const repoRoot = rootRes.ok && rootRes.stdout.trim() ? rootRes.stdout.trim() : cwd
  const branchRes = runGit(['rev-parse', '--abbrev-ref', 'HEAD'], cwd)
  const branch = branchRes.ok && branchRes.stdout.trim() ? branchRes.stdout.trim() : 'HEAD'
  const headRes = runGit(['rev-parse', 'HEAD'], cwd)
  const headSha = headRes.ok && headRes.stdout.trim() ? headRes.stdout.trim() : null

  const errors = []
  const diffArgSets = buildDiffArgSets(range, headSha !== null)
  const commonArgs = ['--no-color', '--find-renames']
  const gathered = []

  for (const diffArgs of diffArgSets) {
    const nameStatusRes = runGit(['diff', ...commonArgs, '--name-status', '-z', ...diffArgs], cwd)
    const numstatRes = runGit(['diff', ...commonArgs, '--numstat', '-z', ...diffArgs], cwd)
    if (!nameStatusRes.ok) {
      errors.push('git diff --name-status 失败：' + nameStatusRes.stderr.trim())
      continue
    }
    if (!numstatRes.ok) {
      errors.push('git diff --numstat 失败：' + numstatRes.stderr.trim())
      continue
    }
    gathered.push(mergeFileRecords(parseNameStatusZ(nameStatusRes.stdout), parseNumstatZ(numstatRes.stdout)))
  }

  let files = unionRecords(...gathered)

  if (range.mode === 'worktree') {
    const untrackedRes = runGit(['ls-files', '--others', '--exclude-standard', '-z'], cwd)
    if (!untrackedRes.ok) {
      errors.push('git ls-files 失败：' + untrackedRes.stderr.trim())
    } else {
      for (const filePath of untrackedRes.stdout.split('\0')) {
        if (!filePath) continue
        const abs = join(cwd, filePath)
        let additions = null
        let binary = false
        try {
          const buffer = readFileSync(abs)
          binary = isBinaryBuffer(buffer)
          if (!binary) additions = countLines(buffer.toString('utf8'))
        } catch {
          additions = null
        }
        files.push({
          path: filePath,
          oldPath: null,
          status: 'added',
          additions,
          deletions: 0,
          binary,
          untracked: true,
        })
      }
    }
  }

  files = filterFiles(files, opts.paths)
  files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))

  let diffText = ''
  let diffTruncated = false
  if (!opts.noDiff && files.length > 0) {
    const tracked = files.filter((file) => !file.untracked).map((file) => file.path)
    const pieces = []
    if (tracked.length > 0) {
      for (const diffArgs of diffArgSets) {
        const res = runGit(
          ['diff', '--no-color', '-U' + opts.diffContext, ...diffArgs, '--', ...tracked],
          cwd,
        )
        if (res.ok && res.stdout) pieces.push(res.stdout)
      }
    }
    for (const file of files) {
      if (file.untracked) {
        const piece = synthesizeUntrackedDiff(cwd, file.path)
        if (piece) pieces.push(piece)
      }
    }
    const truncated = truncateDiff(pieces.join('\n'), opts.maxDiffBytes)
    diffText = truncated.text
    diffTruncated = truncated.truncated
  }

  const stats = summarizeChanges(files)
  const scriptPath = fileURLToPath(import.meta.url)
  const skillName = resolveOwningSkillName(scriptPath)
  if (!skillName) {
    fail('无法从脚本路径推导技能名，无法确定产物目录：' + scriptPath)
  }
  const slug = skillSlug(skillName)
  const outPath = opts.out ? resolve(cwd, opts.out) : join(cwd, 'ae', slug, 'scope.json')

  const payload = {
    version: 1,
    generatedAt: new Date().toISOString(),
    repository: { root: repoRoot, cwd, branch, head: headSha },
    range: { mode: range.mode, base: range.base, head: range.head, spec: range.spec },
    paths: opts.paths,
    stats,
    files: files.map((file) => ({
      path: file.path,
      oldPath: file.oldPath,
      status: file.status,
      additions: file.additions,
      deletions: file.deletions,
      binary: file.binary,
      untracked: file.untracked,
    })),
    diff: diffText,
    diffTruncated,
    errors,
  }

  mkdirSync(dirname(outPath), { recursive: true })
  writeFileSync(outPath, JSON.stringify(payload, null, 2) + '\n', 'utf8')

  const summary = {
    ok: errors.length === 0,
    out: outPath,
    mode: range.mode,
    range: payload.range,
    stats,
  }
  process.stdout.write(JSON.stringify(opts.json ? payload : summary, null, opts.json ? 2 : 0) + '\n')
}

function safeRealpath(target) {
  try {
    return realpathSync(target)
  } catch {
    return target
  }
}

// 入口判定：仅当本文件被直接执行时运行 CLI，被导入（单测）时不执行。
// 两侧都取 realpath 后再比较，避免经符号链接 / 联接（junction）调用时判定恒假、脚本静默失效。
const [, invokedArg] = process.argv
const invokedPath = invokedArg ? safeRealpath(invokedArg) : ''
const selfPath = safeRealpath(fileURLToPath(import.meta.url))
if (invokedPath === selfPath) {
  main()
}
