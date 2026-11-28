#!/usr/bin/env node
/**
 * 测试失败自动分诊器（零依赖，随技能分发）
 *
 * 只做确定性判定与上下文收集：命中规则立即给出可执行的分派目标，
 * 未命中则把语义判断所需的上下文交给调用方。任何分支都不要求人工确认。
 *
 * 规则顺序（短路，前一条命中即返回）：
 *   1 环境信号        → rootCause=env    dispatchTarget=env-fix    auto=true
 *   2 测试自身错误    → rootCause=test   dispatchTarget=self-fix   auto=true
 *   3 全量失败        → rootCause=env    dispatchTarget=env-fix    auto=true
 *   4 语义对齐        → needsAgentDiagnosis=true                  auto=true
 *                       有需求规格 / 用例规格 → baseline=spec
 *                       两者都没有            → baseline=implementation（以现有实现契约为准）
 *
 * 语义对齐后仍无法判定、且改动产品代码存在不可逆风险时，调用方才输出
 * dispatchTarget=escalate 的阻塞报告；escalate 不是本脚本的输出。
 *
 * 用法：
 *   node scripts/triage.mjs --input failures.json
 *   cat failures.json | node scripts/triage.mjs
 *   node scripts/triage.mjs --json '[{...}]' --total 42
 *
 * 输入（JSON 数组或对象；--input / --json / stdin 均可）：
 * {
 *   "failures": [
 *     { "testLayer": "unit|integration|e2e",          // 必填
 *       "failureType": "assertion|timeout|selector|http|env|runtime",  // 必填
 *       "testName": "...",                            // 必填
 *       "stackTrace": "...",                          // 可选，缺省 ""
 *       "expected": "...", "actual": "...",           // 可选，缺省 ""
 *       "domSnapshot": "可选", "screenshot": "可选",
 *       "relatedCase": "可选" }
 *   ],
 *   "requirementPath": "可选，需求规格文档路径",
 *   "caseSpecPath": "可选，测试用例规格路径",
 *   "gitDiff": "可选，最近变更 diff",
 *   "totalTestCount": "可选，总测试数"
 * }
 *
 * 输出：JSON 到 stdout。
 *   确定性规则：{ auto, rule, rootCause, dispatchTarget, confidence, summary, evidence, matchedSignals, nextAction, envHints? }
 *   语义规则：  { auto, rule: 4, needsAgentDiagnosis, baseline, baselinePaths, failures, gitDiff, fallbackDomain, instructions }
 */

import { readFileSync } from 'node:fs'

const VALID_LAYERS = new Set(['unit', 'integration', 'e2e'])
const VALID_FAILURE_TYPES = new Set(['assertion', 'timeout', 'selector', 'http', 'env', 'runtime'])

/** 必填字段：缺失或类型不符即拒绝输入 */
const REQUIRED_FIELDS = ['testLayer', 'failureType', 'testName']
/** 可选字段：缺省补空串（写入报告时统一有值） */
const OPTIONAL_FIELDS = ['stackTrace', 'expected', 'actual']

/**
 * 环境侧信号：命中即修环境，不判产品代码也不改测试断言。
 * 每项给出可直接执行的修复线索，调用方按 envHints 逐条排查即可。
 */
const ENV_SIGNALS = [
  {
    id: 'service-unreachable',
    pattern: /ECONNREFUSED|ECONNRESET|EAI_AGAIN|ENOTFOUND|getaddrinfo|net::ERR_CONNECTION|fetch failed/i,
    hint: '被测服务不可达：确认服务已启动、地址与端口正确、网络与代理可达',
  },
  {
    id: 'port-in-use',
    pattern: /EADDRINUSE|address already in use/i,
    hint: '端口被占用：结束占用进程，或改用动态端口',
  },
  {
    id: 'browser-missing',
    pattern: /Executable doesn'?t exist|browserType\.launch|Playwright was just installed or updated/i,
    hint: '浏览器内核缺失：执行 npx playwright install chromium（容器内加 --with-deps）',
  },
  {
    id: 'dependency-missing',
    pattern: /Cannot find (?:package|module) '(?!\.{1,2}\/|\/)/i,
    hint: '依赖未安装：按项目包管理器安装依赖后重跑',
  },
  {
    id: 'credential-missing',
    pattern: /Missing required environment variable|Environment variable [A-Z0-9_]+ is not set|env\.[A-Z0-9_]+ (?:is )?undefined|invalid_grant|invalid_client|invalid_token/i,
    hint: '凭据缺失或失效：核对测试账号、token 有效期与环境变量名',
  },
  {
    id: 'run-aborted',
    pattern: /Exceeded global timeout|worker process exited unexpectedly|globalSetup failed|Error: Process from config\.webServer/i,
    hint: '整轮运行未成功：核对服务就绪、webServer 配置、globalSetup 与 worker 崩溃日志',
  },
]

/**
 * 测试侧信号：测试文件自身的定位器、等待、导入、mock 或语法问题。
 * 这些信号出现时先修测试代码，不动产品代码。
 */
const TEST_SIGNALS = [
  {
    id: 'syntax',
    pattern: /\b(SyntaxError|ReferenceError)\b/,
    hint: '测试代码语法/引用错误：先修好测试文件本身',
  },
  {
    id: 'type',
    pattern: /TypeError: .*is not a function|Cannot read propert(?:y|ies) of (?:undefined|null)/,
    hint: '测试代码访问了不存在的返回值或方法：核对被测 API 契约与 mock 形状',
  },
  {
    id: 'selector',
    pattern: /strict mode violation|InvalidSelector|waiting for locator|no element found|element is not attached/i,
    hint: '定位器失效或命中多个元素：改用语义定位并收敛选择器',
  },
  {
    id: 'wait',
    pattern: /Timeout \d+ms exceeded while waiting|waiting for expect|waiting for function/i,
    hint: '等待策略问题：改用可自动重试的断言，去掉硬等待',
  },
  {
    id: 'relative-import',
    pattern: /Cannot find module '\.{1,2}\//,
    hint: '测试文件相对导入路径写错：核对路径与扩展名',
  },
  {
    id: 'mock',
    pattern: /mock.*(?:config|not configured|missing)/i,
    hint: 'mock 配置错误：核对 mock 目标、导出形状与恢复时机',
  },
]

function validateFailures(failures) {
  const problems = []
  failures.forEach((failure, index) => {
    if (!failure || typeof failure !== 'object') {
      problems.push(`failures[${index}] 不是对象`)
      return
    }
    if (!VALID_LAYERS.has(failure.testLayer)) {
      problems.push(`failures[${index}].testLayer 非法: ${failure.testLayer}`)
    }
    if (!VALID_FAILURE_TYPES.has(failure.failureType)) {
      problems.push(`failures[${index}].failureType 非法: ${failure.failureType}`)
    }
    for (const field of REQUIRED_FIELDS) {
      if (typeof failure[field] !== 'string' || failure[field] === '') {
        problems.push(`failures[${index}].${field} 必须是非空字符串`)
      }
    }
    for (const field of OPTIONAL_FIELDS) {
      if (failure[field] !== undefined && typeof failure[field] !== 'string') {
        problems.push(`failures[${index}].${field} 必须是字符串`)
      }
    }
  })
  return problems
}

/** 归一化：补齐可选字段，保证下游读到的字段类型稳定 */
function normalizeFailure(failure) {
  const normalized = { ...failure }
  for (const field of OPTIONAL_FIELDS) {
    if (typeof normalized[field] !== 'string') {
      normalized[field] = ''
    }
  }
  return normalized
}

function classifyDomain(failure) {
  if (failure.testLayer === 'e2e' || failure.failureType === 'selector') {
    return 'frontend'
  }
  if (failure.failureType === 'http' || failure.testLayer === 'integration') {
    return 'backend'
  }
  if (failure.domSnapshot !== undefined || failure.screenshot !== undefined) {
    return 'frontend'
  }
  return 'backend'
}

/** 在给定信号表里做全量匹配，返回命中的信号（不做短路，便于一次看全） */
function collectSignals(text, table) {
  return table.filter((signal) => signal.pattern.test(text))
}

function describeSignals(signals) {
  return signals.map((signal) => signal.id).join(', ')
}

export function triage(input) {
  const failures = Array.isArray(input) ? input : input?.failures
  if (!Array.isArray(failures) || failures.length === 0) {
    throw new Error('failures 必须是非空数组')
  }

  const problems = validateFailures(failures)
  if (problems.length > 0) {
    throw new Error(`输入校验失败:\n  ${problems.join('\n  ')}`)
  }

  const normalizedFailures = failures.map(normalizeFailure)
  const allStackTraces = normalizedFailures.map((f) => f.stackTrace).join('\n---\n')
  const allActual = normalizedFailures.map((f) => f.actual).join('\n---\n')

  /* 规则 1：环境信号 */
  const envSignals = collectSignals(`${allStackTraces}\n${allActual}`, ENV_SIGNALS)
  if (envSignals.length > 0) {
    return {
      auto: true,
      rule: 1,
      rootCause: 'env',
      dispatchTarget: 'env-fix',
      confidence: 'high',
      summary: `环境问题（${describeSignals(envSignals)}）：修复运行环境后重跑，不改测试断言也不改产品逻辑`,
      evidence: envSignals.map((signal) => signal.hint).join('\n'),
      matchedSignals: envSignals.map((signal) => signal.id),
      envHints: envSignals.map((signal) => signal.hint),
      nextAction: [
        '按 envHints 逐条修复环境（启动服务 / 安装依赖 / 释放端口 / 补齐凭据）',
        '重跑同层全部测试；若仍失败且出现新的报错特征，重新分诊',
        '环境修复最多 1 轮；仍不可恢复时输出阻塞报告并保留命令输出',
      ],
    }
  }

  /* 规则 2：测试自身错误信号 */
  const testSignals = collectSignals(allStackTraces, TEST_SIGNALS)
  if (testSignals.length > 0) {
    return {
      auto: true,
      rule: 2,
      rootCause: 'test',
      dispatchTarget: 'self-fix',
      confidence: testSignals.some((signal) => ['wait', 'type'].includes(signal.id)) ? 'medium' : 'high',
      summary: `测试代码自身问题（${describeSignals(testSignals)}）：只修测试代码，不改产品逻辑`,
      evidence: testSignals.map((signal) => signal.hint).join('\n'),
      matchedSignals: testSignals.map((signal) => signal.id),
      nextAction: [
        '只改测试代码的定位器 / 等待 / 断言 / mock / 导入路径，不改产品代码',
        '重跑同层全部测试，确认目标失败消失且未引入新失败',
        '连续 3 轮未收敛则停止，输出已试变更与剩余假设，交阻塞报告',
      ],
    }
  }

  /* 规则 3：全量失败 → 环境 */
  const totalTestCount = input.totalTestCount
  if (typeof totalTestCount === 'number' && totalTestCount > 1 && failures.length >= totalTestCount) {
    return {
      auto: true,
      rule: 3,
      rootCause: 'env',
      dispatchTarget: 'env-fix',
      confidence: 'medium',
      summary: '全部测试失败且无明确的单点信号，优先按环境问题处理',
      evidence: `${failures.length}/${totalTestCount} 个测试全部失败，通常指向服务未就绪、依赖缺失、运行器配置或凭据问题`,
      matchedSignals: ['all-failed'],
      envHints: [
        '核对被测服务是否就绪（健康检查 / 端口 / 启动日志）',
        '核对依赖安装与测试运行器配置（配置文件、路径别名、环境变量）',
        '核对凭据、租户、基础数据等前置条件',
      ],
      nextAction: [
        '按 envHints 逐条排查并修复环境',
        '重跑同层全部测试；仍全量失败则输出阻塞报告，附命令输出与启动日志',
      ],
    }
  }

  /* 规则 4：需要语义对齐（有规格用规格，无规格用实现契约） */
  const hasRequirement = Boolean(input.requirementPath && String(input.requirementPath).length > 0)
  const hasCaseSpec = Boolean(input.caseSpecPath && String(input.caseSpecPath).length > 0)
  const isFrontend = classifyDomain(normalizedFailures[0]) === 'frontend'

  return {
    auto: true,
    rule: 4,
    needsAgentDiagnosis: true,
    baseline: hasRequirement || hasCaseSpec ? 'spec' : 'implementation',
    baselinePaths: {
      requirementPath: hasRequirement ? input.requirementPath : null,
      caseSpecPath: hasCaseSpec ? input.caseSpecPath : null,
    },
    reason: hasRequirement || hasCaseSpec
      ? '有需求规格或用例规格可用，需要语义对齐判断'
      : '无需求规格与用例规格，以现有实现契约为基准做语义对齐',
    failures: normalizedFailures.map((f) => ({
      testName: f.testName,
      expected: f.expected,
      actual: f.actual,
      stackTrace: f.stackTrace,
      failureType: f.failureType,
      testLayer: f.testLayer,
      relatedCase: f.relatedCase ?? null,
    })),
    gitDiff: input.gitDiff ?? null,
    fallbackDomain: isFrontend ? 'frontend' : 'backend',
    instructions: [
      '读取基准并逐项对比断言期望值与产品实际行为：',
      '- 基准为 spec：以需求规格 / 用例规格条款为准',
      '- 基准为 implementation：以同层既有测试、接口契约、错误码定义与代码注释为准，禁止只凭当前测试断言反推正确性',
      '- 断言正确、产品行为偏离基准 → rootCause=production，dispatchTarget=production',
      '- 产品行为符合基准、断言写错 → rootCause=test，dispatchTarget=self-fix',
      '- 基准文档与当前需求不符 → rootCause=spec-drift，dispatchTarget=spec-drift',
      '- 证据不足以判定且改动产品代码存在不可逆风险 → dispatchTarget=escalate，附缺失证据清单',
      '禁止为了让测试变绿而放宽断言、跳过用例或把失败标记为已知问题。',
    ].join('\n'),
  }
}

/* ------------------------------------------------------------------ *
 * CLI
 * ------------------------------------------------------------------ */

function readStdin() {
  try {
    return readFileSync(0, 'utf8')
  } catch {
    return ''
  }
}

/** 去掉 UTF-8 BOM：Windows 编辑器写出的 JSON 常带 BOM，JSON.parse 会直接报错。 */
function stripBom(text) {
  return String(text ?? '').charCodeAt(0) === 0xFEFF ? String(text).slice(1) : String(text)
}

/**
 * 解析输入 JSON。
 * 顶层既可以是失败数组，也可以是含 failures 的对象，两种形态都接受。
 */
function parseInput(raw, label) {
  let parsed
  try {
    parsed = JSON.parse(stripBom(raw))
  } catch (error) {
    throw new Error(`${label} 不是合法 JSON: ${error.message}`)
  }
  if (Array.isArray(parsed)) {
    return { failures: parsed }
  }
  if (parsed && typeof parsed === 'object') {
    return parsed
  }
  throw new Error(`${label} 必须是失败数组或包含 failures 的对象`)
}

function main() {
  const argv = process.argv.slice(2)
  const options = {}

  for (let i = 0; i < argv.length; i += 1) {
    const item = argv[i]
    const next = () => {
      const value = argv[i + 1]
      i += 1
      return value
    }
    if (item === '--input') {
      try {
        Object.assign(options, parseInput(readFileSync(next(), 'utf8'), '输入文件'))
      } catch (error) {
        process.stderr.write(`读取输入文件失败: ${error.message}\n`)
        return 1
      }
    } else if (item === '--json') {
      try {
        Object.assign(options, parseInput(next(), '--json'))
      } catch (error) {
        process.stderr.write(`${error.message}\n`)
        return 1
      }
    } else if (item === '--total') {
      options.totalTestCount = Number(next())
    } else if (item === '--requirement') {
      options.requirementPath = next()
    } else if (item === '--case-spec') {
      options.caseSpecPath = next()
    } else if (item === '--help' || item === '-h') {
      process.stdout.write([
        '用法: node triage.mjs --input <json 文件> [--total <总测试数>] [--requirement <需求规格路径>] [--case-spec <用例规格路径>]',
        '或: cat failures.json | node triage.mjs',
        '',
      ].join('\n'))
      return 0
    }
  }

  if (!options.failures) {
    const raw = readStdin()
    if (raw.trim()) {
      try {
        Object.assign(options, parseInput(raw, 'stdin'))
      } catch (error) {
        process.stderr.write(`${error.message}\n`)
        return 1
      }
    }
  }

  try {
    const result = triage(options)
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
    return 0
  } catch (error) {
    process.stderr.write(`分诊失败: ${error?.message ?? error}\n`)
    return 1
  }
}

const invokedDirectly = process.argv[1]
  ? process.argv[1].endsWith('triage.mjs')
  : false

if (invokedDirectly) {
  process.exitCode = main()
}
