import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

import { editorContext } from './tools/workspace.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const ctx = editorContext(HERE)
const skillDir = ctx.skillDir
const projectRoot = ctx.projectRoot
const workspaceDir = ctx.workspaceDir
const workspaceDate = ctx.date
const workspaceName = ctx.name

function skillModule(name) {
  return import(pathToFileURL(join(skillDir, 'scripts', name)).href)
}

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

function isInside(root, target) {
  const r = resolve(root)
  const t = resolve(target)
  return t === r || t.startsWith(r + sep)
}

function safeName(name) {
  return typeof name === 'string' && /^[A-Za-z0-9._-]+$/.test(name) && name !== '.' && name !== '..' && !name.includes('/') && !name.includes('\\')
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

function specApi() {
  return {
    name: 'ae-spec-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url || '/', 'http://localhost')
        const path = decodeURIComponent(url.pathname)
        const aeDir = workspaceDir
        const specPath = join(aeDir, 'spec.json')
        const assetDir = join(aeDir, 'assets')
        const builtinDir = join(skillDir, 'assets', 'catalog')
        const projectCatalogDir = join(aeDir, 'catalog')
        const imageExt = new Set(['.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp', '.avif', '.bmp'])

        try {
          if (path === '/api/health') {
            send(res, 200, {
              ok: true,
              workspace: { dir: workspaceDir, date: workspaceDate, name: workspaceName },
              specPath,
              builtinDir,
              projectCatalogDir,
            })
            return
          }

          if (path === '/api/load') {
            const model = await skillModule('spec-model.mjs')
            let spec
            let warning = ''
            if (existsSync(specPath)) {
              try {
                spec = model.parseSpecJson(readFileSync(specPath, 'utf8'))
              } catch (error) {
                spec = model.makeSkeleton()
                warning = `spec.json 解析失败，已回退空骨架：${error.message}`
              }
            } else {
              spec = model.makeSkeleton()
            }
            send(res, 200, { ok: true, spec, savePath: specPath, warning })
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
            const build = await skillModule('build-spec.mjs')
            if (spec.meta && typeof spec.meta === 'object') spec.meta.updatedAt = new Date().toISOString()
            build.atomicWriteFile(specPath, `${JSON.stringify(spec, null, 2)}\n`)
            send(res, 200, { ok: true, savePath: specPath, savedAt: new Date().toISOString() })
            return
          }

          if (path === '/api/catalog') {
            const model = await skillModule('spec-model.mjs')
            const catalog = await model.loadCatalog({
              builtinDir,
              projectRoot,
              date: workspaceDate,
              name: workspaceName,
              projectDir: projectCatalogDir,
            })
            const entries = catalog.list.map((item) => ({
              id: item.id,
              kind: item.kind,
              group: item.group,
              name: item.name,
              icon: item.icon,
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
            const dir = layer === 'builtin' ? builtinDir : layer === 'project' ? projectCatalogDir : null
            const model = await skillModule('spec-model.mjs')
            if (!dir || !model.isSafeCatalogFile(file)) {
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
            const model = await skillModule('spec-model.mjs')
            const buffer = await readBody(req)
            const rawName = String(req.headers['x-file-name'] || url.searchParams.get('name') || '')
            let name = rawName ? basename(rawName) : `asset-${Date.now()}.png`
            name = name.replace(/[^A-Za-z0-9._-]/g, '-') || `asset-${Date.now()}.png`
            if (!imageExt.has(extname(name).toLowerCase())) {
              send(res, 400, { ok: false, error: '不支持的图片类型' })
              return
            }
            mkdirSync(assetDir, { recursive: true })
            const finalName = `${Date.now().toString(36)}-${name}`
            const target = join(assetDir, finalName)
            if (!isInside(assetDir, target)) {
              send(res, 400, { ok: false, error: '非法文件路径' })
              return
            }
            writeFileSync(target, buffer)
            send(res, 200, {
              ok: true,
              name: finalName,
              src: relative(projectRoot, target).split(sep).join('/'),
              url: `/api/asset/${encodeURIComponent(finalName)}`,
            })
            return
          }

          if (path.startsWith('/api/asset/')) {
            const name = path.slice('/api/asset/'.length)
            const target = join(assetDir, name)
            if (!safeName(name) || !isInside(assetDir, target) || !existsSync(target)) {
              send(res, 404, { ok: false, error: '素材不存在' })
              return
            }
            const model = await skillModule('spec-model.mjs')
            send(res, 200, readFileSync(target), model.mimeForFile(target))
            return
          }

          if (path === '/api/file') {
            const rel = url.searchParams.get('path') || ''
            const target = resolve(projectRoot, rel)
            if (!rel || !isInside(projectRoot, target) || !existsSync(target)) {
              send(res, 404, { ok: false, error: '文件不存在' })
              return
            }
            if (!imageExt.has(extname(target).toLowerCase())) {
              send(res, 404, { ok: false, error: '仅支持引用图片文件' })
              return
            }
            const model = await skillModule('spec-model.mjs')
            send(res, 200, readFileSync(target), model.mimeForFile(target))
            return
          }

          if (path === '/api/build' && req.method === 'POST') {
            const build = await skillModule('build-spec.mjs')
            const result = await build.runBuild({
              cwd: projectRoot,
              date: workspaceDate,
              name: workspaceName,
              builtinDir,
              projectDir: projectCatalogDir,
            })
            send(res, 200, {
              ok: true,
              htmlUrl: '/api/dist/spec.html',
              pages: result.renderCheck.pages,
              elements: result.renderCheck.elements,
              warnings: result.warnings,
            })
            return
          }

          if (path.startsWith('/api/dist/')) {
            const name = path.slice('/api/dist/'.length)
            const distDir = join(aeDir, 'dist')
            const target = join(distDir, name)
            if (!safeName(name) || !isInside(distDir, target) || !existsSync(target)) {
              send(res, 404, { ok: false, error: '导出物不存在' })
              return
            }
            const type = name.endsWith('.html')
              ? 'text/html; charset=utf-8'
              : name.endsWith('.json')
                ? 'application/json; charset=utf-8'
                : 'application/octet-stream'
            const headers = url.searchParams.get('download') === '1'
              ? { 'Content-Disposition': `attachment; filename="${name}"` }
              : {}
            send(res, 200, readFileSync(target), type, headers)
            return
          }

          if (path === '/api/component' && req.method === 'POST') {
            const body = JSON.parse((await readBody(req)).toString('utf8') || '{}')
            const scaffold = await skillModule('component-scaffold.mjs')
            const result = scaffold.scaffoldComponent({
              dir: projectCatalogDir,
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
            const bundle = await skillModule('export-bundle.mjs')
            const result = await bundle.runExport({
              cwd: projectRoot,
              date: workspaceDate,
              name: workspaceName,
              out: join(aeDir, 'dist', 'ae-spec-bundle.zip'),
            })
            send(res, 200, {
              ok: true,
              fileName: result.fileName,
              downloadUrl: '/api/dist/ae-spec-bundle.zip?download=1',
              size: result.size,
              files: result.entries.length,
              pages: result.pages,
              elements: result.elements,
              warnings: result.warnings,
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
  plugins: [vue(), specApi()],
  server: { port: 5173, strictPort: false },
  clearScreen: false,
})
