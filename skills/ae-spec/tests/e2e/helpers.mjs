/**
 * E2E 测试基建（零依赖，只用 Node 标准库 + 可选的本机 Chromium CDP）
 *
 * 能力：
 *   - 起一个临时项目（initEditor + spec.json）
 *   - 起一个静态 HTTP 服务托管导出产物
 *   - 用本机 Chromium（Edge/Chrome）以 --headless --remote-debugging-port 启动，
 *     通过 CDP 执行 JS / 读取 DOM / 点击，验证导出页的真实交互
 *
 * 找不到 Chromium 时优雅降级：E2E 用例自动 skip，并给出原因。
 */

import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { extname, join, normalize, resolve } from 'node:path'
import { readFile, stat } from 'node:fs/promises'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

import { browserCandidates, resolveBrowserPath } from '../../scripts/open-browser.mjs'

const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

export { SKILL_DIR }

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
}

/** 建一个干净的临时项目根 */
export function makeProject() {
  const root = mkdtempSync(join(tmpdir(), 'spec-e2e-'))
  return {
    root,
    /**
     * 清理临时项目。
     * Windows 上同步删除带 node_modules 的目录可能阻塞数分钟，
     * 因此改为「交给一个脱离的清理进程」：父进程立即结束，不拖住测试运行器。
     */
    cleanup() {
      scheduleDirCleanup(root)
    },
  }
}

/**
 * 用一个独立的脱离进程删除目录。
 * 删除是重 IO 操作，放在 detached 子进程里既不会阻塞当前测试，也不会拖住事件循环。
 */
export function scheduleDirCleanup(dir) {
  if (!dir) return
  try {
    const code = `require('fs').rmSync(${JSON.stringify(dir)},{recursive:true,force:true,maxRetries:5,retryDelay:200})`
    const child = spawn(process.execPath, ['-e', code], { stdio: 'ignore', detached: true })
    child.on('error', () => {})
    child.unref()
  } catch {
    // 清理失败无碍测试结果：临时目录由系统清理
  }
}

/** 结束进程树并等待退出（最多等 timeoutMs，避免清理阶段卡死） */
export function killProcessTree(child, timeoutMs = 4000) {
  return new Promise((resolvePromise) => {
    if (!child || child.exitCode != null) {
      resolvePromise()
      return
    }
    let settled = false
    const done = () => {
      if (settled) return
      settled = true
      resolvePromise()
    }
    child.once('exit', done)
    try {
      if (process.platform === 'win32') {
        const killer = spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
        killer.on('error', () => {})
        killer.unref()
      } else {
        child.kill('SIGKILL')
      }
    } catch {
      /* 忽略 */
    }
    setTimeout(done, timeoutMs)
  })
}

/** 起一个只读静态服务，返回 { url, close } */
export async function serveDir(dir) {
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://127.0.0.1')
      const rel = decodeURIComponent(url.pathname)
      const file = join(dir, normalize(rel).replace(/^[/\\]+/, ''))
      if (!file.startsWith(resolve(dir))) throw new Error('越界')
      const info = await stat(file)
      if (!info.isFile()) throw new Error('不是文件')
      const body = await readFile(file)
      res.writeHead(200, {
        'content-type': MIME[extname(file).toLowerCase()] || 'application/octet-stream',
        'cache-control': 'no-store',
      })
      res.end(body)
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
      res.end('not found')
    }
  })
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  const { port } = server.address()
  return {
    url: `http://127.0.0.1:${port}`,
    close: () => new Promise((done) => server.close(done)),
  }
}

/** 本机 Chromium 是否可用 */
export function chromiumPath() {
  return resolveBrowserPath(process.env, existsSync) || null
}

/**
 * 启动无头 Chromium 并连上 CDP。
 * 用固定调试端口 + 轮询 /json/version，比解析 stderr 更可靠（Edge/Chrome 行为不一致）。
 * @returns {Promise<{evaluate:Function, close:Function, goto:Function, clickAt:Function}>}
 */
export async function launchBrowser({ executablePath, port } = {}) {
  const exe = executablePath || chromiumPath()
  if (!exe) throw new Error('未找到 Chromium 内核浏览器')

  const debugPort = port || 9000 + Math.floor(Math.random() * 900)
  const userDataDir = mkdtempSync(join(tmpdir(), 'spec-cdp-'))
  const child = spawn(
    exe,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--disable-dev-shm-usage',
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${userDataDir}`,
      'about:blank',
    ],
    { stdio: 'ignore' },
  )

  const version = await waitForDevTools(debugPort, child)

  const targets = await fetchJson(`http://127.0.0.1:${debugPort}/json/list`)
  const pageTarget = targets.find((t) => t.type === 'page')
  if (!pageTarget) throw new Error('没有可用的 page target')

  const session = await connect(pageTarget.webSocketDebuggerUrl)

  return {
    async goto(url, waitMs = 300) {
      await session.send('Page.enable')
      await session.send('Page.navigate', { url })
      await waitForLoad(session, waitMs)
    },
    async evaluate(expressionOrFn, ...args) {
      const expression = typeof expressionOrFn === 'function'
        ? `(${expressionOrFn.toString()})(${args.map((a) => JSON.stringify(a)).join(',')})`
        : String(expressionOrFn)
      const result = await session.send('Runtime.evaluate', {
        expression,
        awaitPromise: true,
        returnByValue: true,
      })
      if (result.exceptionDetails) {
        throw new Error(result.exceptionDetails.exception?.description || '页面执行异常')
      }
      return result.result?.value
    },
    /** 派发一次真实的鼠标点击（走 CDP 输入通道，比 DOM 派发更接近用户） */
    async clickAt(selector) {
      const box = await this.evaluate(`
        (() => {
          const el = document.querySelector(${JSON.stringify(selector)});
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
        })()
      `)
      if (!box) throw new Error(`找不到元素：${selector}`)
      for (const type of ['mousePressed', 'mouseReleased']) {
        await session.send('Input.dispatchMouseEvent', {
          type,
          x: box.x,
          y: box.y,
          button: 'left',
          clickCount: 1,
        })
      }
    },
    async close() {
      session.close()
      await killProcessTree(child)
      // 浏览器配置目录很大，交给脱离进程删除，避免阻塞测试
      scheduleDirCleanup(userDataDir)
    },
  }
}

/** 轮询 DevTools 端点，直到浏览器就绪或超时 */
async function waitForDevTools(port, child) {
  const deadline = Date.now() + 25000
  let exited = null
  child.on('exit', (code) => {
    exited = code
  })
  while (Date.now() < deadline) {
    if (exited != null) throw new Error(`Chromium 提前退出（code=${exited}）`)
    try {
      const info = await fetchJson(`http://127.0.0.1:${port}/json/version`)
      if (info.webSocketDebuggerUrl) return info
    } catch {
      /* 还没起来，继续等 */
    }
    await sleep(120)
  }
  throw new Error('Chromium 启动超时')
}

async function fetchJson(url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`CDP 请求失败：${url} ${res.status}`)
  return res.json()
}

/** 等待页面 readyState 完成 */
async function waitForLoad(session, extraMs) {
  const deadline = Date.now() + 15000
  while (Date.now() < deadline) {
    const state = await session
      .send('Runtime.evaluate', { expression: 'document.readyState', returnByValue: true })
      .then((r) => r.result?.value)
      .catch(() => null)
    if (state === 'complete') break
    await sleep(50)
  }
  await sleep(extraMs)
}

function sleep(ms) {
  return new Promise((done) => setTimeout(done, ms))
}

/** 轮询直到 predicate 返回真值；超时返回 null（调用方负责断言） */
export async function waitFor(predicate, options = {}) {
  const timeout = options.timeout == null ? 15000 : options.timeout
  const interval = options.interval == null ? 150 : options.interval
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    const value = await predicate()
    if (value) return value
    await sleep(interval)
  }
  return null
}

/** 极简 CDP 客户端（只用 Node 自带 WebSocket） */
async function connect(wsUrl) {
  const ws = new WebSocket(wsUrl)
  await new Promise((done, fail) => {
    ws.addEventListener('open', done, { once: true })
    ws.addEventListener('error', () => fail(new Error('CDP WebSocket 连接失败')), { once: true })
  })

  let id = 0
  const pending = new Map()

  ws.addEventListener('message', (event) => {
    let message
    try {
      message = JSON.parse(String(event.data))
    } catch {
      return
    }
    if (message.id == null) return
    const entry = pending.get(message.id)
    if (!entry) return
    pending.delete(message.id)
    if (message.error) entry.reject(new Error(message.error.message || 'CDP 调用失败'))
    else entry.resolve(message.result)
  })

  return {
    send(method, params = {}) {
      id += 1
      const messageId = id
      return new Promise((resolvePromise, rejectPromise) => {
        pending.set(messageId, { resolve: resolvePromise, reject: rejectPromise })
        ws.send(JSON.stringify({ id: messageId, method, params }))
      })
    },
    close() {
      try {
        ws.close()
      } catch {
        /* 忽略关闭异常 */
      }
    },
  }
}

export { browserCandidates }
