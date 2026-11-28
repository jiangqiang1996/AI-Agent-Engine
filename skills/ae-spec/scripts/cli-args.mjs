/**
 * 命令行选项取值（零依赖）。
 *
 * 统一处理「选项后面没有值」的情况：直接报错，绝不静默回退到默认日期 / 默认需求名，
 * 避免把产物写进错误的工作区。
 */

/** 取 `argv[index + 1]` 作为选项值；缺失或看起来是另一个选项时抛错 */
export function takeValue(argv, index, flag) {
  const value = argv[index + 1]
  if (typeof value !== 'string' || value === '' || value.startsWith('--')) {
    throw new Error(`${flag} 需要一个值`)
  }
  return value
}