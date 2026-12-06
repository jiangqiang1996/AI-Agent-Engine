#!/usr/bin/env node
/**
 * 配图生成（PPT 配图用）
 *
 * 支持模式：text-to-image / image-to-image / image-edit；
 * 另有始终可用的 html-to-image（本脚本在所有方式失败时自动落 HTML/SVG 保底）。
 *
 * 配置来源：ae.jsonc 中本技能自己的 `imageModel` 分片（每个技能只读自己同名顶层 key）。
 * 配置里**只写模型接入信息**（provider / baseUrl / model / apiKeyEnv / script 等），
 * 密钥只从环境变量读取，配置文件里只写环境变量名。
 *
 * 生成参数（尺寸 / 质量 / 风格 / 反向提示词）**由调用方在调用时传入**。
 *
 * 用法：
 *   node scripts/generate-image.mjs --check
 *   node scripts/generate-image.mjs --prompt "一张极简科技风封面图" --aspect 16:9 --out ae/pptx/assets/cover.png
 *   node scripts/generate-image.mjs --prompt "把背景改成深色" --input in.png --out ae/pptx/assets/edited.png
 *   node scripts/generate-image.mjs --prompt "去掉路人" --input in.png --mask mask.png --out ae/pptx/assets/edited.png
 *
 * 退出码：0 成功 / 1 失败（错误信息输出到 stderr）
 */

import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, resolve } from 'node:path'

import {
  ALL_IMAGE_MODES,
  HTML_IMAGE_MODE,
  generateImage,
  parsePromptParams,
  resolveImageCapabilities,
  resolveImageModelConfig,
  resolveImageSize,
  resolveMode,
} from './lib/image-client.mjs'
import { resolveOwningSkillName, skillArtifactDir, timestamp, writeSkillLog } from './lib/ae-paths.mjs'
import { convert } from './html-to-svg.mjs'

const SCRIPT_URL = import.meta.url

/**
 * 参数名归一化：连字符转驼峰（--dry-run → dryRun）。
 * 不做这层转换时，`--dry-run` 会被存成 args['dry-run']，
 * 而代码读的是 args.dryRun，导致「只构造请求」退化成「真的调用模型」。
 */
function normalizeKey(key) {
  return key.replace(/-([a-z0-9])/g, (_, char) => char.toUpperCase())
}

/** 解析命令行参数 */
function parseArgs(argv) {
  const args = {}
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i]
    if (!token.startsWith('--')) {
      continue
    }
    const key = normalizeKey(token.slice(2))
    if (key === 'check' || key === 'json' || key === 'dryRun' || key === 'help' || key === 'noFallback') {
      args[key] = true
      continue
    }
    const value = argv[i + 1]
    if (value === undefined || value.startsWith('--')) {
      args[key] = true
      continue
    }
    if (key === 'input') {
      // --input 可重复，也可逗号分隔
      if (!Array.isArray(args.input)) {
        args.input = []
      }
      args.input.push(...value.split(',').map((item) => item.trim()).filter(Boolean))
    } else {
      args[key] = value
    }
    i += 1
  }
  return args
}

const USAGE = [
  '用法：node scripts/generate-image.mjs --prompt "<提示词>" [选项]',
  '      node scripts/generate-image.mjs --check',
  '',
  '模式（缺省按输入推断）：',
  '  text-to-image   纯提示词生成（默认）',
  '  image-to-image  给参考图整体重绘（传 --input）',
  '  image-edit      原图 + mask 局部编辑（传 --input 与 --mask）',
  '',
  '选项：',
  '  --prompt <text>    提示词（必填，除非 --check / --dry-run）',
  '  --mode <mode>      显式指定模式：text-to-image | image-to-image | image-edit',
  '  --input <path>     参考图 / 原图（可重复，也可逗号分隔）',
  '  --mask <path>      局部编辑区域（png，带 alpha 通道）；传入即按 image-edit 处理',
  '  --out <path>       输出图片路径（缺省写到 <cwd>/ae/pptx/assets/）',
  '  --name <name>      输出文件名主干（与 --out 二选一）',
  '  --cwd <path>       工作根目录（相对路径与配置查找的基准），缺省为当前目录',
  '  --size <WxH>       图片尺寸，如 1536x1024（覆盖提示词里的默认值）',
  '  --aspect <ratio>   宽高比，如 16:9（覆盖提示词里的默认值）',
  '  --quality <q>      质量档位，如 low / medium / high / auto',
  '  --style <text>     风格描述（追加到提示词末尾）',
  '  --negative <text>  反向提示词（追加到提示词）',
  '  --timeout <sec>    超时秒数（覆盖配置里的 timeoutSec）',
  '  --check            探测图片模型是否可用、支持哪些模式（不调用模型）',
  '  --dry-run          构造并打印将要发送的请求（不调用模型）',
  '  --no-fallback      所有生图方式失败时不落 HTML/SVG 保底',
  '  --json             以 JSON 输出结果',
  '  --help             显示本帮助',
  '',
  '自动降级顺序：自定义脚本 → HTTP 图片模型；模式按 image-edit → image-to-image → text-to-image；',
  '全部失败后落 html-to-image（HTML/SVG）保底。',
  '',
  '说明：生成参数（--size / --aspect / --quality / --style / --negative）不在配置里，',
  '      可直接写在提示词里当默认值：',
  '        "一张极简科技风封面插画，无文字 @aspect=16:9 @quality=high"',
  '        "[params] aspect=16:9 quality=high"',
  '      指令会从提示词里剥离后再发给模型；命令行参数优先级高于提示词里的默认值。',
].join('\n')

/** 生成安全文件名 */
function safeFileName(value) {
  return String(value ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
}

/** 默认输出目录 */
function defaultOutputDir(cwd) {
  const skillName = resolveOwningSkillName(SCRIPT_URL)
  const dir = skillName ? join(skillArtifactDir(skillName, cwd), 'assets') : join(cwd, 'ae', 'pptx', 'assets')
  return dir
}

/** 模式的人读说明 */
function describeMode(mode) {
  return mode === HTML_IMAGE_MODE ? HTML_IMAGE_MODE + '（始终可用）' : mode
}

/** 打印模式清单 */
function printModes(modes) {
  process.stdout.write('可用配图模式：\n')
  for (const mode of ALL_IMAGE_MODES) {
    if (modes[mode]) {
      process.stdout.write('  - ' + describeMode(mode) + '\n')
    }
  }
}

/** 只检查配置与能力 */
async function reportConfig(config, json, cwd) {
  const capabilities = await resolveImageCapabilities(config, { cwd })
  const warnings = [...(config.warnings ?? []), ...capabilities.warnings]
  const fromEnv = config.apiKeySource === 'env'
  const report = {
    configured: config.configured,
    provider: config.provider || null,
    model: config.model || null,
    baseUrl: config.baseUrl || null,
    editPath: config.editPath || null,
    script: config.script || null,
    // 密钥本身绝不输出：只报告来源
    apiKeySource: config.apiKeySource || null,
    apiKeyEnv: fromEnv ? config.apiKeyEnv : null,
    apiKeyPresent: Boolean(config.apiKey),
    diffusion: capabilities.diffusion,
    modes: capabilities.modes,
    allModes: capabilities.allModes,
    configPath: config.configPath,
    configSource: config.configSource,
    problems: config.problems,
    warnings,
  }
  if (json) {
    process.stdout.write(JSON.stringify(report, null, 2) + '\n')
    return report
  }
  if (capabilities.diffusion.available) {
    const keyHint = fromEnv ? ('密钥环境变量 ' + report.apiKeyEnv) : (config.apiKey ? '密钥已直接配置' : '使用自定义脚本')
    process.stdout.write('图片模型已配置：' + report.provider + ' / ' + report.model + '（' + keyHint + '）\n')
    process.stdout.write('图片尺寸由调用方按版面需求传入（--size / --aspect），配置中不写尺寸。\n')
  } else {
    process.stdout.write('图片模型未配置或不可用：\n')
    for (const problem of report.problems) {
      process.stdout.write('  - ' + problem + '\n')
    }
  }
  printModes(capabilities.modes)
  for (const warning of warnings) {
    process.stdout.write('  ! ' + warning + '\n')
  }
  return report
}

/** 字符串 → 稳定的 32 位种子 */
function hashString(text) {
  let hash = 2166136261
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

/** 保底图尺寸 */
function fallbackSize({ size, aspect }) {
  const match = String(size ?? '').match(/^(\d{2,5})\s*[x*]\s*(\d{2,5})$/)
  if (match) {
    return { width: Number(match[1]), height: Number(match[2]) }
  }
  const table = {
    '1:1': [720, 720],
    '3:2': [960, 640],
    '2:3': [640, 960],
    '16:9': [960, 540],
    '9:16': [540, 960],
    '4:3': [960, 720],
  }
  const [width, height] = table[String(aspect ?? '')] ?? [960, 540]
  return { width, height }
}

/** 由提示词生成确定性的抽象 SVG（无文字） */
function buildFallbackSvg({ prompt, width, height }) {
  const seed = hashString(String(prompt ?? 'ae-image'))
  let state = seed || 1
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 0xffffffff
  }
  const backgrounds = ['#16213E', '#1A1A2E', '#0F3460', '#22223B']
  const accents = ['#E94560', '#4EA8DE', '#9A8C98', '#F2A65A', '#6A994E']
  const background = backgrounds[seed % backgrounds.length]
  const accent = accents[(seed >>> 3) % accents.length]
  const accent2 = accents[(seed >>> 7) % accents.length]
  const shapes = []
  const count = 6 + Math.floor(random() * 6)
  for (let index = 0; index < count; index += 1) {
    const cx = Math.round(random() * width)
    const cy = Math.round(random() * height)
    const radius = Math.round((0.05 + random() * 0.22) * Math.min(width, height))
    const fill = index % 3 === 0 ? accent2 : accent
    const opacity = (0.12 + random() * 0.35).toFixed(2)
    if (random() > 0.45) {
      shapes.push(`<circle cx="${cx}" cy="${cy}" r="${radius}" fill="${fill}" opacity="${opacity}"/>`)
    } else {
      const w = Math.round(radius * (1.2 + random()))
      const h = Math.round(radius * (0.8 + random()))
      const rotate = Math.round(random() * 90 - 45)
      shapes.push(
        `<rect x="${cx - Math.round(w / 2)}" y="${cy - Math.round(h / 2)}" width="${w}" height="${h}"`
        + ` rx="${Math.round(Math.min(w, h) * 0.18)}" fill="${fill}" opacity="${opacity}"`
        + ` transform="rotate(${rotate} ${cx} ${cy})"/>`,
      )
    }
  }
  const strokeWidth = Math.max(2, Math.round(Math.min(width, height) * 0.006))
  const line = `<path d="M ${Math.round(width * 0.08)} ${Math.round(height * 0.82)} C ${Math.round(width * 0.35)} ${Math.round(height * 0.6)}, ${Math.round(width * 0.65)} ${Math.round(height * 0.95)}, ${Math.round(width * 0.92)} ${Math.round(height * 0.7)}" fill="none" stroke="${accent}" stroke-width="${strokeWidth}" opacity="0.45"/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="abstract fallback illustration">
  <rect width="${width}" height="${height}" fill="${background}"/>
  ${shapes.join('\n  ')}
  ${line}
</svg>`
}

/**
 * 所有生图方式失败后的 HTML/SVG 保底。
 *
 * 先把抽象 SVG 写进 HTML，再走 html-to-svg.mjs 的 inline 模式转成 SVG，
 * 确保保底产物与正常配图同属 html-to-image 产线。
 */
function writeHtmlFallback({ prompt, size, aspect, outPath, cwd }) {
  const { width, height } = fallbackSize({ size, aspect })
  const svg = buildFallbackSvg({ prompt, width, height })
  const html = '<!doctype html>\n<html><head><meta charset="utf-8"><title>image fallback</title></head>\n<body>\n'
    + svg + '\n</body></html>\n'
  const tmpDir = join(defaultOutputDir(cwd), '..', 'tmp')
  mkdirSync(tmpDir, { recursive: true })
  const htmlPath = join(tmpDir, 'fallback-' + timestamp() + '.html')
  writeFileSync(htmlPath, html, 'utf8')
  const converted = convert({ html: htmlPath, mode: 'inline' }, cwd)
  const svgPath = outPath.replace(/\.[^./\\]+$/, '') + '.svg'
  mkdirSync(dirname(svgPath), { recursive: true })
  writeFileSync(svgPath, converted.svg, 'utf8')
  return { out: svgPath, width, height, bytes: Buffer.byteLength(converted.svg, 'utf8') }
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.help) {
    process.stdout.write(USAGE + '\n')
    return
  }

  const cwd = typeof args.cwd === 'string' ? resolve(args.cwd) : process.cwd()
  const config = resolveImageModelConfig({ cwd })

  for (const warning of config.warnings ?? []) {
    process.stderr.write('提示：' + warning + '\n')
  }

  if (args.check) {
    const report = await reportConfig(config, Boolean(args.json), cwd)
    process.exitCode = report.configured && report.diffusion.available ? 0 : 1
    return
  }

  if (!config.configured) {
    process.stderr.write('图片模型不可用：' + config.problems.join('；') + '\n')
    process.stderr.write('PPT 配图将只走 HTML → SVG 图表路径。\n')
    process.exitCode = 1
    return
  }

  const rawPrompt = typeof args.prompt === 'string' ? args.prompt.trim() : ''
  if (!rawPrompt) {
    process.stderr.write('缺少 --prompt 参数\n\n' + USAGE + '\n')
    process.exitCode = 1
    return
  }

  // 提示词内嵌参数（@aspect=16:9 / [params] aspect=16:9）作为生成参数的默认值
  const parsed = parsePromptParams(rawPrompt)
  const prompt = parsed.prompt
  if (!prompt) {
    process.stderr.write('提示词为空（只剩下参数指令），请补充画面描述\n')
    process.exitCode = 1
    return
  }
  const promptParams = parsed.params

  // 命令行参数优先于提示词里的默认值
  const pick = (cliValue, promptValue) => {
    if (typeof cliValue === 'string' && cliValue.trim() !== '') {
      return { value: cliValue.trim(), from: 'cli' }
    }
    if (typeof promptValue === 'string' && promptValue.trim() !== '') {
      return { value: promptValue.trim(), from: 'prompt' }
    }
    return { value: '', from: 'default' }
  }

  const sizeChoice = pick(args.size, promptParams.size)
  const aspectChoice = pick(args.aspect, promptParams.aspect)
  const qualityChoice = pick(args.quality, promptParams.quality)
  const styleChoice = pick(args.style, promptParams.style)
  const negativeChoice = pick(args.negative, promptParams.negativePrompt)

  // 参考图 / mask
  const resolveInputPath = (value) => (isAbsolute(value) ? value : resolve(cwd, value))
  const rawInputs = Array.isArray(args.input) ? args.input : (typeof args.input === 'string' ? [args.input] : [])
  const inputs = rawInputs.map(resolveInputPath)
  for (const input of inputs) {
    if (!existsSync(input)) {
      process.stderr.write('参考图不存在：' + input + '\n')
      process.exitCode = 1
      return
    }
  }
  const mask = typeof args.mask === 'string' ? resolveInputPath(args.mask) : ''
  if (mask && !existsSync(mask)) {
    process.stderr.write('mask 不存在：' + mask + '\n')
    process.exitCode = 1
    return
  }

  // 模式：显式 --mode > mask > input > 文生图
  let mode
  try {
    mode = resolveMode({ mode: args.mode, inputs, mask })
  } catch (error) {
    process.stderr.write(error.message + '\n')
    process.exitCode = 1
    return
  }

  // 能力探测：脚本不可用时自动降级到 HTTP，全部不可用时只剩 HTML
  const capabilities = await resolveImageCapabilities(config, { cwd })
  for (const warning of capabilities.warnings) {
    process.stderr.write('提示：' + warning + '\n')
  }
  const scriptProducer = capabilities.diffusion.producers.find((producer) => producer.type === 'script')
  const scriptModes = scriptProducer ? scriptProducer.modes : []

  // 生成参数全部来自调用：命令行 > 提示词内嵌 > provider 默认
  let sizePlan
  try {
    sizePlan = resolveImageSize(config, {
      size: sizeChoice.value,
      aspect: aspectChoice.value,
      source: sizeChoice.from === 'prompt' || aspectChoice.from === 'prompt' ? 'prompt' : 'cli',
    })
  } catch (error) {
    process.stderr.write(error.message + '\n')
    process.exitCode = 1
    return
  }
  for (const warning of sizePlan.warnings ?? []) {
    process.stderr.write('提示：' + warning + '\n')
  }

  // 输出路径：脚本产线需要在调用前就确定，HTTP 产线拿到 buffer 后再写
  let outPath
  if (typeof args.out === 'string') {
    outPath = isAbsolute(args.out) ? args.out : resolve(cwd, args.out)
  } else {
    const name = safeFileName(args.name) || ('image-' + timestamp())
    outPath = join(defaultOutputDir(cwd), name + '.png')
  }

  const requestOptions = {
    prompt,
    size: sizePlan.size || undefined,
    aspect: sizePlan.aspect || undefined,
    quality: qualityChoice.value || undefined,
    style: styleChoice.value || undefined,
    negativePrompt: negativeChoice.value || undefined,
    timeoutSec: Number(args.timeout) > 0 ? Number(args.timeout) : undefined,
    dryRun: Boolean(args.dryRun),
    mode,
    modes: scriptModes,
    inputs,
    mask,
    outPath,
    cwd,
  }

  let result
  try {
    result = await generateImage({ ...requestOptions, config })
  } catch (error) {
    for (const attempt of error.attempts ?? []) {
      process.stderr.write('  - ' + attempt.producer + '/' + attempt.mode + '：' + attempt.error + '\n')
    }
    if (!args.noFallback && !args.dryRun && error.fallbackHtml) {
      try {
        const fallback = writeHtmlFallback({ prompt, size: sizePlan.size, aspect: sizePlan.aspect, outPath, cwd })
        process.stderr.write('所有生图方式均失败，已自动降级为 html-to-image 保底：' + fallback.out + '\n')
        if (args.json) {
          process.stdout.write(JSON.stringify({
            ok: true,
            fallback: HTML_IMAGE_MODE,
            out: fallback.out,
            width: fallback.width,
            height: fallback.height,
            bytes: fallback.bytes,
            prompt,
            requestedMode: mode,
            attempts: error.attempts ?? [],
          }, null, 2) + '\n')
        } else {
          process.stdout.write('已生成保底 SVG：' + fallback.out + '（' + fallback.width + 'x' + fallback.height + '）\n')
        }
        return
      } catch (fallbackError) {
        process.stderr.write('HTML 保底也失败：' + fallbackError.message + '\n')
      }
    }
    process.stderr.write('生成失败：' + error.message + '\n')
    process.exitCode = 1
    return
  }

  if (result.dryRun) {
    if (args.json) {
      process.stdout.write(JSON.stringify({
        ...result,
        requestedSize: sizeChoice.value || null,
        requestedAspect: aspectChoice.value || null,
        sentSize: sizePlan.size || null,
        sizeSource: sizePlan.source,
        sizeVia: sizePlan.via,
      }, null, 2) + '\n')
    } else {
      process.stdout.write('将要调用：' + result.method + ' ' + result.url + '\n')
      process.stdout.write('请求体：' + JSON.stringify(result.body, null, 2) + '\n')
    }
    return
  }

  if (result.writtenByScript) {
    outPath = result.outPath || outPath
  } else {
    mkdirSync(dirname(outPath), { recursive: true })
    writeFileSync(outPath, result.buffer)
  }

  if (result.degradedFrom) {
    process.stderr.write('提示：' + result.degradedFrom + ' 不可用，已自动降级为 ' + result.mode + '\n')
  }

  const pixels = result.pixels ?? null
  const summary = {
    ok: true,
    mode: result.mode,
    degradedFrom: result.degradedFrom || null,
    out: outPath,
    bytes: result.buffer.length,
    mimeType: result.mimeType,
    provider: result.provider,
    model: result.model,
    prompt,
    requestedSize: sizeChoice.value || null,
    requestedAspect: aspectChoice.value || null,
    sentSize: sizePlan.size || null,
    sizeSource: sizePlan.source,
    sizeVia: sizePlan.via,
    quality: qualityChoice.value || null,
    style: styleChoice.value || null,
    inputs,
    mask: mask || null,
    width: pixels ? pixels.width : null,
    height: pixels ? pixels.height : null,
  }

  const skillName = resolveOwningSkillName(SCRIPT_URL)
  if (skillName) {
    try {
      writeSkillLog(skillName, 'generate-image', [
        '时间: ' + new Date().toISOString(),
        '模式: ' + result.mode + (result.degradedFrom ? '（从 ' + result.degradedFrom + ' 降级）' : ''),
        'provider: ' + result.provider,
        'model: ' + result.model,
        '请求尺寸: ' + (sizeChoice.value || aspectChoice.value || '（未指定）') + ' → 实际发送 ' + (sizePlan.size || sizePlan.aspect || '（无）') + '（来源 ' + sizePlan.source + '，方式 ' + sizePlan.via + '）',
        '实际像素: ' + (pixels ? pixels.width + 'x' + pixels.height : '未知'),
        'bytes: ' + result.buffer.length,
        'out: ' + outPath,
        'prompt: ' + prompt,
      ].join('\n'), { cwd })
    } catch {
      // 日志失败不影响主流程
    }
  }

  if (args.json) {
    process.stdout.write(JSON.stringify(summary, null, 2) + '\n')
    return
  }
  process.stdout.write('已生成图片：' + outPath + '（' + result.provider + ' / ' + result.model + '，' + result.buffer.length + ' 字节）\n')
  if (pixels) {
    process.stdout.write('实际像素：' + pixels.width + 'x' + pixels.height + '（请求 ' + (sizePlan.size || sizePlan.aspect || '未指定') + '，来源 ' + sizePlan.source + '）\n')
  } else {
    process.stdout.write('实际像素：像素尺寸未知（图片格式无法识别或文件被截断）\n')
  }
}

const entryArgs = process.argv.slice(1, 2)
const invokedDirectly = entryArgs.length > 0 && String(entryArgs[0]).endsWith('generate-image.mjs')
if (invokedDirectly) {
  await main()
}
