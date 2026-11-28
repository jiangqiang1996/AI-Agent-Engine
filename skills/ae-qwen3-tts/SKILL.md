---
name: ae-qwen3-tts
description: 当用户要把文字转成语音/音频、生成旁白或配音、克隆音色、设计音色，或提到 TTS、文字转音频、文字转语音、语音合成、配音、朗读音频、克隆声音、设计音色、量化、int8/int4、输出音频文件、text to speech、voice clone、voice design、quantization 时使用。Use when the user needs to turn text into speech or audio, generate narration/voice-over, clone a voice, design a voice timbre, or export audio files.
license: GPL-3.0-or-later
compatibility: 需要 Python 3.9+（运行本技能脚本）与首次运行的网络访问（ModelScope/HuggingFace 下载模型）。依赖 qwen-tts / torch / soundfile / modelscope / huggingface_hub，由 scripts/install.py 按需安装（非 npm 依赖）。推荐 NVIDIA GPU：检测到可用 GPU 时禁止 CPU 运行。ffmpeg 仅在参考音频为 m4a/aac 等格式时需要。量化是可选能力：torchao（CPU/GPU，int8/int4）、bitsandbytes（仅 CUDA）、optimum-quanto（CPU/GPU）、HQQ（CPU/GPU），由 scripts/install.py --quant 安装。
metadata:
  version: "1.0.0"
  ae-group: 音频与多媒体
  author: ae-skills
---

# ae-qwen3-tts — 文字转音频（语音合成）

通过本技能目录下的 `scripts/tts.py` 把文字合成为音频文件（Windows / Linux / macOS 通用）。

- **执行位置**：以下 `python scripts/...` 命令均在**技能目录**（含 `scripts/` 的那一层）下执行。
- 完整参数表、Python API、可选依赖（flash-attn / SoX）、模型注册表见 [references/REFERENCE.md](references/REFERENCE.md)（按需读取）。

## 何时使用

- 用户要把文本变成音频：配音、旁白、朗读、有声内容。
- 用户要克隆某个人的声音（提供参考音频）或用自然语言设计一个新音色。
- 用户要批量生成语音（逐行脚本 → 多个音频文件）。
- 用户要 wav / flac / ogg / mp3 等格式的音频文件，或需要固定种子复现同一段语音。
- 用户要在有限内存/显存上用 int8 / int4 量化跑 TTS，或想比较不同量化后端的音质与速度。
- 关键词命中：TTS、文字转音频、文字转语音、语音合成、生成配音、朗读音频、克隆声音、设计音色、输出音频文件、text to speech, voice clone, voice design。

## 何时不使用

- 把音频**转成文字**（语音识别、听写）→ 属于语音识别范畴。
- 音乐伴奏、音效、混音、母带处理 → 属于音频后期制作范畴。
- 视频剪辑、字幕时间轴对齐 → 属于视频处理范畴。
- 大规模商业配音流水线（多角色、多语言批量交付）→ 先与用户确认本技能的单机单卡能力是否够用。

## 第 0 步：环境准备

```bash
python scripts/check_gpu.py                        # GPU/PyTorch/flash-attn/模型就绪状态
python scripts/tts.py --capabilities               # 查看 1.7B 能力（加 --model-name 0.6b 看轻量档）
python scripts/install.py                          # 安装依赖: auto=有 N 卡装 CUDA 版 PyTorch
python scripts/install.py --cuda cu128             # 指定 cu126/cu128/cu129/cpu；--dry-run 仅打印
python scripts/install.py --quant torchao          # 可选量化后端: torchao/bitsandbytes/quanto/all
python scripts/check_gpu.py                        # 装完复查
```

- 依赖装在**当前 Python 环境**里（`pip install -r scripts/requirements.txt` 的等价物），不写进项目代码。
- 首次运行会**自动下载所选版本的模型**（ModelScope 优先，HuggingFace 回退）到技能目录 `models/`：1.7B 约 4.2–4.5GB/模型，0.6B 约 2.5GB；之后离线可用。
- 退出码：`0` 成功；`2` **参数错误或设备策略违规**（argparse 校验失败，如缺 `--ref-audio`、非法 `--dtype`；检测到 GPU 却指定 `--device cpu`）；`1` **运行错误**（`-f` 文件为空、模型加载或生成失败、输出文件已存在拒绝覆盖等）。

**设备策略（强制，勿绕过）**：

- `--device auto`：有可用 GPU 时自动选空闲显存最大的一块；仅当无 GPU 或 PyTorch 不支持 CUDA 时用 CPU。
- 检测到可用 GPU 时显式 `--device cpu` 直接报错（退出码 2）；GPU 加载失败不静默回退 CPU。
- `--dtype auto`：GPU→bfloat16（不支持 bf16 的卡→float16），CPU→float32。
- 有 NVIDIA 显卡但 PyTorch 为 CPU 版（版本号带 `+cpu`）→ `python scripts/install.py --cuda auto` 修复。

## 模式决策

| 用户意图 | 模式 | 必需参数 |
|---|---|---|
| 用预置音色朗读（可带情感/风格） | `custom_voice`（默认） | `-s` 音色；`-i` 情感指令可选（1.7B 专属；0.6B 会报错） |
| 用自然语言描述想要的音色 | `voice_design` | `-i` 音色描述（仅 1.7B；0.6B 会报错） |
| 提供参考音频克隆声音 | `voice_clone` | `--ref-audio`；`--ref-text` 参考音频文本（或 `--xvec-only` 仅取声纹，可省 ref-text） |

拿不准用户想要哪种模式时，先问一句再动手；用户明确给了参考音频就用 `voice_clone`，明确描述了音色长相就用 `voice_design`，其余走 `custom_voice`。

## 首次使用：选择并持久化模型版本

**不得静默选择模型版本。** 首次使用前先检查 `ae.jsonc` 的 `ae-qwen3-tts.modelVersion`：

- 已配置：直接使用，后续一直沿用。
- 未配置：**必须先询问用户**选择下表中的版本，然后把选择写入 `ae.jsonc`，再继续生成。

```jsonc
{
  "ae-qwen3-tts": {
    "modelVersion": "1.7b-fp32"
  }
}
```

| modelVersion | 模型 / 精度 | 说明 |
|---|---|---|
| `1.7b-fp32` | 1.7B / float32 | CPU 质量优先；约 8.3GB 权重 + 运行时 |
| `1.7b-bf16` | 1.7B / bfloat16 | 半精度，省内存；CPU 上可能更慢 |
| `1.7b-auto` | 1.7B / auto | GPU bf16、CPU float32 |
| `0.6b-fp32` | 0.6B / float32 | 轻量档；不暴露 1.7B 专属特性 |
| `0.6b-bf16` | 0.6B / bfloat16 | 轻量半精度 |
| `0.6b-auto` | 0.6B / auto | 轻量自动精度 |

- 当前项目已选择 `1.7b-fp32`；其它环境首次使用时必须按上面流程询问并写入。
- 未配置且未显式给 `--model-version` / `--model-name` / `--dtype` 时，CLI 会以退出码 2 报错并列出选项，不会偷偷用默认值。
- `--model-version` 是本次一次性覆盖；要长期使用，写入 `ae.jsonc`。
- `--model-name` / `--dtype` 是一次性高级覆盖，不改变已持久化的 `modelVersion`。

> 当前 PyTorch 后端支持 fp32 / bf16 / fp16（fp16 仅 GPU）；INT8 / INT4 通过 `quantization` 选项接入（见「量化」），GGUF / LiteRT / ONNX 等独立运行时不在本技能接入范围。量化不写进 `modelVersion`，两者独立配置。

## 1.7B 能力与轻量档

1.7B 比 0.6B 多暴露：

- `custom_voice` 的 `-i/--instruct`：情感、语速、风格控制。
- `voice_design` 模式：自然语言描述音色。
- `--instruct-file`：逐行 instruct / 音色描述，和文本行数一一对应，适合批量不同情绪。
- `--speaker-file` / `--language-file` / `--ref-audio-file` / `--ref-text-file`：批量逐行指定音色、语言、参考音频和参考文本。

**轻量/低精度档 = `--model-name 0.6b`**：只保留预置音色、语音克隆和流式/非流式生成；`-i`、`voice_design`、`--instruct-file` 会直接报错，不会静默忽略。
注意：`--dtype bfloat16/float16` 只是数值精度，不改变模型档位；1.7B 用 bf16 仍然保留 1.7B 特性。

```bash
python scripts/tts.py --capabilities                 # 查看当前配置版本的能力
python scripts/tts.py --model-name 0.6b --capabilities
```

## 量化（可选）

量化与 `modelVersion` **正交**：`modelVersion` 决定模型规模与基线精度，`quantization` 决定加载时是否把线性层换成低比特权重。默认 `none`（不量化）。

| 量化方式 | 后端 | 设备 | 精度 | 说明 |
|---|---|---|---|---|
| `none` | - | CPU/GPU | 任意 | 原生权重 |
| `torchao-int8-weight-only` | torchao | CPU/GPU | float32/bfloat16 | 权重 int8，激活原精度；通用首选 |
| `torchao-int8-dynamic` | torchao | CPU/GPU | float32 | 权重+激活动态 int8；最省内存，CPU 解码更慢 |
| `torchao-int4-weight-only` | torchao | 仅 CUDA | bfloat16 | 体积最小；CPU 需要未随技能分发的 mslk 内核 |
| `bnb-8bit` / `bnb-4bit` | bitsandbytes | 仅 CUDA | bfloat16/float16 | 显存最省，需 NVIDIA GPU |
| `quanto-int8` | optimum-quanto | CPU/GPU | float32/bfloat16 | 权重 int8、激活浮点 |
| `hqq-int4` | HQQ | CPU/GPU | float32 | 无校准数据；加载时量化较慢（约 1 分钟/模型） |

```bash
python scripts/install.py --quant torchao            # 安装量化后端（或 pip install torchao）
python scripts/tts.py --list-quantizations           # 查看全部量化方式、限制与安装状态
python scripts/tts.py "你好" --quantization torchao-int8-weight-only -o int8.wav
python scripts/tts.py "你好" --model-version 0.6b-fp32 --quantization quanto-int8
```

- 约束在**模型下载前**校验：后端缺失 / 设备不支持 / 精度不匹配都会以退出码 2 报错，不会静默降级成未量化。
- 未显式指定 `--dtype` 时，量化后端要求更严格的精度会自动校正（如 int4→bfloat16）并打印提示；显式指定的冲突精度会直接报错。
- 量化只作用于 talker 与 code predictor；语音分词器（codec）保持原精度，避免音质受损。
- 量化会带来精度损失与速度差异：int8 通常省内存但 CPU 解码可能更慢；对音质敏感时先用一小段文本试听，再决定是否长期使用。
- GGUF / LiteRT / ONNX 属于独立运行时，不在本技能接入范围。

## 音色（custom_voice）

| 音色 | 描述 | 原生语言 |
|------|------|----------|
| Vivian | 明亮、略带棱角的年轻女声 | Chinese |
| Serena | 温暖、柔和的年轻女声 | Chinese |
| Uncle_Fu | 低沉醇厚的成熟男声 | Chinese |
| Dylan | 清晰自然的北京男声 | Chinese (Beijing) |
| Eric | 略带沙哑的成都男声（**默认**，输出川渝口音） | Chinese (Sichuan) |
| Ryan | 节奏感强的活力男声 | English |
| Aiden | 阳光清晰的美式男声 | English |
| Ono_Anna | 轻快灵动的日式女声 | Japanese |
| Sohee | 温暖情感丰富的韩式女声 | Korean |

`python scripts/tts.py --list-speakers` / `--list-languages` 可列出音色与语言。

## 常用示例

```bash
# 预置音色 + 情感指令
python scripts/tts.py "Hello" -s Ryan -l English -i "Very happy" -o hello.wav

# 音色设计（自动 1.7b）
python scripts/tts.py "你好" -m voice_design -i "带四川成都口音的年轻女声" -o designed.wav

# 语音克隆
python scripts/tts.py "你好" -m voice_clone --ref-audio ref.wav --ref-text "参考文本" -o cloned.wav

# 批量（-f 文件每行一条）
python scripts/tts.py -f script.txt -o output_dir/ -s Serena            # 目录 → 000.wav…
python scripts/tts.py -f script.txt -o "out/chapter-{i}.wav" -s Serena  # 模板 → chapter-000.wav…
python scripts/tts.py -f script.txt -o out/speech.wav -s Serena         # 前缀 → speech-000.wav…

# 1.7B 批量：逐行情绪/音色/语言（1.7B 专属）
python scripts/tts.py -f script.txt --instruct-file instructions.txt -o out/
python scripts/tts.py -f script.txt --speaker-file speakers.txt --language-file languages.txt -o out/

# 批量克隆：逐行参考音频 / 参考文本
python scripts/tts.py -f script.txt -m voice_clone \
  --ref-audio-file refs.txt --ref-text-file ref_texts.txt -o out/

# 可复现/确定性
python scripts/tts.py "文本" --seed 42            # 固定采样序列（同机同线程数下逐字节一致）
python scripts/tts.py "文本" --no-sample          # 关闭采样，两次输出一致

# 覆盖既有输出（默认拒绝覆盖；确认后再加 --overwrite）
python scripts/tts.py "文本" -o out.wav --overwrite

# 运行时配置（版本由 ae.jsonc.modelVersion 决定；--model-name 0.6b 是一次性轻量覆盖）
python scripts/tts.py "文本" --model-name 0.6b --device cuda:0 --dtype bfloat16 --attn-impl sdpa
```

## 输出路径语义（-o）

- 单条：文件路径；无扩展名自动补 `.wav`；音频格式跟随扩展名（wav/flac/ogg/mp3 等）；父目录自动创建。
- 批量三形态：目录 / 含 `{i}` 的模板 / 音频扩展名前缀（见上例）。
- **不传 `-o` 时**写到默认产物目录 `ae/qwen3-tts/output.wav`。
- **默认不覆盖既有文件**：目标文件已存在时报错退出（退出码 1）并点名冲突文件；确认可覆盖时加 `--overwrite`（批量模式会覆盖目录内同名文件）。

## 参考音频语义（voice_clone）

- 本地文件先用 soundfile 探测：wav/flac/ogg/mp3 等直接使用。
- soundfile 解码失败的容器（m4a/aac/mp4/微信语音等）自动调用 ffmpeg 转 24kHz 单声道 wav（按源路径+大小+修改时间哈希缓存在系统临时目录）；未安装 ffmpeg 时报错退出。
- URL / base64 原样透传给底层库；带扩展名的本地路径不存在时快速失败。
- 用户想克隆自己的声音但尚无录音素材时，让其朗读下面这段文本录音（即为最佳参考音频）：

  > 大家好，我是小张。今天天气不错，阳光正好，微风轻轻吹过窗台。我平时喜欢跑步、读书，偶尔也看看电影。周末常和家人去公园散步，聊聊最近发生的事。现在人工智能发展得真快，语音合成听起来特别自然，你说神奇不神奇？希望这段录音能帮上忙，谢谢大家！

## 配置

配置统一从 `ae.jsonc` 读取，本技能只读自己的顶层 key `ae-qwen3-tts`（与其它技能互不干扰）。

在项目根目录建 `ae.jsonc`（或放到用户主目录 `~/.ae.jsonc`），只写这一个 key：

```jsonc
{
  "ae-qwen3-tts": {
    "modelRoot": "",
    "outputDir": "",
    "modelVersion": "1.7b-fp32",
    "device": "auto",
    "dtype": "auto",
    "attnImpl": "auto",
    "quantization": "none"
  }
}
```

| 字段 | 说明 | 默认值 |
|------|------|--------|
| `modelRoot` | 模型根目录（空=技能目录 `models/`） | `<技能目录>/models/` |
| `outputDir` | 默认输出目录（空=产物目录 `ae/qwen3-tts/`） | `ae/qwen3-tts/` |
| `modelVersion` | 持久化模型版本；未配置时必须先询问用户 | 无（必须选择） |
| `device` | 默认设备（`auto` / `cuda:N` / `cpu`） | `auto` |
| `dtype` | 一次性/高级精度覆盖（不改变 `modelVersion`） | 由 `modelVersion` 决定 |
| `attnImpl` | 默认注意力实现（`auto` / `sdpa` / `flash_attention_2` / `eager` / `flex_attention`） | `auto` |
| `quantization` | 可选量化后端；与 `modelVersion` 正交 | `none` |

**配置文件查找顺序**（先命中先用）：环境变量 `AE_CONFIG` 指向的文件 → `<cwd>/ae.jsonc` → 从 `<cwd>` 逐级向上查找 → `~/.ae.jsonc`。

**优先级**：命令行参数 > 环境变量 > `ae.jsonc` > 内置默认值。
环境变量覆盖：`AE_QWEN3_TTS_MODEL_ROOT`、`AE_QWEN3_TTS_OUTPUT_DIR`、`AE_QWEN3_TTS_MODEL_VERSION`、`AE_QWEN3_TTS_DEVICE`、`AE_QWEN3_TTS_DTYPE`、`AE_QWEN3_TTS_ATTN_IMPL`、`AE_QWEN3_TTS_QUANTIZATION`。

## 产物与日志

| 类别 | 路径 | 内容 |
|------|------|------|
| 音频产物 | `ae/qwen3-tts/`（默认 `output.wav`；批量按 `-o` 指定） | 合成的音频文件 |
| 生成记录 | `ae/qwen3-tts/runs/<时间戳>.json` | 模式、模型、音色、语言、种子、输出文件列表 |
| 临时产物 | `ae/qwen3-tts/tmp/` | 自测与中间文件 |
| 日志 | `ae/logs/qwen3-tts/` | 手动重定向标准输出时放这里 |
| 模型缓存 | `<技能目录>/models/`（可用 `modelRoot` 覆盖） | 下载的模型权重（GB 级） |

- 这些目录都在**当前工作目录**下（模型缓存除外），随项目走；不要写进其它技能的产物目录。
- 音频是交付物，默认落在 `ae/qwen3-tts/`；用户指定了别的 `-o` 路径就按用户的来。

## 安全边界

- **不覆盖用户文件**：`-o` 指向已存在的文件时**默认拒绝写入**并报错（点名冲突文件，退出码 1）；批量输出先检查目录内全部同名文件，冲突时一个都不写。确认可覆盖再加 `--overwrite`。
- **不擅自上传**：参考音频、克隆素材只在本机处理，不外传。
- **不静默回退**：GPU 加载失败要报错，不要偷偷改成 CPU 跑（慢十倍还可能超时）。
- **大文件下载前提醒**：模型数 GB，先告知用户体积与耗时再开始下载。
- **不改动目标项目代码**：本技能只在 `ae/` 产物目录与技能自身目录内写文件。

## 完成标准

- 音频文件已生成并回报了**实际路径**（不是"已生成"这种空话）。
- 用了与用户意图匹配的模式与音色（预置音色 / 音色设计 / 克隆）。
- 参考音频场景：明确告知用户参考音频是什么、是否做了格式转换。
- 退出码为 0；非 0 时给出中文原因与下一步（对照「故障排查」）。
- 产物落在 `ae/qwen3-tts/`，生成记录已写入并回报。

## 故障排查

| 现象 | 常见原因 | 处理 |
|---|---|---|
| `ModuleNotFoundError: qwen_tts` | 依赖没装 | `python scripts/install.py` |
| 退出码 2 + "检测到可用 GPU" | 显式指定了 `--device cpu` | 去掉该参数用 `--device auto` |
| 退出码 2 + argparse 用法报错 | 参数缺失或取值非法（如缺 `--ref-audio`、`--dtype` 非法） | 按用法补齐/改正参数 |
| "PyTorch 不支持 CUDA"（仅警告，仍会跑 CPU） | 装的是 CPU 版 torch | `python scripts/install.py --cuda auto` 装 CUDA 版 |
| 退出码 1 + "输出文件已存在，拒绝覆盖" | 目标文件已存在（默认保护用户文件） | 换个 `-o`，或确认后加 `--overwrite` |
| "soundfile 无法解码" | m4a/aac 容器 | 装 ffmpeg，或先转成 wav |
| 模型下载失败 | 网络不通 / 镜像限流 | 检查网络；ModelScope 与 HuggingFace 换手重试 |
| 退出码 2 + "量化不可用" | 量化后端未安装 / 设备或精度不匹配 | `python scripts/install.py --quant <后端>`；按提示改 `--device` 或 `--dtype` |
| int4 在 CPU 报 mslk 缺失 | torchao CPU int4 需要额外内核 | 用 `torchao-int8-weight-only`，或换到 CUDA |
| 量化后音质下降 | 低比特权重误差 | 改用 int8、`quanto-int8` 或 `none`；先小段试听 |
| 显存不足（OOM） | 1.7B + 长文本 | 换 0.6B 模型、拆短文本、降低 `--max-new-tokens` |
| 生成很慢 | 落到 CPU 跑了 | `python scripts/check_gpu.py` 看 GPU 与 torch 构建 |

## 自测

```bash
python tests/test_tts.py --fast       # 秒级：静态编译 + CLI 退出码 + 设备策略 + 量化/参数/默认音色/参考音频转换单元
python tests/test_tts.py              # 全量：+ GPU 三模式端到端与量化端到端（缺失模型自动下载，约 10-25 分钟）
python tests/test_tts.py --gpu-only   # 仅端到端（三模式 + torchao int8；无 GPU 时 GPU 用例 SKIP）
python tests/test_tts.py --keep       # 保留测试产物 ae/qwen3-tts/tmp/selftest/（默认清理）
```

结果三态 PASS/FAIL/SKIP（无 GPU 或前置依赖缺失时 SKIP）；退出码 0=全部通过、1=存在 FAIL。
