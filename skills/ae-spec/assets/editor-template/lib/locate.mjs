/**
 * 模板自身位置（零依赖）。
 * 内置目录与编辑器模板一起分发：<模板>/catalog、<模板>/src、<模板>/lib。
 */

import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const TEMPLATE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

export const BUILTIN_CATALOG_DIR = join(TEMPLATE_ROOT, 'catalog')
