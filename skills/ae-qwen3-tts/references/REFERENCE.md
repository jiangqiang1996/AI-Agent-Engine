# Qwen3-TTS 完整参考

SKILL.md 的按需细节：完整参数表、Python API、可选依赖、模型注册表。
命令均在**技能目录**（含 `scripts/` 的那一层）下执行。

## 全部参数

生成参数留空 = 使用模型 `generate_config.json` 默认（无则用库默认：
`do_sample=True, temperature=0.9, top_k=50, top_p=1.0, repetition_penalty=1.05, subtalker_* 同上, max_new_tokens=2048`）。

| 参数 | 默认值 | 说明 |
|------|--------|------|
| `-m/--mode` | custom_voice | custom_voice / voice_design / voice_clone |
| `--model-version` | 来自 `ae.jsonc.modelVersion` | 一次性覆盖；未配置时 CLI 要求先询问用户并写入配置（不写回） |
| `--model-name` | 由 modelVersion 决定 | 一次性覆盖模型规模；0.6b 为轻量档，不暴露 1.7B 专属特性 |
| `--quantization` / `--quant` | `ae.jsonc.quantization`（缺省 none） | 可选量化后端，见「量化」；与 modelVersion 正交 |
| `--model-kwargs` | {} | JSON，额外传给 `from_pretrained`（禁含 device_map/dtype/attn_implementation/quantization_config/load_in_8bit/load_in_4bit） |
| `-s/--speaker` | Eric | 音色名称 |
| `--speaker-file` | - | 逐行音色名称，行数必须与文本一致（custom_voice） |
| `-l/--language` | Chinese（voice_clone 为 Auto） | 语言 |
| `--language-file` | - | 逐行语言标签，行数必须与文本一致 |
| `-i/--instruct` | "" | 情感/风格指令或音色描述（1.7B 专属） |
| `--instruct-file` | - | 逐行 instruct / 音色描述，行数必须与文本一致（1.7B 专属） |
| `--ref-audio` | - | 参考音频（本地文件/URL/base64，voice_clone 必填） |
| `--ref-text` | "" | 参考音频文本（voice_clone 必填，`--xvec-only` 时可省略） |
| `--ref-audio-file` | - | 逐行参考音频路径，行数必须与文本一致（批量克隆） |
| `--ref-text-file` | - | 逐行参考文本，行数必须与文本一致（批量克隆） |
| `--xvec-only` | false | 仅使用声纹向量 |
| `-o/--output` | `ae/qwen3-tts/output.wav` | 输出路径（单条→文件；批量→目录 / 含 `{i}` 模板 / 音频扩展名前缀） |
| `--overwrite` | false | 允许覆盖已存在的输出文件（默认拒绝覆盖并报错退出 1；批量模式会覆盖目录内同名文件） |
| `-f/--file` | - | 从文件读取文本（每行一条，批量） |
| `--max-new-tokens` | 库默认 2048 | 最大生成 codec token 数 |
| `--temperature` | 库默认 0.9 | 采样温度 |
| `--top-k` | 库默认 50 | top-k 采样 |
| `--top-p` | 库默认 1.0 | nucleus 采样 |
| `--repetition-penalty` | 库默认 1.05 | 重复惩罚 |
| `--eos-token-id` | 模型配置 | 提前终止 token id |
| `--no-sample` | - | do_sample=False 且 subtalker_dosample=False → 确定性输出 |
| `--subtalker-dosample` | 库默认开 | 子 talker 是否采样（12Hz tokenizer） |
| `--subtalker-temperature` | 库默认 0.9 | 子 talker 采样温度 |
| `--subtalker-top-k` | 库默认 50 | 子 talker top-k |
| `--subtalker-top-p` | 库默认 1.0 | 子 talker top-p |
| `--non-streaming` | auto | 非流式文本输入（auto=custom_voice/voice_design 开、voice_clone 关） |
| `--seed` | - | 随机种子（固定采样序列；同机同线程数下逐字节一致） |
| `--generation-kwargs` | {} | JSON，额外透传底层 `generate()`，覆盖同名项 |
| `--device` | auto | auto / cuda:N / cpu（有 GPU 时禁止 cpu） |
| `--dtype` | 由 modelVersion 决定 | 一次性精度覆盖：auto / bfloat16 / float16 / float32 |
| `--attn-impl` | auto | auto / sdpa / flash_attention_2 / eager / flex_attention |
| `--list-speakers` / `--list-languages` | - | 列出音色/语言后退出 |
| `--list-quantizations` | - | 列出量化方式、设备/精度限制与安装状态后退出 |
| `--capabilities` | - | 显示当前 `--model-name` 支持的特性、1.7B 专属项与当前量化方式 |

底层 `model.generate()` 实际消费的即上表所列键；其余 Transformers 生成参数（如 `num_beams`）不会被使用，仅经 `--generation-kwargs` 透传备用。`min_new_tokens` 由上游固定为 2，不开放。

### 首次使用与版本持久化

**没有配置时必须询问用户，不得静默选择。** 首次使用检查 `ae.jsonc`：

```jsonc
{
  "ae-qwen3-tts": {
    "modelVersion": "1.7b-fp32"
  }
}
```

可选值：

| modelVersion | 模型 / 精度 | 说明 |
|---|---|---|
| `1.7b-fp32` | 1.7B / float32 | CPU 质量优先；约 8.3GB 权重 + 运行时 |
| `1.7b-bf16` | 1.7B / bfloat16 | 半精度，省内存；CPU 上可能更慢 |
| `1.7b-auto` | 1.7B / auto | GPU bf16、CPU float32 |
| `0.6b-fp32` | 0.6B / float32 | 轻量档；不暴露 1.7B 专属特性 |
| `0.6b-bf16` | 0.6B / bfloat16 | 轻量半精度 |
| `0.6b-auto` | 0.6B / auto | 轻量自动精度 |

CLI 解析顺序：

1. `--model-version`（一次性覆盖）
2. `AE_QWEN3_TTS_MODEL_VERSION`
3. `ae.jsonc.modelVersion`
4. 都没有且未显式给 `--model-name`/`--dtype` → 退出码 2，列出选项并要求先询问用户

`--model-name` / `--dtype` 是一次性高级覆盖，不会写回 `ae.jsonc`；要长期使用请写 `modelVersion`。
当前 PyTorch 后端支持 fp32 / bf16 / fp16（fp16 仅 GPU）；INT8 / INT4 通过 `quantization` 选项接入，GGUF / LiteRT / ONNX 等独立运行时不在本技能接入范围。

### 量化

量化与 `modelVersion` 正交：`modelVersion` 决定规模与基线精度，`quantization` 决定是否把线性层换成低比特权重。配置字段 `quantization`，环境变量 `AE_QWEN3_TTS_QUANTIZATION`，CLI `--quantization`（别名 `--quant`）。

| 名称 | 后端 | 设备 | 精度 | 安装 |
|---|---|---|---|---|
| `none` | - | CPU/GPU | 任意 | - |
| `torchao-int8-weight-only` | torchao | CPU/GPU | float32 / bfloat16 | `pip install torchao` |
| `torchao-int8-dynamic` | torchao | CPU/GPU | float32 | `pip install torchao` |
| `torchao-int4-weight-only` | torchao | 仅 CUDA | bfloat16 | `pip install torchao` |
| `bnb-8bit` | bitsandbytes | 仅 CUDA | bfloat16 / float16 | `pip install bitsandbytes` |
| `bnb-4bit` | bitsandbytes | 仅 CUDA | bfloat16 / float16 | `pip install bitsandbytes` |
| `quanto-int8` | optimum-quanto | CPU/GPU | float32 / bfloat16 | `pip install optimum-quanto` |
| `hqq-int4` | HQQ | CPU/GPU | float32 | `pip install hqq` |

```bash
python scripts/install.py --quant torchao         # 或 torchao/bitsandbytes/quanto/all
python scripts/tts.py --list-quantizations
```

- 校验发生在模型下载前：未知名称、后端未安装、设备不支持、精度不匹配都以退出码 2 失败，不静默降级。
- 未显式给 `--dtype` 时，后端要求更严格的精度会自动校正（int4→bfloat16、int8-dynamic/hqq→float32）并打印提示；显式冲突精度在运行时直接报错。
- 量化只作用于 talker 与 code predictor；语音分词器（codec）保持原精度。
- `torchao-int4-weight-only` 的 CPU 路径需要 `mslk` 内核（不随技能分发），因此只开放 CUDA；CPU 请用 int8。
- HQQ 在 CPU 上加载时量化约需 1 分钟；bnb 需要可用的 CUDA 环境。
- 量化会带来精度损失与速度差异（CPU int8 权重解包可能比 fp32 更慢），音质敏感场景先小段试听。

### 能力分级

本技能把 **0.6B 视为轻量/低精度档**：

| 特性 | 1.7B | 0.6B |
|---|---|---|
| 预置音色 / 语音克隆 / 流式 | 可用 | 可用 |
| `-i/--instruct` 情感风格控制 | 可用 | **报错，不暴露** |
| `--instruct-file` 批量指令 | 可用 | **报错，不暴露** |
| `voice_design` 音色设计 | 可用 | **报错，不暴露** |

`--dtype bfloat16/float16` 是数值精度，不改变能力分级；1.7B 用 bf16 仍保留 1.7B 特性。

支持的语言：Chinese / English / Japanese / Korean / German / French / Russian / Portuguese / Spanish / Italian（`python scripts/tts.py --list-languages`）。

## Python API（编排/批量场景）

```python
import sys
from pathlib import Path

# 技能目录（含 scripts/ 的那一层）
SKILL_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SKILL_DIR / "scripts"))

from qwen_tts_skill import (
    DEFAULT_MODEL_NAME,
    UnsupportedFeatureError,
    generate_custom_voice,
    generate_voice_design,
    generate_voice_clone,
    get_capabilities,
)

# 默认 1.7B；0.6B 是轻量档，不暴露 instruct/voice_design
caps = get_capabilities("1.7b")
print(caps.features)

paths = generate_custom_voice("你好", speaker="Eric", output="out.wav")
paths = generate_custom_voice(["第一句", "第二句"], speaker=["Serena", "Ryan"],
                              instruct=["温柔", "Very happy"], output="out/")
paths = generate_voice_design("你好", instruct="低沉男声", output="out.wav")
paths = generate_voice_clone("你好", ref_audio="ref.wav", ref_text="参考文本", output="cloned.wav")

# 量化：quantization 与 modelVersion/精度正交
paths = generate_custom_voice("你好", quantization="torchao-int8-weight-only", output="int8.wav")

# 文本可为 list[str]（批量）；speaker/language/instruct/ref_audio/ref_text
# 也都可以传等长 list，实现逐行控制。返回 list[Path] 实际写出的音频路径。
# output 传 None 时落到默认产物目录 <cwd>/ae/<skill-slug>/output.wav。
# 支持 device/dtype/attn_implementation/quantization/seed/temperature/top_k/top_p/
# repetition_penalty/max_new_tokens 等关键字，语义与 CLI 参数一致。
# overwrite=True 才允许覆盖已存在的输出文件（默认 overwrite=False：
# 目标文件已存在即抛 OutputConflictError，一个文件都不写）。
# 0.6B 传非空 instruct 会抛 UnsupportedFeatureError。
# 量化后端缺失 / 设备或精度不匹配会抛 QuantizationError。
```

命名约定（避免同名歧义）：

| 名称 | 来源 | 语义 |
|------|------|------|
| `resolve_device(requested)` | `devices` | 设备**策略**入口：auto/cuda:N/cpu 解析与违规拒绝 |
| `resolve_dtype(dtype, device)` | `devices` | 精度**策略**入口：auto → bf16/fp16/fp32 |
| `resolve_model_version(cwd)` | `config` | 读 `ae.jsonc` 与 `AE_QWEN3_TTS_MODEL_VERSION`；`None` 表示未配置 |
| `resolve_device_setting(cwd)` | `config` | 读 `ae.jsonc` 与 `AE_QWEN3_TTS_DEVICE` 得**默认设备** |
| `resolve_dtype_setting(cwd)` | `config` | 读 `ae.jsonc` 与 `AE_QWEN3_TTS_DTYPE` 得**默认精度** |
| `get_capabilities(model_name)` | `capabilities` | 模型能力分级；0.6B 不暴露 1.7B 特性 |
| `UnsupportedFeatureError` | `capabilities` | 0.6B 使用 1.7B 专属特性时抛出的错误 |
| `get_quantization(name)` | `quantization` | 取量化规格；未知名称抛 `QuantizationError` |
| `resolve_quantization(name, device, dtype)` | `quantization` | 校验后端依赖、设备与精度组合 |
| `build_quantization_config(spec, dtype)` | `quantization` | 构造 Transformers `quantization_config` |

包级导出（`from qwen_tts_skill import ...`）含 `resolve_device` / `resolve_dtype`（策略）与
`resolve_device_setting` / `resolve_dtype_setting`（配置读取），两者签名不同、互不顶替。

## 配置（ae.jsonc）

本技能只读 `ae.jsonc` 里的顶层 key `ae-qwen3-tts`：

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

- `modelRoot`：模型根目录（空=技能目录 `models/`）。
- `outputDir`：默认输出目录（空=`<cwd>/ae/<skill-slug>/`）。
- `modelVersion`：持久化模型版本；**未配置时必须先询问用户并写入**。
- `device` / `dtype` / `attnImpl`：命令行未显式指定时的默认值；`dtype` 是一次性精度覆盖，不改变 `modelVersion`。
- `quantization`：可选量化后端，与 `modelVersion` 正交；缺省 `none`。

查找顺序：环境变量 `AE_CONFIG` → `<cwd>/ae.jsonc` → 逐级向上查找 → `~/.ae.jsonc`。
优先级：命令行参数 > 环境变量（`AE_QWEN3_TTS_MODEL_ROOT` / `AE_QWEN3_TTS_OUTPUT_DIR` /
`AE_QWEN3_TTS_MODEL_VERSION` / `AE_QWEN3_TTS_DEVICE` / `AE_QWEN3_TTS_DTYPE` /
`AE_QWEN3_TTS_ATTN_IMPL` / `AE_QWEN3_TTS_QUANTIZATION`）> `ae.jsonc` > 内置默认值。

## 可选加速/系统依赖（不由 install.py 安装，仅检测提示）

- **flash-attn**：加速长文本/批量生成并降低显存峰值，输出与 sdpa 数学等价；缺失时 `--attn-impl auto` 自动走 sdpa，功能不受影响。安装：`pip install flash-attn --no-build-isolation`（Windows 无预编译 wheel，需 MSVC + CUDA 工具链源码编译，版本需匹配 PyTorch CUDA 构建）。
- **SoX 系统二进制**：仅加载 25Hz tokenizer 的旧版模型做音频→token 编码时需要（25Hz 编码路径在编码前用 pysox 做 -6dB 响度归一化，缺 `sox` 二进制直接抛错）。本技能下载的全部模型均为 12Hz，编码路径零 SoX 依赖；`import qwen_tts` 打印的 "SoX could not be found" 来自 pysox 导入期检测，可忽略。Python 侧 `pysox` 已随 qwen-tts 自动安装，缺的只是系统程序 sox（http://sox.sourceforge.net/ 安装并加入 PATH）。输出保存走 soundfile（libsndfile），wav/flac/ogg 全覆盖，与 SoX 无关。

## 自测

```bash
python tests/test_tts.py --fast       # 秒级：静态编译 + CLI 退出码 + 设备策略 + 量化/参数单元
python tests/test_tts.py              # 全量：+ 三模式端到端 + torchao int8 量化端到端（按需下载模型）
python tests/test_tts.py --gpu-only   # 仅端到端（GPU 用例在无 GPU 时 SKIP）
python tests/test_tts.py --keep       # 保留测试产物 ae/qwen3-tts/tmp/selftest/（默认清理）
```

结果三态 PASS/FAIL/SKIP（无 GPU、未装量化后端或前置依赖缺失时 SKIP）；退出码 0=全部通过、1=存在 FAIL。
端到端覆盖：单条/批量生成、0.6B 拒绝 instruct、seed 复现、确定性（do_sample=False）、generation_kwargs 透传、CLI 子进程、voice_clone ICL 与声纹模式、m4a 参考音频自动转换、voice_design、torchao int8 量化。
快速单元覆盖：环境变量前缀与 dtype 覆盖、量化注册表/设备/精度校验、量化精度自动校正、单条音色前置校验、输出冲突前置拦截、生成记录同秒不覆盖、半成品模型目录恢复。

## 模型存放

模型默认存放于技能子目录 `models/`（git 已忽略），可用 `ae.jsonc` 的 `modelRoot` 覆盖。首次使用按需自动下载（ModelScope 优先，HuggingFace 回退；下载中目录以 `.downloading` 暂存，就绪判定要求至少一个权重文件）。注册表（`scripts/qwen_tts_skill/constants.py`）：

| registry key | HF/ModelScope ID |
|---|---|
| custom_voice | Qwen/Qwen3-TTS-12Hz-0.6B-CustomVoice（显式 `--model-name 0.6b`） |
| custom_voice_1.7b | Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice（默认） |
| voice_design | Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign |
| voice_clone | Qwen/Qwen3-TTS-12Hz-0.6B-Base（显式 `--model-name 0.6b`） |
| voice_clone_1.7b | Qwen/Qwen3-TTS-12Hz-1.7B-Base（默认） |

体积参考（tests/test_tts.py 实测注释）：0.6B 约 2.5GB，1.7B 约 4.5GB。

## 产物路径

| 类别 | 路径 |
|---|---|
| 音频产物 | `ae/qwen3-tts/`（默认 `output.wav`；批量按 `-o` 指定） |
| 生成记录 | `ae/qwen3-tts/runs/<时间戳>.json` |
| 临时产物 | `ae/qwen3-tts/tmp/` |
| 日志 | `ae/logs/qwen3-tts/` |

`<skill-slug>` 由技能目录名推导（去掉 `ae-` 前缀），不写死技能名。
