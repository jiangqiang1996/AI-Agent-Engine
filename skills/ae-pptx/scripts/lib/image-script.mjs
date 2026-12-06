/**
 * 自定义图片脚本调用（零依赖，Node 标准库）
 *
 * 契约（跨语言）：
 *   - 请求从 stdin 传入，是一个 JSON 对象。
 *   - 结果从 stdout 返回，是一个 JSON 对象。
 *   - 图片由脚本自己写到请求里的 `out` 路径。
 *
 * 能力探测：
 *   stdin  { "action": "capabilities" }
 *   stdout { "ok": true, "modes": ["text-to-image", "image-to-image", "image-edit"] }
 *
 * 生成：
 *   stdin  {
 *     "action": "generate", "mode": "text-to-image",
 *     "prompt": "...", "out": "绝对路径.png",
 *     "input": ["参考图.png"], "mask": "可选.png",
 *     "size": "1536x1024", "aspect": "16:9",
 *     "quality": "high", "style": "...", "negativePrompt": "..."
 *   }
 *   stdout { "ok": true, "out": "绝对路径.png", "mimeType": "image/png" }
 *
 * 运行方式按扩展名推断：.mjs/.js/.cjs 用 node，.py 用 python，其余直接执行。
 * 密钥只通过环境变量继承，不写进命令行参数，也不写进日志。
 */

import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { extname } from 'node:path'

/** stdout / stderr 的最大保留长度（防止脚本刷屏吃内存） */
const MAX_OUTPUT = 1024 * 1024

/**
 * 按脚本扩展名决定运行命令。
 *
 * @param {string} scriptPath 脚本绝对路径
 * @returns {{ command: string, args: string[] }}
 */
export function resolveScriptCommand(scriptPath) {
  const ext = extname(String(scriptPath ?? '')).toLowerCase()
  if (ext === '.mjs' || ext === '.js' || ext === '.cjs') {
    return { command: process.execPath, args: [scriptPath] }
  }
  if (ext === '.py') {
    return { command: process.platform === 'win32' ? 'python' : 'python3', args: [scriptPath] }
  }
  return { command: scriptPath, args: [] }
}

/** 从输出里解析 JSON（允许脚本额外打印日志行） */
function parseJsonOutput(stdout) {
  const text = String(stdout ?? '').trim()
  if (!text) {
    return null
  }
  try {
    return JSON.parse(text)
  } catch {
    // 允许脚本在 JSON 前后打印普通日志：从后往前找第一个合法 JSON 行
  }
  const lines = text.split(/\r?\n/).filter((line) => line.trim() !== '')
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    try {
      return JSON.parse(lines[index])
    } catch {
      // 继续往前找
    }
  }
  return null
}

/**
 * 执行自定义图片脚本。
 *
 * @param {object} options
 * @param {string} options.script 脚本绝对路径
 * @param {string[]} [options.scriptArgs] 追加的命令行参数
 * @param {object} options.request 通过 stdin 传入的 JSON 请求
 * @param {number} [options.timeoutSec] 超时秒数
 * @param {object} [options.env] 环境变量（默认继承 process.env）
 * @param {string} [options.cwd] 工作目录
 * @returns {Promise<object>} 脚本 stdout 解析出的 JSON
 */
export function runImageScript(options) {
  const {
    script,
    scriptArgs = [],
    request,
    timeoutSec = 180,
    env = process.env,
    cwd,
  } = options

  return new Promise((resolve, reject) => {
    if (!script || !existsSync(script)) {
      reject(new Error('自定义图片脚本不存在：' + (script || '（未配置）')))
      return
    }

    const { command, args } = resolveScriptCommand(script)
    const child = spawn(command, [...args, ...scriptArgs.map(String)], {
      cwd,
      env,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    })

    let stdout = ''
    let stderr = ''
    let settled = false
    const timeoutMs = Math.max(5, Number(timeoutSec) || 180) * 1000
    const timer = setTimeout(() => {
      if (settled) {
        return
      }
      settled = true
      child.kill()
      reject(new Error('自定义图片脚本超时（' + Math.round(timeoutMs / 1000) + 's）'))
    }, timeoutMs)

    child.stdout.on('data', (chunk) => {
      if (stdout.length < MAX_OUTPUT) {
        stdout += chunk
      }
    })
    child.stderr.on('data', (chunk) => {
      if (stderr.length < MAX_OUTPUT) {
        stderr += chunk
      }
    })
    child.on('error', (error) => {
      if (settled) {
        return
      }
      settled = true
      clearTimeout(timer)
      reject(new Error('自定义图片脚本启动失败：' + error.message))
    })
    child.on('close', (code) => {
      if (settled) {
        return
      }
      settled = true
      clearTimeout(timer)
      if (code !== 0) {
        reject(new Error(
          '自定义图片脚本退出码 ' + code
          + (stderr.trim() ? '：' + stderr.trim().slice(0, 400) : ''),
        ))
        return
      }
      const parsed = parseJsonOutput(stdout)
      if (!parsed || typeof parsed !== 'object') {
        reject(new Error('自定义图片脚本没有输出合法 JSON：' + stdout.trim().slice(0, 200)))
        return
      }
      resolve(parsed)
    })

    child.stdin.on('error', () => {
      // 脚本不读 stdin 就退出时可能触发 EPIPE，交给 close 事件处理
    })
    child.stdin.end(JSON.stringify(request ?? {}))
  })
}

/**
 * 探测脚本支持的配图模式。
 *
 * @param {object} options 透传给 runImageScript（不需要 request）
 * @returns {Promise<string[]>} 脚本声明的模式（可能为空）
 */
export async function probeScriptCapabilities(options) {
  const result = await runImageScript({
    ...options,
    request: { action: 'capabilities' },
  })
  return Array.isArray(result.modes) ? result.modes.map((mode) => String(mode)) : []
}
