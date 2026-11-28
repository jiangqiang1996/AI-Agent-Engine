#!/usr/bin/env node
/**
 * preflight.mjs — 发布前预检（随技能自带）
 *
 * 纯 Node 标准库，零外部依赖，只读为主：校验发布所需的运行时输入是否就绪，
 * 不对目标环境做任何写操作。唯一的写操作是把预检结果落到本技能产物目录。
 *
 * 检查项：
 *   - env        目标环境是否在允许集合（dev / staging / prod）
 *   - version    版本号是否为合法语义化版本（缺省从 <root>/package.json 读取）
 *   - artifact   构建产物是否存在（指定 --artifact 时为硬性项，未指定则仅提示）
 *   - env-var:*  每个 --require-env 指定的环境变量是否已就绪（非空）
 *   - health     指定 --health-url 时，目标健康检查是否可达（只读 GET）
 *
 * 用法：
 *   node preflight.mjs [--env <dev|staging|prod>] [--version <semver>]
 *     [--artifact <路径>] [--require-env <KEY>] [--health-url <URL>]
 *     [--root <目录>] [--out <文件>]
 *   --require-env 可多次指定；选项支持 --name value 与 --name=value 两种写法；
 *   未知参数一律报错退出（exit 2）。
 *
 * 输出：
 *   - stdout 单行 JSON：{ env, version, artifact, ok, checks, generatedAt }
 *   - 结果同时写入 ae/<slug>/preflight.json（--out 可覆盖路径）
 *   退出码：0 = 可以发布；1 = 存在未就绪项；2 = 用法错误。
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// 从脚本自身路径推导所属技能名，避免写死技能名。
const SCRIPT_PATH = fileURLToPath(import.meta.url)

const ALLOWED_ENVS = ['dev', 'staging', 'prod']
const SEMVER_PATTERN = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/
const OPTION_NAMES = ['--env', '--version', '--artifact', '--require-env', '--health-url', '--root', '--out']
const USAGE = '用法 node preflight.mjs [--env <dev|staging|prod>] [--version <semver>] [--artifact <路径>] [--require-env <KEY>] [--health-url <URL>] [--root <目录>] [--out <文件>]'

function fail(message) {
  process.stderr.write(message + '\n')
  process.exit(2)
}

/**
 * 从脚本自身路径推导所属技能名，避免写死技能名。
 * 从脚本所在目录逐级向上找第一个形如 ae-xxx 的目录名；找不到返回 null。
 */
function resolveOwningSkillName(scriptPath) {
  if (!scriptPath) {
    return null
  }
  let dir = dirname(scriptPath)
  for (let depth = 0; depth < 5; depth += 1) {
    const name = basename(dir)
    if (/^ae-[a-z0-9-]+$/.test(name)) {
      return name
    }
    const parent = dirname(dir)
    if (parent === dir) {
      break
    }
    dir = parent
  }
  return null
}

function skillSlug(skillName) {
  return skillName.startsWith('ae-') ? skillName.slice(3) : skillName
}

function parseArgs(argv) {
  const values = new Map()
  const requireEnv = []
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    const eq = arg.indexOf('=')
    const name = eq === -1 ? arg : arg.slice(0, eq)
    if (!name.startsWith('--') || !OPTION_NAMES.includes(name)) {
      fail('未知参数 ' + arg + '：' + USAGE)
    }
    let value
    if (eq !== -1) {
      value = arg.slice(eq + 1)
      if (!value) {
        fail('参数 ' + name + ' 缺少取值：' + USAGE)
      }
    } else {
      value = argv[i + 1]
      if (value === undefined || value.startsWith('--')) {
        fail('参数 ' + name + ' 缺少取值：' + USAGE)
      }
      i += 1
    }
    if (name === '--require-env') {
      requireEnv.push(value)
    } else {
      values.set(name, value)
    }
  }
  return { values, requireEnv }
}

function readPackageVersion(root) {
  const pkgPath = join(root, 'package.json')
  if (!existsSync(pkgPath)) {
    return null
  }
  try {
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
    return typeof pkg.version === 'string' && pkg.version ? pkg.version : null
  } catch {
    return null
  }
}

async function checkHealth(url, timeoutMs) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, { method: 'GET', redirect: 'manual', signal: controller.signal })
    const ok = res.status >= 200 && res.status < 400
    return { ok, detail: ok ? '健康检查可达（HTTP ' + res.status + '）' : '健康检查返回异常状态 HTTP ' + res.status }
  } catch (error) {
    return { ok: false, detail: '健康检查不可达：' + (error && error.message ? error.message : String(error)) }
  } finally {
    clearTimeout(timer)
  }
}

async function main() {
  const { values, requireEnv } = parseArgs(process.argv.slice(2))
  const root = resolve(values.get('--root') ?? '.')
  const env = values.get('--env') ?? 'dev'
  const version = values.get('--version') ?? readPackageVersion(root)
  const artifact = values.get('--artifact') ? resolve(root, values.get('--artifact')) : null
  const healthUrl = values.get('--health-url') ?? null

  const owningSkill = resolveOwningSkillName(SCRIPT_PATH)
  if (!owningSkill) {
    fail('无法从脚本路径推导所属技能名，请在 ae-<name>/scripts/ 目录下运行本脚本')
  }
  const outPath = values.get('--out')
    ? resolve(root, values.get('--out'))
    : join(root, 'ae', skillSlug(owningSkill), 'preflight.json')

  const checks = []
  const addCheck = (name, ok, detail, informational) => {
    const item = { name, ok, detail }
    if (informational) {
      item.informational = true
    }
    checks.push(item)
  }

  addCheck('env', ALLOWED_ENVS.includes(env), '目标环境 ' + env + '（允许：' + ALLOWED_ENVS.join(' / ') + '）')

  if (version === null) {
    addCheck('version', false, '未提供版本号，且 ' + join(root, 'package.json') + ' 无 version 字段')
  } else {
    addCheck('version', SEMVER_PATTERN.test(version), '版本号 ' + version + '（要求语义化版本 MAJOR.MINOR.PATCH）')
  }

  if (artifact === null) {
    addCheck('artifact', true, '未指定 --artifact，跳过构建产物存在性检查', true)
  } else {
    const exists = existsSync(artifact)
    addCheck('artifact', exists, exists ? '构建产物存在：' + artifact : '构建产物不存在：' + artifact)
  }

  for (const key of requireEnv) {
    const value = process.env[key]
    const present = typeof value === 'string' && value.length > 0
    addCheck('env-var:' + key, present, present ? '环境变量 ' + key + ' 已就绪' : '环境变量 ' + key + ' 未设置或为空')
  }

  if (healthUrl !== null) {
    const result = await checkHealth(healthUrl, 5000)
    addCheck('health', result.ok, result.detail)
  }

  const ok = checks.filter((item) => !item.informational).every((item) => item.ok)
  const payload = {
    env,
    version,
    artifact,
    ok,
    checks,
    generatedAt: new Date().toISOString(),
  }

  mkdirSync(dirname(outPath), { recursive: true })
  writeFileSync(outPath, JSON.stringify(payload, null, 2) + '\n', 'utf8')
  process.stdout.write(JSON.stringify(payload) + '\n')
  process.exitCode = ok ? 0 : 1
}

// 本脚本是发布前预检的命令行入口，直接执行主流程。
main().catch((error) => {
  process.stderr.write('预检执行失败：' + (error && error.message ? error.message : String(error)) + '\n')
  process.exit(2)
})
