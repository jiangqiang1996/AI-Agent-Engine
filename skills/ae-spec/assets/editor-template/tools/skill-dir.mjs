/**
 * 编辑项目侧的技能目录定位（零依赖、同步）。
 *
 * 解析顺序：环境变量 AE_SPEC_SKILL_DIR → .ae-spec.json 的相对 skillDir → 向上搜索技能目录。
 * 不写死任何用户本机绝对路径。
 */
import { existsSync, readdirSync } from 'node:fs'
import { dirname, isAbsolute, join, resolve } from 'node:path'

const isSkillDir = (dir) => existsSync(join(dir, 'scripts', 'spec-model.mjs')) && existsSync(join(dir, 'assets', 'catalog'))
const NESTED = ['skills', ['.agents', 'skills']]

function searchUp(startDirs, maxDepth = 8) {
  for (const start of startDirs) {
    if (!start) continue
    let dir = resolve(start)
    for (let depth = 0; depth < maxDepth; depth += 1) {
      if (isSkillDir(dir)) return dir
      for (const nested of NESTED) {
        const base = join(dir, ...(Array.isArray(nested) ? nested : [nested]))
        if (!existsSync(base)) continue
        for (const entry of readdirSync(base, { withFileTypes: true })) {
          if (!entry.isDirectory()) continue
          const candidate = join(base, entry.name)
          if (isSkillDir(candidate)) return candidate
        }
      }
      const parent = dirname(dir)
      if (parent === dir) break
      dir = parent
    }
  }
  return null
}

/** 解析技能目录；失败抛出可操作提示 */
export function resolveSkillDir({ editorDir = process.cwd(), skillDir = null, env = process.env } = {}) {
  if (env.AE_SPEC_SKILL_DIR) {
    const fromEnv = resolve(env.AE_SPEC_SKILL_DIR)
    if (existsSync(fromEnv)) return fromEnv
  }
  if (skillDir) {
    const candidate = isAbsolute(skillDir) ? resolve(skillDir) : resolve(editorDir, skillDir)
    if (existsSync(candidate)) return candidate
  }
  const found = searchUp([editorDir, process.cwd()])
  if (found) return found
  throw new Error('无法定位技能目录：请设置环境变量 AE_SPEC_SKILL_DIR，或在 .ae-spec.json 中写入相对 skillDir')
}
