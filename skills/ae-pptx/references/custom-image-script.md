# 自定义图片脚本接入指南

当内置的 HTTP 产线覆盖不了你的图片服务（自有模型、内网网关、非 OpenAI 协议、
需要预处理/后处理、异步任务轮询等）时，可以写一个脚本接入本技能。

脚本是一个**独立的可执行程序**：本技能把请求 JSON 写到它的 stdin，
从它的 stdout 读结果 JSON，图片由脚本自己写到请求里的 `out` 路径。

---

## 一、适用场景

| 场景 | 是否适合用脚本 |
|------|---------------|
| 自有图片模型、公司内网推理服务 | 适合 |
| 需要先压缩/裁切参考图、再调用接口 | 适合 |
| 接口是异步任务（提交 → 轮询 → 下载） | 适合 |
| 响应格式特殊、需要自定义解析 | 适合 |
| 标准 OpenAI 兼容接口 | 优先用 `imageModel` 的 `provider` 配置，不必写脚本 |

---

## 二、契约

### 2.1 能力探测

本技能会先执行脚本并传入：

```json
{ "action": "capabilities" }
```

脚本必须在 stdout 返回：

```json
{ "ok": true, "modes": ["text-to-image", "image-to-image", "image-edit"] }
```

- `modes` 只能包含这三个值；未知值会被忽略。
- 只声明真正支持的模式：声明了却调用失败，本技能会自动降级到其它方式。
- 返回空数组、非零退出码、超时或非法 JSON，都会被当作「脚本不可用」并自动降级。

### 2.2 生成请求

```jsonc
{
  "action": "generate",
  "mode": "text-to-image",        // text-to-image | image-to-image | image-edit
  "prompt": "最终提示词",          // 已合并 style / negativePrompt
  "out": "D:/work/ae/pptx/assets/cover.png",  // 绝对路径，必须写到这里
  "input": ["D:/work/ref.png"],   // 参考图 / 原图，仅 image-to-image / image-edit
  "mask": "D:/work/mask.png",     // 仅 image-edit
  "size": "1536x1024",            // 可选：本技能按版面算好的尺寸
  "aspect": "16:9",               // 可选：宽高比
  "quality": "high",             // 可选
  "style": "极简编辑风",          // 可选：已并入 prompt，供接口有独立字段时使用
  "negativePrompt": "模糊"       // 可选：已并入 prompt
}
```

要点：

- `out` 是**绝对路径**，父目录可能不存在，脚本要自己 `mkdir -p`。
- `input` / `mask` 也是绝对路径；`mask` 只在 `image-edit` 下出现。
- `prompt` 已经包含风格与反向提示词；若接口有独立的 `style` / `negative_prompt`
  字段，可以再用 `style` / `negativePrompt` 原值，不要重复拼接。
- `size` / `aspect` 可能为空，脚本要给接口一个合理默认值。

### 2.3 生成响应

成功时 stdout 返回一个 JSON 对象：

```json
{ "ok": true, "out": "D:/work/ae/pptx/assets/cover.png", "mimeType": "image/png" }
```

| 字段 | 必填 | 说明 |
|------|------|------|
| `ok` | 是 | `true` 表示成功；`false` 或缺失会被当作失败 |
| `out` | 否 | 实际输出路径；缺省用请求里的 `out` |
| `mimeType` | 否 | 图片 MIME；缺省按扩展名推断 |
| `error` | 否 | `ok: false` 时的人类可读原因 |

失败时：

- 用**非零退出码**结束，错误信息写到 **stderr**；
- 或者返回 `{ "ok": false, "error": "..." }`。

本技能会读取错误信息并继续尝试其它产线，不会中断整份 PPT。

---

## 三、从外部接口文档映射到脚本

拿到一份图片接口文档后，按下列顺序拆解：

| 文档里的概念 | 脚本里的位置 | 处理方式 |
|-------------|-------------|---------|
| 服务地址 / 中转地址 | 常量 | 从环境变量读，例如 `MY_IMAGE_BASE_URL` |
| 认证方式（Bearer / 自定义头 / 签名） | 请求头 | 密钥从环境变量读，绝不写死 |
| 文生图端点 | `callApi` | `mode === "text-to-image"` |
| 图生图端点 | `callApi` | `mode === "image-to-image"`，传 `input` |
| 局部编辑端点 | `callApi` | `mode === "image-edit"`，传 `input` + `mask` |
| 参考图字段（base64 / multipart / URL） | 请求体 | 读文件后按文档要求的编码方式传 |
| 尺寸 / 宽高比参数 | 请求体 | 按接口支持集换算；不支持时吸附到最接近值 |
| 响应图片字段（b64 / url / data-uri） | `extractImage` | 三种形态都要处理，URL 要下载 |
| 异步任务（task id / 状态） | 轮询逻辑 | 轮询直到完成或超时，失败要给出明确原因 |
| 限流 / 重试 | 请求封装 | 只对幂等请求重试，指数退避 |

推荐步骤：

1. **先列端点**：文档里有几个图片端点，各自对应哪个模式。
2. **再定认证**：密钥用哪个环境变量，请求头怎么拼。
3. **再映射参数**：提示词、尺寸、参考图、mask 分别放到哪些字段。
4. **最后解析响应**：图片在哪里，是 base64 还是 URL，格式是什么。
5. **只声明真正支持的模式**，不要为了「看起来完整」虚报。

---

## 四、模板：Node.js 最小实现

保存为 `my-image.mjs`，把 `callApi` / `extractImage` 换成你的接口逻辑即可。

```js
#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const API_BASE = (process.env.MY_IMAGE_BASE_URL || 'https://api.example.com/v1').replace(/\/+$/, '')
const API_KEY = process.env.MY_IMAGE_API_KEY || ''
const MODES = ['text-to-image', 'image-to-image']

function log(message) {
  process.stderr.write('[my-image] ' + message + '\n')
}

function fail(message) {
  log(message)
  process.exit(1)
}

function readStdin() {
  return new Promise((resolve, reject) => {
    let data = ''
    process.stdin.setEncoding('utf8')
    process.stdin.on('data', (chunk) => { data += chunk })
    process.stdin.on('end', () => resolve(data))
    process.stdin.on('error', reject)
  })
}

async function callApi(request) {
  if (!API_KEY) {
    fail('环境变量 MY_IMAGE_API_KEY 未设置')
  }
  const body = {
    prompt: request.prompt,
    size: request.size || '1024x1024',
    n: 1,
  }
  if (request.aspect) {
    body.aspect_ratio = request.aspect
  }
  if (Array.isArray(request.input) && request.input.length > 0) {
    body.reference_images = request.input.map((file) => readFileSync(file).toString('base64'))
  }
  if (request.mode === 'image-edit' && request.mask) {
    body.mask = readFileSync(request.mask).toString('base64')
  }

  const response = await fetch(API_BASE + '/images/generate', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + API_KEY,
    },
    body: JSON.stringify(body),
  })
  const text = await response.text()
  if (!response.ok) {
    fail('接口返回 HTTP ' + response.status + '：' + text.slice(0, 400))
  }
  try {
    return JSON.parse(text)
  } catch {
    fail('接口响应不是合法 JSON：' + text.slice(0, 200))
  }
}

async function extractImage(payload) {
  const item = payload?.data?.[0]
  const value = item?.b64_json || item?.url || payload?.image
  if (!value) {
    fail('响应里没有找到图片字段')
  }
  if (/^https?:\/\//i.test(value)) {
    const response = await fetch(value)
    if (!response.ok) {
      fail('下载图片失败：HTTP ' + response.status)
    }
    return {
      buffer: Buffer.from(await response.arrayBuffer()),
      mimeType: response.headers.get('content-type') || 'image/png',
    }
  }
  const base64 = value.replace(/^data:[^;]+;base64,/, '')
  return { buffer: Buffer.from(base64, 'base64'), mimeType: item?.mime_type || 'image/png' }
}

async function main() {
  const request = JSON.parse((await readStdin()) || '{}')

  if (request.action === 'capabilities') {
    process.stdout.write(JSON.stringify({ ok: true, modes: MODES }))
    return
  }
  if (request.action !== 'generate') {
    fail('未知 action：' + request.action)
  }
  if (!request.out) {
    fail('缺少 out 路径')
  }
  if (!MODES.includes(request.mode)) {
    fail('不支持的模式：' + request.mode)
  }

  const payload = await callApi(request)
  const { buffer, mimeType } = await extractImage(payload)
  mkdirSync(dirname(request.out), { recursive: true })
  writeFileSync(request.out, buffer)
  process.stdout.write(JSON.stringify({ ok: true, out: request.out, mimeType }))
}

main().catch((error) => fail(error.message))
```

---

## 五、模板：Python 最小实现

保存为 `my_image.py`（运行需要目标环境有 `python`）。

```python
#!/usr/bin/env python3
import base64
import json
import os
import sys
import urllib.request

API_BASE = os.environ.get("MY_IMAGE_BASE_URL", "https://api.example.com/v1").rstrip("/")
API_KEY = os.environ.get("MY_IMAGE_API_KEY", "")
MODES = ["text-to-image"]


def fail(message):
    print("[my-image] " + message, file=sys.stderr)
    sys.exit(1)


def call_api(request):
    if not API_KEY:
        fail("环境变量 MY_IMAGE_API_KEY 未设置")
    body = {
        "prompt": request["prompt"],
        "size": request.get("size") or "1024x1024",
    }
    http_request = urllib.request.Request(
        API_BASE + "/images/generate",
        data=json.dumps(body).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": "Bearer " + API_KEY,
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(http_request, timeout=120) as response:
            return json.loads(response.read().decode("utf-8"))
    except Exception as error:
        fail("接口调用失败：" + str(error))


def main():
    request = json.loads(sys.stdin.read() or "{}")

    if request.get("action") == "capabilities":
        print(json.dumps({"ok": True, "modes": MODES}))
        return
    if request.get("action") != "generate":
        fail("未知 action：" + str(request.get("action")))

    out = request.get("out")
    if not out:
        fail("缺少 out 路径")

    payload = call_api(request)
    image = payload["data"][0]["b64_json"]
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "wb") as handle:
        handle.write(base64.b64decode(image))
    print(json.dumps({"ok": True, "out": out, "mimeType": "image/png"}))


if __name__ == "__main__":
    main()
```

---

## 六、配置

脚本路径**相对 `ae.jsonc` 所在目录**解析，也可以写绝对路径：

```jsonc
{
  "ae-pptx": {
    "imageModel": {
      "script": "./scripts/my-image.mjs",
      "scriptArgs": [],
      "timeoutSec": 300
    }
  }
}
```

- `scriptArgs` 会追加到命令行（脚本路径之后）。
- `timeoutSec` 同时约束探测与生成；超时后脚本进程会被终止。
- 可选：保留 `provider` / `baseUrl` / `model` / `apiKeyEnv`，这样脚本失败时还能自动降级到 HTTP 模型。
- 可选：`modes` 显式声明能力，跳过 `capabilities` 探测。

运行方式按扩展名推断：

| 扩展名 | 运行方式 |
|--------|---------|
| `.mjs` / `.js` / `.cjs` | `node <script>` |
| `.py` | `python <script>`（Windows）/ `python3 <script>`（其它平台） |
| 其它 | 直接执行（需要有可执行权限 / shebang） |

---

## 七、自测清单

在项目根目录执行：

```bash
# 1) 语法检查
node --check my-image.mjs

# 2) 能力探测：应列出你声明的模式
node <技能目录>/scripts/generate-image.mjs --check --json

# 3) 只看请求：不真正生成（仍会执行一次 capabilities 探测）
node <技能目录>/scripts/generate-image.mjs --prompt "一只橘猫" --dry-run --json

# 4) 文生图
node <技能目录>/scripts/generate-image.mjs --prompt "一只橘猫" --out ae/pptx/assets/cat.png

# 5) 图生图
node <技能目录>/scripts/generate-image.mjs --prompt "改成水彩" --input ae/pptx/assets/cat.png --out ae/pptx/assets/cat-watercolor.png

# 6) 图片编辑（需要带 alpha 通道的 mask）
node <技能目录>/scripts/generate-image.mjs --prompt "把背景改成深蓝" --input ae/pptx/assets/cat.png --mask ae/pptx/tmp/mask.png --out ae/pptx/assets/cat-edited.png

# 7) 失败降级：清空密钥后应自动降级而不是卡住
MY_IMAGE_API_KEY= node <技能目录>/scripts/generate-image.mjs --prompt "测试" --out ae/pptx/assets/fail-test.png
```

检查项：

- [ ] `--check` 列出了脚本声明的模式
- [ ] stdout 只有一个 JSON 对象，没有日志混入
- [ ] 图片确实写到了 `out`
- [ ] `image-to-image` / `image-edit` 能读到参考图与 mask
- [ ] 密钥缺失时给可读错误并自动降级
- [ ] 超时能被 `timeoutSec` 终止
- [ ] 脚本输出里不含密钥

---

## 八、常见错误

| 现象 | 原因 | 修复 |
|------|------|------|
| 脚本被当作不可用 | stdout 混了日志 / 非 JSON | 日志一律写 stderr，stdout 只输出结果 JSON |
| 提示「脚本不存在」 | `script` 路径不是相对 `ae.jsonc` | 改成相对 `ae.jsonc` 或绝对路径 |
| 生成成功但找不到图片 | 忘了写 `out` | 必须把图片写到请求里的 `out` 绝对路径 |
| `image-edit` 总是失败 | 接口不支持 mask | 能力里去掉 `image-edit`，或忽略 mask 按图生图处理 |
| 图片尺寸不对 | 接口静默回落尺寸 | 按接口支持集吸附；本技能会读取实际像素 |
| 任务一直不返回 | 异步接口没有轮询 | 提交后轮询任务状态，直到完成或超时 |
| 密钥出现在日志里 | 打印了请求头 / 配置 | 只打印字段名，永不打印密钥值 |

---

## 九、安全边界

- 只运行**可信**脚本：`script` 是配置里的可执行路径，本技能不会做沙箱隔离。
- 密钥只从环境变量读取；不要写进脚本、`ae.jsonc`（除非使用 `apiKey` 字段）或日志。
- 脚本只应写请求里的 `out` 路径，不要改动其它文件。
- 不要把参考图、mask 或生成结果上传到与任务无关的第三方地址。
