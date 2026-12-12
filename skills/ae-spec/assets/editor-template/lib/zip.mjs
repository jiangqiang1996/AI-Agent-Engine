/**
 * 零依赖 ZIP 打包（store 存储模式，不压缩）
 *
 * 只实现「把若干内存中的文件打成一个可被系统解压工具直接打开的 .zip」所需的最小集合：
 * 本地文件头 + 中央目录 + EOCD，文件名按 UTF-8 记录（通用标志位 bit 11）。
 * 不引第三方依赖，不打补丁包，不写临时文件。
 */

const SIG_LOCAL = 0x04034b50
const SIG_CENTRAL = 0x02014b50
const SIG_EOCD = 0x06054b50
const FLAG_UTF8 = 0x0800
const VERSION = 20

/** 预计算 CRC32 查表 */
const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i += 1) {
    let c = i
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[i] = c >>> 0
  }
  return table
})()

/** 计算 Buffer 的 CRC32 */
export function crc32(buffer) {
  let crc = 0xffffffff
  for (let i = 0; i < buffer.length; i += 1) {
    crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

/** 把 Date 转成 DOS 时间/日期字段 */
function dosDateTime(date) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date()
  const year = Math.max(1980, d.getFullYear())
  const time = ((d.getHours() & 0x1f) << 11) | ((d.getMinutes() & 0x3f) << 5) | ((d.getSeconds() / 2) & 0x1f)
  const day = (((year - 1980) & 0x7f) << 9) | (((d.getMonth() + 1) & 0x0f) << 5) | (d.getDate() & 0x1f)
  return { time, day }
}

/** 规范化条目名：统一正斜杠、去掉前导斜杠、`.` / `..` 段与盘符段 */
export function safeEntryName(name) {
  const parts = String(name == null ? '' : name)
    .replace(/\\/g, '/')
    .split('/')
    .filter((part) => part && part !== '.' && part !== '..' && !/^[A-Za-z]:$/.test(part))
  return parts.join('/')
}

/**
 * 打包一组文件。
 * @param {Array<{name:string,data:Buffer|string}>} entries
 * @param {{date?:Date}} [options]
 * @returns {Buffer} 完整 zip 内容
 */
export function createZip(entries, options = {}) {
  const { time, day } = dosDateTime(options.date)
  const locals = []
  const centrals = []
  const seen = new Set()
  let offset = 0

  for (const entry of entries || []) {
    const name = safeEntryName(entry && entry.name)
    if (!name) continue
    if (seen.has(name)) throw new Error(`zip 条目重复：${name}`)
    seen.add(name)
    const data = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(String(entry.data == null ? '' : entry.data), 'utf8')
    const nameBuf = Buffer.from(name, 'utf8')
    const crc = crc32(data)

    const local = Buffer.alloc(30 + nameBuf.length)
    local.writeUInt32LE(SIG_LOCAL, 0)
    local.writeUInt16LE(VERSION, 4)
    local.writeUInt16LE(FLAG_UTF8, 6)
    local.writeUInt16LE(0, 8) // store
    local.writeUInt16LE(time, 10)
    local.writeUInt16LE(day, 12)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(nameBuf.length, 26)
    local.writeUInt16LE(0, 28)
    nameBuf.copy(local, 30)
    locals.push(local, data)

    const central = Buffer.alloc(46 + nameBuf.length)
    central.writeUInt32LE(SIG_CENTRAL, 0)
    central.writeUInt16LE(VERSION, 4)
    central.writeUInt16LE(VERSION, 6)
    central.writeUInt16LE(FLAG_UTF8, 8)
    central.writeUInt16LE(0, 10)
    central.writeUInt16LE(time, 12)
    central.writeUInt16LE(day, 14)
    central.writeUInt32LE(crc, 16)
    central.writeUInt32LE(data.length, 20)
    central.writeUInt32LE(data.length, 24)
    central.writeUInt16LE(nameBuf.length, 28)
    central.writeUInt16LE(0, 30) // extra
    central.writeUInt16LE(0, 32) // comment
    central.writeUInt16LE(0, 34) // disk
    central.writeUInt16LE(0, 36) // internal attrs
    central.writeUInt32LE(0, 38) // external attrs
    central.writeUInt32LE(offset, 42)
    nameBuf.copy(central, 46)
    centrals.push(central)

    offset += local.length + data.length
  }

  const centralSize = centrals.reduce((sum, buf) => sum + buf.length, 0)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(SIG_EOCD, 0)
  eocd.writeUInt16LE(0, 4)
  eocd.writeUInt16LE(0, 6)
  eocd.writeUInt16LE(centrals.length, 8)
  eocd.writeUInt16LE(centrals.length, 10)
  eocd.writeUInt32LE(centralSize, 12)
  eocd.writeUInt32LE(offset, 16)
  eocd.writeUInt16LE(0, 20)

  return Buffer.concat([...locals, ...centrals, eocd])
}

/**
 * 读回 zip 的条目名（仅解析中央目录，供自检与测试使用）。
 * @param {Buffer} buffer
 * @returns {string[]}
 */
export function listZipEntries(buffer) {
  const names = []
  let index = 0
  while (index >= 0 && index + 4 <= buffer.length) {
    const signature = buffer.readUInt32LE(index)
    if (signature !== SIG_CENTRAL) {
      index += 1
      continue
    }
    if (index + 46 > buffer.length) break
    const nameLen = buffer.readUInt16LE(index + 28)
    const extraLen = buffer.readUInt16LE(index + 30)
    const commentLen = buffer.readUInt16LE(index + 32)
    if (index + 46 + nameLen + extraLen + commentLen > buffer.length) break
    names.push(buffer.slice(index + 46, index + 46 + nameLen).toString('utf8'))
    index += 46 + nameLen + extraLen + commentLen
  }
  return names
}
