import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

import { runExport } from './lib/bundle.mjs'
import { runPrototypeExport } from './lib/prototype-project.mjs'
import { BUILTIN_CATALOG_DIR } from './lib/locate.mjs'
import { inlineSpecImages, isSafeCatalogFile, loadCatalog, makeSkeleton, mimeForFile } from './lib/model.mjs'
import { readWorkspaceSpec, writeWorkspaceSpec } from './lib/docs.mjs'
import { renderStaticHtml } from './lib/static.mjs'
import { isInside, isInsideReal } from './lib/paths.mjs'
import { scaffoldComponent } from './lib/scaffold.mjs'
import { contextFrom } from './tools/context.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const ctx = contextFrom(HERE)
const workspace = ctx.workspace

function send(res, status, payload, type = 'application/json; charset=utf-8', extraHeaders = {}) {
  const body = Buffer.isBuffer(payload) ? payload : Buffer.from(typeof payload === 'string' ? payload : JSON.stringify(payload))
  res.writeHead(status, {
    'Content-Type': type,
    'Cache-Control': 'no-store',
    'Content-Length': body.length,
    ...extraHeaders,
  })
  res.end(body)
}

/** 素材相对路径：允许多级目录与中文 / 空格，但禁止空段、`.` / `..` 与绝对路径 */
function safeAssetPath(name) {
  const text = String(name == null ? '' : name).replace(/\\/g, '/')
  if (!text || text.startsWith('/') || /^[A-Za-z]:/.test(text)) return false
  return text.split('/').every((part) => part && part !== '.' && part !== '..')
}

async function readBody(req, limit = 30 * 1024 * 1024) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > limit) throw new Error('请求体过大')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp', '.avif', '.bmp'])

function apiPlugin() {
  return {
    name: 'ae-spec-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url || '/', 'http://localhost')
        let path
        try {
          path = decodeURIComponent(url.pathname)
        } catch {
          send(res, 400, { ok: false, error: '非法 URL 编码' })
          return
        }

        try {
          if (path === '/api/load') {
            // 解析失败必须报错：回退空骨架会在下一次自动保存时覆盖坏掉的 spec.json
            const payload = readWorkspaceSpec(workspace, makeSkeleton)
            send(res, 200, {
              ok: true,
              spec: payload.spec,
              workspace: workspace.dir,
              warning: (payload.warnings || []).join('；'),
            })
            return
          }

          if (path === '/api/save' && req.method === 'POST') {
            const text = (await readBody(req)).toString('utf8')
            let spec
            try {
              spec = JSON.parse(text)
            } catch (error) {
              send(res, 400, { ok: false, error: `请求体不是合法 JSON：${error.message}` })
              return
            }
            if (!spec || typeof spec !== 'object' || Array.isArray(spec)) {
              send(res, 400, { ok: false, error: '规格必须是 JSON 对象' })
              return
            }
            if (spec.meta && typeof spec.meta === 'object') spec.meta.updatedAt = new Date().toISOString()
            writeWorkspaceSpec(workspace, spec)
            send(res, 200, { ok: true, savedAt: new Date().toISOString() })
            return
          }

          if (path === '/api/catalog') {
            if (existsSync(workspace.catalogDir) && !isInsideReal(workspace.dir, workspace.catalogDir)) {
              send(res, 400, { ok: false, error: 'catalog 指向工作区外' })
              return
            }
            const catalog = await loadCatalog({
              builtinDir: BUILTIN_CATALOG_DIR,
              projectDir: workspace.catalogDir,
            })
            const entries = catalog.list.map((item) => ({
              id: item.id,
              kind: item.kind,
              group: item.group,
              name: item.name,
              size: item.size,
              defaultProps: item.defaultProps,
              propSchema: item.propSchema,
              layer: item.layer,
              file: item.file,
              moduleUrl: `/catalog/${item.layer}/${item.file}`,
            }))
            send(res, 200, { ok: true, entries, errors: catalog.errors })
            return
          }

          if (path.startsWith('/catalog/')) {
            const rest = path.slice('/catalog/'.length)
            const slash = rest.indexOf('/')
            const layer = slash >= 0 ? rest.slice(0, slash) : ''
            const file = slash >= 0 ? rest.slice(slash + 1) : ''
            const dir = layer === 'builtin' ? BUILTIN_CATALOG_DIR : layer === 'project' ? workspace.catalogDir : null
            if (!dir || !isSafeCatalogFile(file)) {
              send(res, 404, { ok: false, error: '目录模块不存在' })
              return
            }
            const target = join(dir, file)
            const inWorkspace = layer === 'builtin' || isInsideReal(workspace.dir, target)
            if (!isInside(dir, target) || !inWorkspace || !isInsideReal(dir, target) || !existsSync(target)) {
              send(res, 404, { ok: false, error: '目录模块不存在' })
              return
            }
            send(res, 200, readFileSync(target, 'utf8'), 'text/javascript; charset=utf-8')
            return
          }

          if (path === '/api/upload' && req.method === 'POST') {
            const buffer = await readBody(req)
            let rawName = String(req.headers['x-file-name'] || url.searchParams.get('name') || '')
            try {
              rawName = decodeURIComponent(rawName)
            } catch {
              /* 不是编码过的名字就按原样用 */
            }
            let name = rawName ? basename(rawName) : `asset-${Date.now()}.png`
            name = name
              .replace(/[\u0000-\u001f<>:"/\\|?*]+/g, '-')
              .replace(/^[-.]+|[-.]+$/g, '') || `asset-${Date.now()}.png`
            if (!IMAGE_EXT.has(extname(name).toLowerCase())) {
              send(res, 400, { ok: false, error: '不支持的图片类型' })
              return
            }
            mkdirSync(workspace.assetsDir, { recursive: true })
            // assets/ 可能是指向外部的链接：上传前确认真实位置仍在工作区内
            if (!isInsideReal(workspace.dir, workspace.assetsDir)) {
              send(res, 400, { ok: false, error: 'assets 指向工作区外' })
              return
            }
            const finalName = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}-${name}`
            const target = join(workspace.assetsDir, finalName)
            if (!isInside(workspace.assetsDir, target)) {
              send(res, 400, { ok: false, error: '非法文件路径' })
              return
            }
            writeFileSync(target, buffer)
            send(res, 200, {
              ok: true,
              name: finalName,
              src: `assets/${finalName}`,
              url: `/api/asset/${encodeURIComponent(finalName)}`,
            })
            return
          }

          if (path.startsWith('/api/asset/')) {
            const name = path.slice('/api/asset/'.length)
            const target = join(workspace.assetsDir, ...name.replace(/\\/g, '/').split('/'))
            if (!safeAssetPath(name) || !isInside(workspace.assetsDir, target) || !isInsideReal(workspace.dir, target) || !isInsideReal(workspace.assetsDir, target) || !existsSync(target)) {
              send(res, 404, { ok: false, error: '素材不存在' })
              return
            }
            send(res, 200, readFileSync(target), mimeForFile(target), {
              // 素材可能是 SVG 等可被直接打开的文件：禁止脚本与外部资源，且不嗅探成 HTML
              'X-Content-Type-Options': 'nosniff',
              'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:",
            })
            return
          }

          if (path === '/api/component' && req.method === 'POST') {
            const body = JSON.parse((await readBody(req)).toString('utf8') || '{}')
            if (existsSync(workspace.catalogDir) && !isInsideReal(workspace.dir, workspace.catalogDir)) {
              send(res, 400, { ok: false, error: 'catalog 指向工作区外' })
              return
            }
            const result = scaffoldComponent({
              dir: workspace.catalogDir,
              id: String(body.id || ''),
              name: body.label || body.id,
              group: body.group,
              kind: body.kind,
              width: body.width,
              height: body.height,
              force: body.force === true,
            })
            send(res, 200, { ok: true, file: basename(result.file), catalogId: result.id })
            return
          }

          if (path === '/api/export-bundle') {
            const result = await runExport({ workspace })
            send(res, 200, result.buffer, 'application/zip', {
              'Content-Disposition': `attachment; filename="${encodeURIComponent(result.fileName)}"`,
            })
            return
          }

          if (path === '/api/export-prototype') {
            const result = await runPrototypeExport({ workspace })
            if (!result.ok) {
              send(res, 409, {
                ok: false,
                error: '检查未通过：先修复渲染问题、缺失素材 / 文档与阻断项',
                warnings: result.warnings.slice(0, 20),
              })
              return
            }
            send(res, 200, result.zip, 'application/zip', {
              'Content-Disposition': `attachment; filename="${encodeURIComponent(result.zipName)}"`,
            })
            return
          }

          if (path === '/api/preview' && req.method === 'POST') {
            const text = (await readBody(req)).toString('utf8')
            let spec
            try {
              spec = JSON.parse(text)
            } catch (error) {
              send(res, 400, { ok: false, error: `请求体不是合法 JSON：${error.message}` })
              return
            }
            if (!spec || typeof spec !== 'object' || Array.isArray(spec)) {
              send(res, 400, { ok: false, error: '规格必须是 JSON 对象' })
              return
            }
            if (existsSync(workspace.catalogDir) && !isInsideReal(workspace.dir, workspace.catalogDir)) {
              send(res, 400, { ok: false, error: 'catalog 指向工作区外' })
              return
            }
            const catalog = await loadCatalog({
              builtinDir: BUILTIN_CATALOG_DIR,
              projectDir: workspace.catalogDir,
            })
            // 与 npm run build 同一条渲染链：图片先内联，再渲染只读页，预览不是另一套实现
            const inlined = inlineSpecImages(spec, workspace.dir)
            send(res, 200, {
              ok: true,
              html: renderStaticHtml(inlined.spec, { catalog: catalog.entries }),
              missing: inlined.missing,
            })
            return
          }

          next()
        } catch (error) {
          const payload = { ok: false, error: error.message }
          // 构建失败时把检查明细一并返回，前端 / 调用方不用再跑一遍 check
          if (error.checkResult) payload.warnings = (error.checkResult.warnings || []).slice(0, 20)
          send(res, 500, payload)
        }
      })
    },
  }
}

export default defineConfig({
  plugins: [vue(), apiPlugin()],
  server: { port: 5173, strictPort: false },
  clearScreen: false,
})
