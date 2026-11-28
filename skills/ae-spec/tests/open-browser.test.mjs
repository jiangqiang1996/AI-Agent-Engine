import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

import {
  browserCandidates,
  cdpEndpoint,
  findLivePreviewPort,
  focusPreviewTab,
  isPreviewTabUrl,
  openPreviewTab,
  previewBrowserArgs,
  previewProfileDir,
  readDevToolsPort,
  resolveBrowserPath,
  toOpenUrl,
  waitForPreviewPort,
} from '../scripts/open-browser.mjs'

const URL_SPEC = 'file:///C:/tmp/spec.html?preview=1'

test('toOpenUrl：本地路径转 file URL，http(s)/file URL 原样返回', () => {
  assert.equal(toOpenUrl('http://127.0.0.1:8080/x'), 'http://127.0.0.1:8080/x')
  assert.equal(toOpenUrl('https://example.com/a'), 'https://example.com/a')
  assert.equal(toOpenUrl('file:///C:/tmp/spec.html?preview=1'), 'file:///C:/tmp/spec.html?preview=1')
  const local = toOpenUrl(join('C:', 'tmp', 'spec.html'))
  assert.ok(local.startsWith('file:///'))
  assert.match(local, /spec\.html$/)
  assert.equal(toOpenUrl('C:\\tmp\\spec.html'), toOpenUrl(join('C:', 'tmp', 'spec.html')))
})

test('browserCandidates 覆盖 Windows 常见 Edge/Chrome 路径', () => {
  const list = browserCandidates({ PROGRAMFILES: 'C:\\PF', 'PROGRAMFILES(X86)': 'C:\\PF86', LOCALAPPDATA: 'C:\\LA' })
  assert.ok(list.some((p) => p.endsWith(join('Microsoft', 'Edge', 'Application', 'msedge.exe'))))
  assert.ok(list.some((p) => p.endsWith(join('Google', 'Chrome', 'Application', 'chrome.exe'))))
})

test('resolveBrowserPath：AE_BROWSER 优先，其次候选列表，均无则 null', () => {
  assert.equal(resolveBrowserPath({ AE_BROWSER: '/custom/browser' }, (p) => p === '/custom/browser'), '/custom/browser')
  const env = { CHROME_PATH: '/ghost', PROGRAMFILES: 'C:\\PF' }
  const found = resolveBrowserPath(env, (p) => p.includes('Program Files') || p.endsWith('msedge.exe'))
  assert.ok(found && found.endsWith('msedge.exe'))
  assert.equal(resolveBrowserPath({}, () => false), null)
})

test('previewBrowserArgs：普通标签页 + 独立配置 + 自动调试端口', () => {
  const args = previewBrowserArgs(URL_SPEC, 'C:/profile')
  assert.ok(args.includes('--user-data-dir=C:/profile'))
  assert.ok(args.includes('--remote-debugging-port=0'))
  assert.ok(args.includes(URL_SPEC))
  assert.ok(!args.some((a) => a.startsWith('--app=')), '不再用 --app 无标签栏窗口')
  assert.ok(!args.includes('--start-fullscreen'), '不再强制全屏')
})

test('previewProfileDir 固定落在同一个配置目录（跨项目共用一个窗口）', () => {
  assert.equal(previewProfileDir({ stateDir: 'C:/state' }), join('C:/state', 'profile'))
  assert.equal(previewProfileDir({ stateDir: 'C:/state' }), previewProfileDir({ stateDir: 'C:/state' }))
})

test('readDevToolsPort：文件缺失或内容非法返回 null', () => {
  const dir = mkdtempSync(join(tmpdir(), 'spec-port-'))
  try {
    assert.equal(readDevToolsPort(dir), null)
    writeFileSync(join(dir, 'DevToolsActivePort'), '61893\n/devtools/browser/abc\n')
    assert.equal(readDevToolsPort(dir), 61893)
    writeFileSync(join(dir, 'DevToolsActivePort'), 'not-a-port')
    assert.equal(readDevToolsPort(dir), null)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('isPreviewTabUrl 只认本技能的 spec.html，不误伤用户标签', () => {
  assert.equal(isPreviewTabUrl('file:///D:/p/ae/spec/dist/spec.html?preview=1'), true)
  assert.equal(isPreviewTabUrl('http://127.0.0.1:5173/'), false)
  assert.equal(isPreviewTabUrl('https://example.com/spec.html.evil'), false)
  assert.equal(isPreviewTabUrl(null), false)
})

/** 造一个假 CDP：只回应 /json/version、/json/list、/json/new、/json/activate、/json/close */
function fakeCdp(tabs, alive) {
  const calls = []
  const fetchFn = async (target, init) => {
    const method = (init && init.method) || 'GET'
    calls.push({ target, method })
    if (target.includes('/json/version')) {
      if (!alive) throw new Error('not listening')
      return { ok: true, text: async () => JSON.stringify({ webSocketDebuggerUrl: 'ws://x' }) }
    }
    if (target.includes('/json/list')) return { ok: true, text: async () => JSON.stringify(tabs) }
    if (target.includes('/json/new?')) return { ok: true, text: async () => JSON.stringify({ id: 'new-tab' }) }
    return { ok: true, text: async () => '{}' }
  }
  return { fetchFn, calls }
}

test('findLivePreviewPort：端口不可用时报 null（陈旧标记不再被当作存活）', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'spec-live-'))
  try {
    assert.equal(await findLivePreviewPort(dir, { fetchFn: async () => ({ ok: false }) }), null)
    writeFileSync(join(dir, 'DevToolsActivePort'), '61000\n')
    assert.equal(await findLivePreviewPort(dir, { fetchFn: async () => { throw new Error('dead') } }), null)
    const live = await findLivePreviewPort(dir, { fetchFn: async () => ({ ok: true, text: async () => '{}' }) })
    assert.equal(live, 61000)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('waitForPreviewPort：超时返回 null，端口就绪后立刻返回', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'spec-wait-'))
  try {
    const dead = await waitForPreviewPort(dir, {
      timeoutMs: 120,
      sleepFn: async () => {},
      fetchFn: async () => { throw new Error('dead') },
    })
    assert.equal(dead, null)

    writeFileSync(join(dir, 'DevToolsActivePort'), '62000\n')
    const port = await waitForPreviewPort(dir, {
      timeoutMs: 1000,
      sleepFn: async () => {},
      fetchFn: async () => ({ ok: true, text: async () => '{}' }),
    })
    assert.equal(port, 62000)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('focusPreviewTab：新建并激活预览标签，关掉其它预览标签但保留非预览标签', async () => {
  const tabs = [
    { id: 'old-preview', type: 'page', url: 'file:///D:/p/ae/spec/dist/spec.html?preview=1' },
    { id: 'user-tab', type: 'page', url: 'https://example.com/' },
    { id: 'worker', type: 'service_worker', url: 'https://example.com/sw.js' },
  ]
  const { fetchFn, calls } = fakeCdp(tabs, true)
  const tabId = await focusPreviewTab(63000, URL_SPEC, fetchFn)
  assert.equal(tabId, 'new-tab')
  assert.ok(calls.some((c) => c.target.includes('/json/new?') && c.method === 'PUT'))
  assert.ok(calls.some((c) => c.target.includes('/json/activate/new-tab')))
  assert.ok(calls.some((c) => c.target.includes('/json/close/old-preview')))
  assert.equal(calls.some((c) => c.target.includes('/json/close/user-tab')), false, '不得关闭用户自己的标签页')
  assert.equal(calls.some((c) => c.target.includes('/json/close/worker')), false)
})

function fakeSpawn(counter) {
  return () => {
    counter.count += 1
    return { on() {}, unref() {} }
  }
}

test('openPreviewTab：AE_BROWSER_NO_OPEN=1 时不启动浏览器', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'spec-noopen-'))
  const counter = { count: 0 }
  const previous = process.env.AE_BROWSER_NO_OPEN
  process.env.AE_BROWSER_NO_OPEN = '1'
  try {
    const result = await openPreviewTab(URL_SPEC, {
      browserPath: 'C:/chrome.exe', stateDir: dir, spawnFn: fakeSpawn(counter),
    })
    assert.equal(result.skipped, true)
    assert.equal(result.opened, false)
    assert.equal(counter.count, 0)
  } finally {
    if (previous == null) delete process.env.AE_BROWSER_NO_OPEN
    else process.env.AE_BROWSER_NO_OPEN = previous
    rmSync(dir, { recursive: true, force: true })
  }
})

test('openPreviewTab：没有 Chromium 时如实返回失败，不调用系统默认打开方式', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'spec-nochromium-'))
  const counter = { count: 0 }
  try {
    const result = await openPreviewTab(URL_SPEC, { browserPath: null, stateDir: dir, spawnFn: fakeSpawn(counter) })
    assert.equal(result.opened, false)
    assert.equal(result.reason, 'no-chromium')
    assert.equal(counter.count, 0)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('openPreviewTab：窗口不存在时只启动一次浏览器', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'spec-spawn-'))
  const counter = { count: 0 }
  const { fetchFn } = fakeCdp([], true)
  try {
    const result = await openPreviewTab(URL_SPEC, {
      browserPath: 'C:/chrome.exe',
      stateDir: dir,
      spawnFn: fakeSpawn(counter),
      fetchFn,
      // 启动后写出端口文件，模拟浏览器就绪
      sleepFn: async () => {
        mkdirSync(previewProfileDir({ stateDir: dir }), { recursive: true })
        writeFileSync(join(previewProfileDir({ stateDir: dir }), 'DevToolsActivePort'), '64000\n')
      },
    })
    assert.equal(counter.count, 1)
    assert.equal(result.spawned, true)
    assert.equal(result.opened, true)
    assert.equal(result.reused, false)
    assert.equal(result.port, 64000)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('openPreviewTab：窗口还活着时不再启动第二个浏览器，只换标签页', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'spec-reuse-'))
  const counter = { count: 0 }
  const profile = previewProfileDir({ stateDir: dir })
  mkdirSync(profile, { recursive: true })
  writeFileSync(join(profile, 'DevToolsActivePort'), '65000\n')
  const { fetchFn } = fakeCdp([{ id: 'old', type: 'page', url: 'file:///D:/p/ae/spec/dist/spec.html' }], true)
  try {
    const result = await openPreviewTab(URL_SPEC, {
      browserPath: 'C:/chrome.exe',
      stateDir: dir,
      spawnFn: fakeSpawn(counter),
      fetchFn,
    })
    assert.equal(counter.count, 0, '窗口已存在时不得再启动浏览器')
    assert.equal(result.reused, true)
    assert.equal(result.opened, true)
    assert.equal(result.via, 'tab')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('openPreviewTab：启动后拿不到调试端口时直接失败（旧实现会兜底多开一份）', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'spec-nodevtools-'))
  const counter = { count: 0 }
  try {
    const result = await openPreviewTab(URL_SPEC, {
      browserPath: 'C:/chrome.exe',
      stateDir: dir,
      spawnFn: fakeSpawn(counter),
      fetchFn: async () => { throw new Error('dead') },
      sleepFn: async () => {},
      timeoutMs: 120,
    })
    assert.equal(counter.count, 1, '只启动一次')
    assert.equal(result.opened, false)
    assert.equal(result.reason, 'devtools-unavailable')
    assert.equal(result.url, URL_SPEC, '失败也要把 URL 交出来，便于手动打开')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('cdpEndpoint 只拼本机回环地址', () => {
  assert.equal(cdpEndpoint(9222, '/json/version'), 'http://127.0.0.1:9222/json/version')
  assert.match(toOpenUrl(URL_SPEC), /^file:\/\//)
  assert.match(pathToFileURL(join('C:', 'tmp', 'spec.html')).href, /^file:\/\//)
})
