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
import { isInside } from './lib/paths.mjs'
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

function safeFile(name) {
  return typeof name === 'string'
    && /^[A-Za-z0-9._-]+$/.test(name)
    && name !== '.'
    && name !== '..'
    && !name.includes('/')
    && !name.includes('\\')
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
        const path = decodeURIComponent(url.pathname)

        try {
          if (path === '/api/load') {
            let payload
            try {
              payload = readWorkspaceSpec(workspace, makeSkeleton)
            } catch (error) {
              payload = { spec: makeSkeleton(), warnings: [`spec.json 解析失败，已回退空骨架：${error.message}`] }
            }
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
            if (!isInside(dir, target) || !existsSync(target)) {
              send(res, 404, { ok: false, error: '目录模块不存在' })
              return
            }
            send(res, 200, readFileSync(target, 'utf8'), 'text/javascript; charset=utf-8')
            return
          }

          if (path === '/api/upload' && req.method === 'POST') {
            const buffer = await readBody(req)
            const rawName = String(req.headers['x-file-name'] || url.searchParams.get('name') || '')
            let name = rawName ? basename(rawName) : `asset-${Date.now()}.png`
            name = name.replace(/[^A-Za-z0-9._-]/g, '-') || `asset-${Date.now()}.png`
            if (!IMAGE_EXT.has(extname(name).toLowerCase())) {
              send(res, 400, { ok: false, error: '不支持的图片类型' })
              return
            }
            mkdirSync(workspace.assetsDir, { recursive: true })
            const finalName = `${Date.now().toString(36)}-${name}`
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
            const target = join(workspace.assetsDir, name)
            if (!safeFile(name) || !isInside(workspace.assetsDir, target) || !existsSync(target)) {
              send(res, 404, { ok: false, error: '素材不存在' })
              return
            }
            send(res, 200, readFileSync(target), mimeForFile(target))
            return
          }

          if (path === '/api/component' && req.method === 'POST') {
            const body = JSON.parse((await readBody(req)).toString('utf8') || '{}')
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
          send(res, 500, { ok: false, error: error.message })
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
