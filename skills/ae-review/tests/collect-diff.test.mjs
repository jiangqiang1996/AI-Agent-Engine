import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  buildDiffArgSets,
  countLines,
  filterFiles,
  matchGlob,
  mergeFileRecords,
  normalizeRange,
  parseArgs,
  parseNameStatusZ,
  parseNumstatZ,
  resolveOwningSkillName,
  skillSlug,
  summarizeChanges,
  truncateDiff,
} from '../scripts/collect-diff.mjs'

const SKILL_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SCRIPT = join(SKILL_DIR, 'scripts', 'collect-diff.mjs')

function run(args, cwd) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { cwd, encoding: 'utf8' })
}

function gitAvailable() {
  return spawnSync('git', ['--version'], { encoding: 'utf8' }).status === 0
}

function tempDir(prefix) {
  return mkdtempSync(join(tmpdir(), prefix))
}

/* ------------------------------ 参数解析 ------------------------------ */

test('parseArgs 支持空格与等号两种写法', () => {
  const opts = parseArgs(['--mode', 'range', '--base', 'main', '--head=dev', '--cwd', '/tmp/x'])
  assert.equal(opts.mode, 'range')
  assert.equal(opts.base, 'main')
  assert.equal(opts.head, 'dev')
  assert.equal(opts.cwd, '/tmp/x')
})

test('parseArgs 的 --paths 接受多个 glob 与逗号分隔', () => {
  assert.deepEqual(parseArgs(['--paths', 'src/**/*.ts', 'test/*.js']).paths, [
    'src/**/*.ts',
    'test/*.js',
  ])
  assert.deepEqual(parseArgs(['--paths=src/a.ts,test/b.js']).paths, ['src/a.ts', 'test/b.js'])
})

test('parseArgs 解析数值型选项与布尔开关', () => {
  const opts = parseArgs(['--diff-context', '5', '--max-diff-bytes=1024', '--no-diff', '--json'])
  assert.equal(opts.diffContext, 5)
  assert.equal(opts.maxDiffBytes, 1024)
  assert.equal(opts.noDiff, true)
  assert.equal(opts.json, true)
  assert.throws(() => parseArgs(['--diff-context', '-1']), /整数/)
  assert.throws(() => parseArgs(['--max-diff-bytes', '0']), /整数/)
})

test('parseArgs 拒绝未知参数、位置参数与缺值', () => {
  assert.throws(() => parseArgs(['--bogus']), /未知参数/)
  assert.throws(() => parseArgs(['stray']), /未知参数/)
  assert.throws(() => parseArgs(['--mode']), /缺少取值/)
  assert.throws(() => parseArgs(['--mode=']), /缺少取值/)
  assert.throws(() => parseArgs(['--paths']), /缺少取值/)
  assert.throws(() => parseArgs(['--no-diff=1']), /不接受取值/)
})

/* ------------------------------ 范围归一化 ------------------------------ */

test('normalizeRange 默认 worktree，给出 --base 时推断 range', () => {
  assert.equal(normalizeRange({}).mode, 'worktree')
  assert.equal(normalizeRange({ mode: 'staged' }).mode, 'staged')
  const range = normalizeRange({ base: 'main' })
  assert.equal(range.mode, 'range')
  assert.equal(range.spec, 'main...HEAD')
  assert.equal(normalizeRange({ base: 'main', head: 'dev' }).spec, 'main...dev')
})

test('normalizeRange 对非法组合报错', () => {
  assert.throws(() => normalizeRange({ mode: 'range' }), /--base/)
  assert.throws(() => normalizeRange({ mode: 'worktree', base: 'main' }), /range/)
  assert.throws(() => normalizeRange({ mode: 'staged', head: 'dev' }), /range/)
  assert.throws(() => normalizeRange({ mode: 'nope' }), /--mode/)
})

test('buildDiffArgSets 按模式给出 git diff 的修订参数', () => {
  assert.deepEqual(buildDiffArgSets({ mode: 'staged' }), [['--cached']])
  assert.deepEqual(buildDiffArgSets({ mode: 'range', spec: 'a...b' }), [['a...b']])
  assert.deepEqual(buildDiffArgSets({ mode: 'worktree' }, true), [['HEAD']])
  assert.deepEqual(buildDiffArgSets({ mode: 'worktree' }, false), [[], ['--cached']])
})

/* ------------------------------ glob 过滤 ------------------------------ */

test('matchGlob 支持 *、** 与无斜杠的基名匹配', () => {
  assert.equal(matchGlob('*.ts', 'a/b/c.ts'), true)
  assert.equal(matchGlob('src/**/*.ts', 'src/x/y.ts'), true)
  assert.equal(matchGlob('src/**/*.ts', 'src/a.ts'), true)
  assert.equal(matchGlob('src/*.ts', 'src/x/y.ts'), false)
  assert.equal(matchGlob('src/', 'src/a/b.ts'), true)
  assert.equal(matchGlob('*.js', 'a/b.ts'), false)
  assert.equal(matchGlob('**/generated/**', 'a/generated/x.ts'), true)
})

test('filterFiles 同时匹配新路径与旧路径', () => {
  const files = [
    { path: 'src/a.ts', oldPath: null },
    { path: 'lib/new.js', oldPath: 'lib/old.js' },
    { path: 'readme.md', oldPath: null },
  ]
  assert.deepEqual(filterFiles(files, []).map((f) => f.path), [
    'src/a.ts',
    'lib/new.js',
    'readme.md',
  ])
  assert.deepEqual(filterFiles(files, ['**/*.ts', 'lib/old.js']).map((f) => f.path), [
    'src/a.ts',
    'lib/new.js',
  ])
})

/* ------------------------------ 解析与合并 ------------------------------ */

test('parseNameStatusZ 解析修改 / 新增 / 重命名', () => {
  const text = 'M\0a.txt\0A\0sp ace.txt\0R075\0f1.txt\0f2.txt\0'
  assert.deepEqual(parseNameStatusZ(text), [
    { status: 'modified', oldPath: null, path: 'a.txt' },
    { status: 'added', oldPath: null, path: 'sp ace.txt' },
    { status: 'renamed', oldPath: 'f1.txt', path: 'f2.txt' },
  ])
})

test('parseNumstatZ 解析普通 / 二进制 / 重命名', () => {
  const text = ['1\t0\ta.txt', '-\t-\timg.png', '1\t0\t', 'f1.txt', 'f2.txt', ''].join('\u0000')
  const records = parseNumstatZ(text)
  assert.deepEqual(records[0], {
    path: 'a.txt',
    oldPath: null,
    additions: 1,
    deletions: 0,
    binary: false,
  })
  assert.equal(records[1].binary, true)
  assert.equal(records[1].additions, null)
  assert.equal(records[1].path, 'img.png')
  assert.deepEqual(records[2], {
    path: 'f2.txt',
    oldPath: 'f1.txt',
    additions: 1,
    deletions: 0,
    binary: false,
  })
})

test('mergeFileRecords 合并状态与增删统计', () => {
  const nameStatus = parseNameStatusZ('M\0a.txt\0A\0b.txt\0')
  const numstat = parseNumstatZ('3\t1\ta.txt\0')
  const files = mergeFileRecords(nameStatus, numstat)
  assert.deepEqual(files.map((f) => f.path), ['a.txt', 'b.txt'])
  assert.equal(files[0].additions, 3)
  assert.equal(files[0].deletions, 1)
  assert.equal(files[1].additions, null)
})

test('summarizeChanges 汇总文件数与增删、二进制', () => {
  const stats = summarizeChanges([
    { status: 'modified', additions: 3, deletions: 1, binary: false },
    { status: 'added', additions: 2, deletions: 0, binary: false },
    { status: 'deleted', additions: 0, deletions: 5, binary: false },
    { status: 'modified', additions: null, deletions: null, binary: true },
  ])
  assert.equal(stats.files, 4)
  assert.equal(stats.additions, 5)
  assert.equal(stats.deletions, 6)
  assert.equal(stats.binary, 1)
  assert.equal(stats.byStatus.modified, 2)
  assert.equal(stats.byStatus.added, 1)
  assert.equal(stats.byStatus.deleted, 1)
})

test('truncateDiff 未超限原样返回，超限截断并标注', () => {
  assert.deepEqual(truncateDiff('abc', 10), { text: 'abc', truncated: false })
  const result = truncateDiff('abcdefghij', 5)
  assert.equal(result.truncated, true)
  assert.ok(result.text.startsWith('abcde'))
  assert.ok(result.text.includes('截断'))
})

test('countLines 统计行数且忽略末尾空行', () => {
  assert.equal(countLines(''), 0)
  assert.equal(countLines('a'), 1)
  assert.equal(countLines('a\nb\n'), 2)
  assert.equal(countLines('a\nb'), 2)
})

test('resolveOwningSkillName 从脚本路径推导，未知路径返回 null', () => {
  const scriptPath = join('x', 'skills', 'ae-review', 'scripts', 'collect-diff.mjs')
  assert.equal(resolveOwningSkillName(scriptPath), 'ae-review')
  assert.equal(skillSlug('ae-review'), 'review')
  assert.equal(resolveOwningSkillName(join('x', 'somewhere', 'foo.mjs')), null)
})

/* ------------------------------ CLI 集成 ------------------------------ */

test('非 git 目录给出清晰错误并退出非 0', (t) => {
  if (!gitAvailable()) {
    t.skip('环境无 git，跳过 CLI 集成用例')
    return
  }
  const dir = tempDir('review-scope-nonrepo-')
  try {
    const result = run(['--cwd', dir])
    assert.notEqual(result.status, 0)
    assert.ok(result.stderr.includes('git 仓库'), result.stderr)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('worktree 模式收集已修改与未跟踪文件并产出 scope.json', (t) => {
  if (!gitAvailable()) {
    t.skip('环境无 git，跳过 CLI 集成用例')
    return
  }
  const dir = tempDir('review-scope-repo-')
  try {
    const git = (args) => spawnSync('git', args, { cwd: dir, encoding: 'utf8' })
    git(['init', '-q'])
    git(['config', 'user.email', 'test@example.com'])
    git(['config', 'user.name', 'tester'])
    writeFileSync(join(dir, 'a.txt'), 'one\ntwo\n', 'utf8')
    git(['add', '.'])
    git(['commit', '-qm', 'init'])
    writeFileSync(join(dir, 'a.txt'), 'one\ntwo\nthree\n', 'utf8')
    writeFileSync(join(dir, 'b.txt'), 'new\n', 'utf8')

    const result = run(['--cwd', dir])
    assert.equal(result.status, 0, result.stderr)
    const scope = JSON.parse(readFileSync(join(dir, 'ae', 'review', 'scope.json'), 'utf8'))
    assert.deepEqual(scope.files.map((f) => f.path), ['a.txt', 'b.txt'])
    assert.equal(scope.stats.files, 2)
    const modified = scope.files.find((f) => f.path === 'a.txt')
    assert.equal(modified.status, 'modified')
    assert.equal(modified.additions, 1)
    assert.ok(scope.diff.includes('three'), scope.diff)
    assert.ok(scope.diff.includes('b.txt'), scope.diff)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
