#!/usr/bin/env node
/**
 * 技能脚本单元测试运行器（仓库内部工具，不随技能分发）
 *
 * 收集 skills/**\/tests/*.test.mjs 与 tools/tests/*.test.mjs 后交给 node 内置测试运行器执行。
 * 使用说明：node tools/run-tests.mjs [--filter <关键字>]
 */

import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SKILLS_DIR = join(REPO_ROOT, 'skills')
const TOOLS_TESTS_DIR = join(REPO_ROOT, 'tools', 'tests')

function collectTestFiles(dirPath, out = []) {
  if (!existsSync(dirPath)) {
    return out
  }
  for (const entry of readdirSync(dirPath, { withFileTypes: true })) {
    const full = join(dirPath, entry.name)
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules') {
        continue
      }
      collectTestFiles(full, out)
    } else if (entry.isFile() && /\.test\.m?js$/.test(entry.name)) {
      out.push(full)
    }
  }
  return out
}

function main() {
  const filterIndex = process.argv.indexOf('--filter')
  const filter = filterIndex >= 0 ? process.argv[filterIndex + 1] : null

  let files = [
    ...collectTestFiles(SKILLS_DIR),
    ...collectTestFiles(TOOLS_TESTS_DIR),
  ]
  if (filter) {
    files = files.filter((file) => file.includes(filter))
  }

  if (files.length === 0) {
    process.stdout.write(filter ? `未发现匹配 "${filter}" 的测试文件\n` : '未发现测试文件\n')
    // 过滤器写错时必须失败，否则 CI 里的拼写错误会静默变绿
    process.exitCode = 1
    return
  }

  // E2E 会各自拉起 Chromium 与 dev 服务；放在一次并行运行里会互相抢端口/文件锁导致挂死。
  // 因此分两批：E2E 串行（每个文件单独一个进程），其余并行。
  const isE2E = (file) => file.includes(`${sep}tests${sep}e2e${sep}`) || file.includes('/tests/e2e/')
  const e2eFiles = files.filter(isE2E)
  const unitFiles = files.filter((file) => !isE2E(file))

  process.stdout.write(`运行 ${files.length} 个测试文件（单元 ${unitFiles.length} / E2E ${e2eFiles.length}）\n\n`)

  const run = (batch) => {
    if (!batch.length) return 0
    const result = spawnSync(process.execPath, ['--test', ...batch], {
      cwd: REPO_ROOT,
      stdio: 'inherit',
    })
    return result.status ?? 1
  }

  let status = run(unitFiles)
  for (const file of e2eFiles) {
    const code = run([file])
    if (code !== 0 && status === 0) status = code
  }

  process.exitCode = status || 0
}

main()
