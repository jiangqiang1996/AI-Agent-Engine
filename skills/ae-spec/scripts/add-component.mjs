#!/usr/bin/env node
/**
 * 在本期需求工作区新增一个目录组件
 *
 * 用法：
 *   node scripts/add-component.mjs --id comp-my-panel --label 我的面板 \
 *     --date 20261128 --name system-mgmt-v1 \
 *     [--group 本期自定义] [--kind component|chart] [--width 320] [--height 200] [--force]
 *
 * 生成位置：<项目根>/ae/spec/<YYYYMMDD>/<需求名>/catalog/<id>.js
 * 之后在原型里用 `catalog:<id>` 引用即可；同名 id 会覆盖内置组件。
 */

import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { takeValue } from './cli-args.mjs'
import { scaffoldComponent } from './component-scaffold.mjs'
import { workspaceDirs } from './spec-model.mjs'

const MODULE_URL = import.meta.url

let isDirectRun = false
try {
  isDirectRun = realpathSync(process.argv[1]) === realpathSync(fileURLToPath(MODULE_URL))
} catch {
  isDirectRun = false
}

function parseArgs(argv) {
  const options = {
    cwd: process.cwd(),
    id: '',
    name: '',
    group: '',
    kind: 'component',
    width: 320,
    height: 200,
    date: '',
    requirement: '',
    force: false,
    help: false,
  }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--cwd') {
      options.cwd = takeValue(argv, index, '--cwd')
      index += 1
    } else if (arg === '--id') {
      options.id = takeValue(argv, index, '--id')
      index += 1
    } else if (arg === '--label') {
      options.name = takeValue(argv, index, '--label')
      index += 1
    } else if (arg === '--group') {
      options.group = takeValue(argv, index, '--group')
      index += 1
    } else if (arg === '--kind') {
      options.kind = takeValue(argv, index, '--kind')
      index += 1
    } else if (arg === '--width') {
      options.width = Number(takeValue(argv, index, '--width'))
      index += 1
    } else if (arg === '--height') {
      options.height = Number(takeValue(argv, index, '--height'))
      index += 1
    } else if (arg === '--date') {
      options.date = takeValue(argv, index, '--date')
      index += 1
    } else if (arg === '--name') {
      options.requirement = takeValue(argv, index, '--name')
      index += 1
    } else if (arg === '--force') {
      options.force = true
    } else if (arg === '--help' || arg === '-h') {
      options.help = true
    } else {
      throw new Error(`未知参数：${arg}`)
    }
  }
  return options
}

async function main() {
  let options
  try {
    options = parseArgs(process.argv.slice(2))
  } catch (error) {
    process.stderr.write(`参数错误：${error.message}\n`)
    process.exitCode = 2
    return
  }
  if (options.help) {
    process.stdout.write(
      '用法：node scripts/add-component.mjs --id <组件id> --label <显示名> --date YYYYMMDD --name <需求名> [--group <分组>] [--kind component|chart] [--width 320] [--height 200] [--force]\n',
    )
    return
  }
  if (!options.id) {
    process.stderr.write('缺少 --id\n')
    process.exitCode = 2
    return
  }
  if (!options.date) {
    process.stderr.write('缺少 --date（YYYYMMDD）\n')
    process.exitCode = 2
    return
  }
  if (!options.requirement) {
    process.stderr.write('缺少 --name（需求名）\n')
    process.exitCode = 2
    return
  }
  try {
    const workspace = workspaceDirs(options.cwd, { date: options.date, name: options.requirement })
    const result = scaffoldComponent({
      dir: workspace.catalogDir,
      id: options.id,
      name: options.name || options.id,
      group: options.group,
      kind: options.kind,
      width: options.width,
      height: options.height,
      force: options.force,
    })
    process.stdout.write('自定义组件已生成\n')
    process.stdout.write(`  工作区   ${workspace.dir}\n`)
    process.stdout.write(`  文件     ${result.file}\n`)
    process.stdout.write(`  引用     catalog:${result.id}\n`)
  } catch (error) {
    process.stderr.write(`生成失败：${error.message}\n`)
    process.exitCode = 1
  }
}

if (isDirectRun) {
  main()
}