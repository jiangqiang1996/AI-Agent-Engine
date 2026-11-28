/**
 * 预览窗口（零依赖）
 *
 * 只有**一个**入口：openPreviewTab。它保证「同一时刻最多一个预览窗口、一个预览标签页」：
 *   - 预览窗口使用固定 user-data-dir + 自动分配的调试端口，
 *     {@link PREVIEW_PROFILE_NAME} 下的 `DevToolsActivePort` 是「窗口是否还活着」的唯一权威来源；
 *   - 窗口还在：用 CDP 新建一个预览标签页并激活，再关掉其它预览标签页；
 *   - 窗口不在：只启动一次；
 *   - 拿不到调试端口：如实返回失败并交出 URL，**不再用系统默认程序另开一份**
 *     （旧实现正是在这里兜底第二次打开浏览器，导致每次验收多出一个标签页）。
 *
 * 命令构造与 CDP 调用都拆成可注入依赖的纯函数，便于单测。
 */

import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { tmpdir } from 'node:os'

const DEFAULT_STATE_DIR = join(tmpdir(), 'spec-preview-window')
const PREVIEW_PROFILE_NAME = 'profile'

/** 预览窗口的独立配置目录（不同项目共用一个窗口） */
export function previewProfileDir(options = {}) {
  return join(options.stateDir || DEFAULT_STATE_DIR, PREVIEW_PROFILE_NAME)
}

/** 候选的 Chromium 浏览器可执行文件 */
export function browserCandidates(env = process.env) {
  const win = [
    env['PROGRAMFILES'] && join(env['PROGRAMFILES'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    env['PROGRAMFILES(X86)'] && join(env['PROGRAMFILES(X86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    env['LOCALAPPDATA'] && join(env['LOCALAPPDATA'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    env['PROGRAMFILES'] && join(env['PROGRAMFILES'], 'Google', 'Chrome', 'Application', 'chrome.exe'),
    env['PROGRAMFILES(X86)'] && join(env['PROGRAMFILES(X86)'], 'Google', 'Chrome', 'Application', 'chrome.exe'),
    env['LOCALAPPDATA'] && join(env['LOCALAPPDATA'], 'Google', 'Chrome', 'Application', 'chrome.exe'),
  ]
  const mac = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
  ]
  const linux = ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge', '/snap/bin/chromium']
  return [...win, ...mac, ...linux].filter(Boolean)
}

/** 定位可用的 Chromium 浏览器；找不到返回 null */
export function resolveBrowserPath(env = process.env, exists = existsSync) {
  const explicit = env.AE_BROWSER || env.CHROME_PATH
  if (explicit && exists(explicit)) return explicit
  for (const candidate of browserCandidates(env)) {
    if (exists(candidate)) return candidate
  }
  return null
}

/** 本地路径或 URL → 可打开的 URL */
export function toOpenUrl(target) {
  const text = String(target)
  if (/^(https?|file|data):/i.test(text)) return text
  return pathToFileURL(resolve(text)).href
}

/** 启动参数：普通标签页（不带 --app / --start-fullscreen），调试端口自动分配 */
export function previewBrowserArgs(url, profileDir) {
  return ['--user-data-dir=' + profileDir, '--remote-debugging-port=0', url]
}

/** CDP HTTP 地址 */
export function cdpEndpoint(port, path) {
  return 'http://127.0.0.1:' + Number(port) + path
}

/** CDP HTTP 调用（只用标准 fetch，零依赖） */
export async function cdpJson(port, path, method = 'GET', fetchFn = fetch) {
  const response = await fetchFn(cdpEndpoint(port, path), { method })
  if (!response || response.ok === false) throw new Error('CDP ' + path + ' 调用失败')
  const text = await response.text()
  return text ? JSON.parse(text) : null
}

/** 从配置目录读取调试端口；文件缺失或内容非法返回 null */
export function readDevToolsPort(profileDir) {
  try {
    const port = Number(readFileSync(join(profileDir, 'DevToolsActivePort'), 'utf8').split(/\r?\n/)[0])
    return Number.isFinite(port) && port > 0 ? port : null
  } catch {
    return null
  }
}

/** 预览窗口是否还活着；活着返回其调试端口 */
export async function findLivePreviewPort(profileDir, options = {}) {
  const fetchFn = options.fetchFn || fetch
  const port = readDevToolsPort(profileDir)
  if (!port) return null
  try {
    await cdpJson(port, '/json/version', 'GET', fetchFn)
    return port
  } catch {
    return null
  }
}

/** 轮询「窗口已写出调试端口且端口可用」，超时返回 null */
export async function waitForPreviewPort(profileDir, options = {}) {
  const timeoutMs = options.timeoutMs == null ? 15000 : options.timeoutMs
  const sleep = options.sleepFn || ((ms) => new Promise((done) => setTimeout(done, ms)))
  const started = Date.now()
  for (;;) {
    const port = await findLivePreviewPort(profileDir, options)
    if (port) return port
    if (Date.now() - started >= timeoutMs) return null
    await sleep(100)
  }
}

/** 目标页是否是本技能产出的预览页（用于清理旧标签，不误伤用户自己的标签） */
export function isPreviewTabUrl(url) {
  return typeof url === 'string' && /\/spec\.html(\?|$)/.test(url)
}

/**
 * 在当前预览窗口里聚焦预览标签页：先建新标签并激活，再关掉其它预览标签。
 * @returns {Promise<string>} 新标签 id（拿不到为空串）
 */
export async function focusPreviewTab(port, url, fetchFn = fetch) {
  const tabs = await cdpJson(port, '/json/list', 'GET', fetchFn)
  const pages = Array.isArray(tabs) ? tabs.filter((tab) => tab && tab.type === 'page') : []
  const created = await cdpJson(port, '/json/new?' + encodeURIComponent(url), 'PUT', fetchFn)
  const tabId = created && created.id ? created.id : ''
  if (tabId) {
    try {
      await cdpJson(port, '/json/activate/' + tabId, 'GET', fetchFn)
    } catch {
      // 激活失败不影响标签页已创建
    }
  }
  for (const tab of pages) {
    if (tabId && tab.id === tabId) continue
    if (!isPreviewTabUrl(tab.url)) continue
    try {
      await cdpJson(port, '/json/close/' + tab.id, 'GET', fetchFn)
    } catch {
      // 关闭旧标签失败不阻断验收
    }
  }
  return tabId
}

/**
 * 打开 / 刷新唯一的预览标签页。
 *
 * @param {string} target 只读页面路径或 URL
 * @param {{noOpen?:boolean,browserPath?:string|null,stateDir?:string,env?:object,exists?:Function,
 *          spawnFn?:Function,fetchFn?:Function,sleepFn?:Function,timeoutMs?:number}} [options]
 * @returns {Promise<{url:string,opened:boolean,skipped?:boolean,reused?:boolean,via?:string,
 *          port?:number,tabId?:string,spawned?:boolean,reason?:string}>}
 */
export async function openPreviewTab(target, options = {}) {
  const url = toOpenUrl(target)
  const noOpen = options.noOpen === true || process.env.AE_BROWSER_NO_OPEN === '1'
  if (noOpen) return { url, opened: false, skipped: true }

  const browser = Object.prototype.hasOwnProperty.call(options, 'browserPath')
    ? options.browserPath
    : resolveBrowserPath(options.env, options.exists)
  if (!browser) return { url, opened: false, spawned: false, reason: 'no-chromium' }

  const profileDir = previewProfileDir(options)
  const fetchFn = options.fetchFn || fetch
  const spawnFn = options.spawnFn || spawn

  let port = await findLivePreviewPort(profileDir, { fetchFn })
  let spawned = false
  if (!port) {
    mkdirSync(profileDir, { recursive: true })
    const child = spawnFn(browser, previewBrowserArgs(url, profileDir), { stdio: 'ignore', detached: true })
    if (child && typeof child.on === 'function') child.on('error', () => {})
    if (child && typeof child.unref === 'function') child.unref()
    spawned = true
    port = await waitForPreviewPort(profileDir, { ...options, fetchFn })
  }
  // 只在启动后拿不到端口时失败；绝不回退到系统默认打开方式（那会多开一份）
  if (!port) return { url, opened: false, spawned, reason: 'devtools-unavailable' }

  try {
    const tabId = await focusPreviewTab(port, url, fetchFn)
    return { url, opened: true, reused: !spawned, via: 'tab', port, tabId, spawned }
  } catch (error) {
    return { url, opened: false, spawned, port, reason: `cdp-failed: ${error.message}` }
  }
}
