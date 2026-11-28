"""CLI: 解析参数并分发到生成接口。"""

from __future__ import annotations

import argparse
import json
import sys

from .capabilities import UnsupportedFeatureError, get_capabilities
from .config import (
    resolve_attn_impl,
    resolve_default_output,
    resolve_device_setting,
    resolve_dtype_setting,
    resolve_model_version,
    resolve_quantization_setting,
)
from .constants import (
    ATTN_IMPLEMENTATIONS,
    DEFAULT_MODEL_NAME,
    DEFAULT_SPEAKER,
    DTYPES,
    MODEL_VERSIONS,
    MODEL_VERSION_CHOICES,
    SUPPORTED_LANGUAGES,
    SUPPORTED_SPEAKERS,
)
from .devices import DevicePolicyError
from .generation import (
    OutputConflictError,
    generate_custom_voice,
    generate_voice_clone,
    generate_voice_design,
)
from .quantization import (
    QUANTIZATIONS,
    QuantizationError,
    backend_version,
    get_quantization,
    is_backend_available,
)
from .records import write_run_record


def _build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        description="Qwen3-TTS 文字转音频（GPU 优先）",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
模式说明:
  custom_voice  预置音色 + 情感指令（默认 1.7B；0.6B 不支持 instruct）
  voice_design  自然语言描述音色（仅 1.7B；0.6B 会直接报错）
  voice_clone   参考音频克隆（默认 1.7B Base；可显式切 0.6B Base）

设备策略: 优先使用 GPU；仅当没有 GPU 或 PyTorch 不支持 GPU 时使用 CPU；
检测到可用 GPU 时禁止 --device cpu，GPU 加载失败也不会回退 CPU。

量化: --quantization 选择 torchao / bitsandbytes / optimum-quanto / hqq 的
int8、int4 变体；与 modelVersion 的规模/精度正交，默认 none。可用 --list-quantizations 查看。

模型目录: 默认放在技能子目录 models/（自动下载），可用 ae.jsonc 的 modelRoot 覆盖。

默认输出: <cwd>/ae/<skill-slug>/output.wav（可用 ae.jsonc 的 outputDir 覆盖）。

生成参数留空时使用模型 generate_config.json 默认（无则用库默认:
do_sample=True, temperature=0.9, top_k=50, top_p=1.0,
repetition_penalty=1.05, max_new_tokens=2048）。

示例:
  python tts.py "你好世界"
  python tts.py --capabilities
  python tts.py --model-name 0.6b --capabilities
  python tts.py "Hello" -s Ryan -l English -i "Very happy" -o hello.wav
  python tts.py "你好" -m voice_design -i "带四川成都口音的年轻女声"
  python tts.py "你好" -m voice_clone --ref-audio ref.wav --ref-text "参考文本"
  python tts.py -f script.txt --instruct-file instructions.txt -o output_dir/ -s Serena
  python tts.py -f script.txt --speaker-file speakers.txt --language-file languages.txt -o out/
  python tts.py -f script.txt -m voice_clone --ref-audio-file refs.txt --ref-text-file texts.txt -o out/
  python tts.py "测试" --device cuda:0 --dtype bfloat16 --attn-impl sdpa --seed 42
  python tts.py "测试" --quantization torchao-int8-weight-only -o int8.wav
""",
    )

    # 输入
    g_input = p.add_argument_group("输入")
    g_input.add_argument("text", nargs="?", help="要转换的文字")
    g_input.add_argument("-f", "--file", help="从文件读取文字（每行一条）")

    # 模式与模型
    g_model = p.add_argument_group("模式与模型")
    g_model.add_argument("-m", "--mode", default="custom_voice",
                         choices=["custom_voice", "voice_design", "voice_clone"],
                         help="生成模式 (默认: custom_voice)")
    g_model.add_argument("--model-version", default=None,
                         choices=MODEL_VERSION_CHOICES,
                         help="一次性覆盖 ae.jsonc.modelVersion（不写回配置）；"
                              "未配置时 CLI 会要求先询问用户并写入 ae.jsonc")
    g_model.add_argument("--model-name", default=None,
                         choices=["0.6b", "1.7b"],
                         help="一次性覆盖 modelVersion 的模型规模"
                              "（1.7B 才有 instruct/voice_design；0.6B 为轻量档）")
    g_model.add_argument("--quantization", "--quant", default=None,
                         choices=list(QUANTIZATIONS),
                         help="可选量化后端（默认取 ae.jsonc.quantization，缺省 none）；"
                              "与 modelVersion 正交，部分后端有设备/精度限制")
    g_model.add_argument("--model-kwargs", default="{}",
                         help='JSON: 额外传给 from_pretrained 的参数，'
                              '如 \'{"low_cpu_mem_usage": true}\''
                              "（不得含 device_map/dtype/attn_implementation/quantization_config）")

    # 音色与语言
    g_voice = p.add_argument_group("音色与语言")
    g_voice.add_argument("-s", "--speaker", default=DEFAULT_SPEAKER,
                         help=f"音色名称 (默认: {DEFAULT_SPEAKER}，成都口音；"
                              f"可选: {', '.join(SUPPORTED_SPEAKERS)})")
    g_voice.add_argument("-l", "--language",
                         help="语言 (默认: custom_voice/voice_design 用 Chinese，"
                              "voice_clone 用 Auto；可选: "
                              f"{', '.join(SUPPORTED_LANGUAGES + ['Auto'])})")
    g_voice.add_argument("-i", "--instruct", default="",
                         help='情感/风格指令或音色描述，如 "用特别愤怒的语气"'
                              "（1.7B 专属；0.6B 会报错）")
    g_voice.add_argument("--instruct-file",
                         help="1.7B 专属：逐行 instruction / 音色描述，行数必须与文本一致")
    g_voice.add_argument("--speaker-file",
                         help="逐行音色名称，行数必须与文本一致（custom_voice）")
    g_voice.add_argument("--language-file",
                         help="逐行语言标签，行数必须与文本一致")

    # 参考音频（voice_clone 模式）
    g_clone = p.add_argument_group("语音克隆（voice_clone 模式）")
    g_clone.add_argument("--ref-audio", help="参考音频路径（本地文件 / URL / base64）")
    g_clone.add_argument("--ref-text", default="", help="参考音频的文本内容")
    g_clone.add_argument("--ref-audio-file",
                         help="逐行参考音频路径，行数必须与文本一致（批量克隆）")
    g_clone.add_argument("--ref-text-file",
                         help="逐行参考文本，行数必须与文本一致（批量克隆）")
    g_clone.add_argument("--xvec-only", action="store_true",
                         help="仅使用声纹向量（不使用 ICL 上下文，可省略 --ref-text）")

    # 输出
    g_out = p.add_argument_group("输出")
    g_out.add_argument("-o", "--output", default=str(resolve_default_output()),
                       help="输出路径: 单条→文件；批量→目录 / 含 {i} 的文件名模板 / "
                            "音频扩展名前缀（如 out/chapter-{i}.wav、out/speech.wav、"
                            "out_dir/；无扩展名自动补 .wav，格式跟随扩展名；"
                            "默认: <cwd>/ae/<skill-slug>/output.wav)")
    g_out.add_argument("--overwrite", action="store_true",
                       help="允许覆盖已存在的输出文件（默认拒绝覆盖，保护用户文件；"
                            "批量模式会覆盖目录内同名文件）")
    g_out.add_argument("--list-speakers", action="store_true",
                       help="列出支持的音色")
    g_out.add_argument("--list-languages", action="store_true",
                       help="列出支持的语言")
    g_out.add_argument("--list-quantizations", action="store_true",
                       help="列出可选量化后端、设备/精度限制与安装状态")

    g_info = p.add_argument_group("模型能力")
    g_info.add_argument("--capabilities", "--list-capabilities", dest="capabilities",
                        action="store_true",
                        help="显示当前 model-name 支持的特性（1.7B 专属项会单独标注）")

    # 生成参数
    g_gen = p.add_argument_group("生成参数（留空 = 模型 generate_config.json 默认）")
    g_gen.add_argument("--max-new-tokens", type=int,
                       help="最大生成 codec token 数 (库默认: 2048)")
    g_gen.add_argument("--temperature", type=float,
                       help="采样温度 (库默认: 0.9)")
    g_gen.add_argument("--top-k", type=int,
                       help="top-k 采样 (库默认: 50)")
    g_gen.add_argument("--top-p", type=float,
                       help="nucleus 采样 (库默认: 1.0)")
    g_gen.add_argument("--repetition-penalty", type=float,
                       help="重复惩罚 (库默认: 1.05)")
    g_gen.add_argument("--eos-token-id", type=int,
                       help="提前终止 token id (默认: 模型配置的 codec_eos_token_id)")
    g_gen.add_argument("--no-sample", dest="do_sample", action="store_false",
                       help="关闭采样，使用确定性生成（同时关闭子 talker 采样）")
    g_gen.add_argument("--subtalker-dosample", type=int, choices=[0, 1],
                       help="子 talker 是否采样 (12Hz tokenizer，库默认: 1)")
    g_gen.add_argument("--subtalker-temperature", type=float,
                       help="子 talker 采样温度 (库默认: 0.9)")
    g_gen.add_argument("--subtalker-top-k", type=int,
                       help="子 talker top-k (库默认: 50)")
    g_gen.add_argument("--subtalker-top-p", type=float,
                       help="子 talker top-p (库默认: 1.0)")
    g_gen.add_argument("--non-streaming", default="auto", choices=["auto", "on", "off"],
                       help="非流式文本输入 (默认: auto=custom_voice/voice_design 开、"
                            "voice_clone 关)")
    g_gen.add_argument("--seed", type=int,
                       help="随机种子（固定采样序列；同机同线程数下逐字节一致）")
    g_gen.add_argument("--generation-kwargs", default="{}",
                       help="JSON: 额外透传给底层 generate() 的参数，覆盖同名项")

    # 运行时
    g_run = p.add_argument_group("运行时（GPU 优先）")
    g_run.add_argument("--device", default=resolve_device_setting(),
                       help="设备 (默认: auto=自动选空闲显存最大的 GPU；也可 cuda:N；"
                            "有可用 GPU 时禁止 cpu)")
    g_run.add_argument("--dtype", default=None,
                       choices=DTYPES,
                       help="一次性覆盖 modelVersion 的精度"
                            "（默认由 ae.jsonc.modelVersion 决定）")
    g_run.add_argument("--attn-impl", default=resolve_attn_impl(),
                       choices=ATTN_IMPLEMENTATIONS,
                       help="注意力实现 (默认: auto=库默认 sdpa；"
                            "flash_attention_2 需安装 flash-attn)")

    return p


def _parse_json_object(value: str, name: str) -> dict:
    try:
        parsed = json.loads(value)
    except json.JSONDecodeError as error:
        raise ValueError(f"{name} 必须是 JSON 对象: {error}") from error
    if not isinstance(parsed, dict):
        raise ValueError(f"{name} 必须是 JSON 对象")
    return parsed


def _resolve_model_selection(args, parser) -> tuple[str, str, str]:
    """解析持久化版本与一次性 CLI 覆盖，返回 (version, model_name, dtype)。"""
    version = args.model_version or resolve_model_version()
    if version is not None:
        if version not in MODEL_VERSIONS:
            parser.error(
                f"非法 modelVersion: {version}"
                f"（可选: {', '.join(MODEL_VERSION_CHOICES)}）"
            )
        spec = MODEL_VERSIONS[version]
        model_name = args.model_name or spec["model_name"]
        configured_dtype = resolve_dtype_setting()
        dtype = args.dtype or (
            configured_dtype if configured_dtype != "auto" else spec["dtype"])
        if args.model_name or args.dtype:
            print(
                f"[tts] 本次用 CLI 覆盖 modelVersion={version}"
                f"（model={model_name}, dtype={dtype}）",
                file=sys.stderr,
            )
        return version, model_name, dtype

    if args.model_name is None and args.dtype is None:
        options = "\n".join(f"    {key}: {spec['label']}" for key, spec in MODEL_VERSIONS.items())
        parser.error(
            "尚未配置 ae-qwen3-tts.modelVersion。\n"
            "  请先询问用户选择以下版本，并写入 ae.jsonc：\n"
            f"{options}\n"
            '  示例：{"ae-qwen3-tts": {"modelVersion": "1.7b-fp32"}}\n'
            "  也可本次临时用 --model-version，或 --model-name + --dtype。"
        )

    model_name = args.model_name or DEFAULT_MODEL_NAME
    dtype = args.dtype or resolve_dtype_setting()
    print(
        "[tts] 未配置 ae-qwen3-tts.modelVersion；本次使用 CLI 一次性覆盖，"
        "建议把选择写入 ae.jsonc。",
        file=sys.stderr,
    )
    return f"cli:{model_name}:{dtype}", model_name, dtype


def _print_capabilities(model_name: str, version: str | None = None,
                        quantization: str = "none") -> None:
    caps = get_capabilities(model_name)
    if version:
        configured = MODEL_VERSIONS.get(version, {}).get("model_name")
        if configured and configured != model_name:
            print(f"版本: {version}（本次 --model-name {model_name} 覆盖）")
        else:
            print(f"版本: {version}")
    print(f"模型: {caps.model_name}（{caps.tier}）")
    print("支持特性:")
    for label in caps.labels():
        print(f"  - {label}")
    print("1.7B 专属:")
    for name, enabled in (
        ("instruct / 情感风格控制", caps.supports_instruct),
        ("voice_design / 音色设计", caps.supports_voice_design),
        ("instruct-file / 批量指令文件", caps.supports_batch_instruct),
    ):
        print(f"  - {name}: {'可用' if enabled else '不可用'}")
    spec = QUANTIZATIONS[quantization]
    print(f"量化: {spec.name}（{spec.label}）")


def _print_quantizations() -> None:
    print("量化方式（与 modelVersion 正交）:")
    for spec in QUANTIZATIONS.values():
        if spec.backend == "none":
            status = "内置"
        elif is_backend_available(spec.backend):
            status = f"可用 {backend_version(spec.backend) or ''}".strip()
        else:
            status = f"未安装（{spec.install}）"
        print(f"  - {spec.name}: {spec.label}")
        print(f"      设备: {'/'.join(spec.devices)} | 精度: {'/'.join(spec.dtypes)} | {status}")
        print(f"      {spec.note}")


def _resolve_quantization(args, dtype: str, dtype_explicit: bool) -> tuple[str, str]:
    """解析量化方式；必要时按后端要求自动校正未显式指定的精度。"""
    name = args.quantization or resolve_quantization_setting()
    spec = get_quantization(name)
    if spec.backend != "none" and not dtype_explicit and dtype not in spec.dtypes:
        dtype = spec.recommended_dtype or spec.dtypes[0]
        print(
            f"[tts] 量化 {spec.name} 要求 dtype={dtype}，本次按此精度加载",
            file=sys.stderr,
        )
    return spec.name, dtype


def _normalize_speakers(values, parser) -> str | list[str]:
    """音色名大小写归一 + 前置校验（单条与批量都覆盖）。"""
    canonical = {name.lower(): name for name in SUPPORTED_SPEAKERS}

    def one(raw) -> str:
        matched = canonical.get(str(raw).strip().lower())
        if matched is None:
            parser.error(
                f"未知音色: {raw}（可选: {', '.join(SUPPORTED_SPEAKERS)}）")
        return matched

    return [one(v) for v in values] if isinstance(values, list) else one(values)


def main(argv: list[str] | None = None):
    parser = _build_parser()
    args = parser.parse_args(argv)

    if args.list_speakers:
        print("支持的音色:")
        for s in SUPPORTED_SPEAKERS:
            print(f"  - {s}")
        return

    if args.list_languages:
        print("支持的语言:")
        for lang in SUPPORTED_LANGUAGES:
            print(f"  - {lang}")
        return

    if args.list_quantizations:
        _print_quantizations()
        return

    if args.capabilities:
        version = args.model_version or resolve_model_version()
        if version is not None and version not in MODEL_VERSIONS:
            parser.error(f"非法 modelVersion: {version}（可选: {', '.join(MODEL_VERSION_CHOICES)}）")
        model_name = args.model_name or (
            MODEL_VERSIONS[version]["model_name"] if version else DEFAULT_MODEL_NAME
        )
        try:
            quantization = get_quantization(
                args.quantization or resolve_quantization_setting()).name
        except QuantizationError as error:
            parser.error(str(error))
        _print_capabilities(model_name, version, quantization)
        return

    # 输入
    if args.file:
        with open(args.file, "r", encoding="utf-8") as f:
            lines = [line.strip() for line in f if line.strip()]
        if not lines:
            print("[tts] 错误: 文件为空", file=sys.stderr)
            sys.exit(1)
        text = lines
    elif args.text:
        text = args.text
    else:
        parser.error("请提供文字内容（位置参数或 -f 文件）")

    mode = args.mode
    dtype_explicit = bool(args.dtype and args.dtype != "auto") or resolve_dtype_setting() != "auto"
    version, model_name, dtype = _resolve_model_selection(args, parser)
    try:
        quantization, dtype = _resolve_quantization(args, dtype, dtype_explicit)
    except QuantizationError as error:
        parser.error(str(error))
    args.model_name = model_name
    args.dtype = dtype
    args.quantization = quantization
    caps = get_capabilities(model_name)
    default_language = args.language or ("Auto" if mode == "voice_clone" else "Chinese")
    count = len(text) if isinstance(text, list) else 1

    # 1.7B 专属能力门控：0.6B 不暴露 instruct / voice_design / 批量指令文件
    if mode == "voice_design" and not caps.supports_voice_design:
        parser.error("voice_design 仅支持 1.7B；请去掉 --model-name 0.6b，或显式使用 --model-name 1.7b")
    if args.instruct and not caps.supports_instruct:
        parser.error("0.6B 不支持 -i/--instruct；请改用 1.7B，或去掉该参数")
    if args.instruct_file and not caps.supports_batch_instruct:
        parser.error("--instruct-file 是 1.7B 专属接口；0.6B 不可用")
    if args.instruct_file and mode not in ("custom_voice", "voice_design"):
        parser.error("--instruct-file 只用于 custom_voice / voice_design")
    if args.instruct and args.instruct_file:
        parser.error("-i/--instruct 与 --instruct-file 不能同时使用")
    if args.instruct and mode == "voice_clone":
        parser.error("voice_clone 不支持 -i/--instruct")
    if args.speaker_file and mode != "custom_voice":
        parser.error("--speaker-file 只用于 custom_voice")
    if (args.ref_audio_file or args.ref_text_file) and mode != "voice_clone":
        parser.error("--ref-audio-file / --ref-text-file 只用于 voice_clone")
    if args.ref_audio and args.ref_audio_file:
        parser.error("--ref-audio 与 --ref-audio-file 不能同时使用")
    if args.ref_text and args.ref_text_file:
        parser.error("--ref-text 与 --ref-text-file 不能同时使用")

    def read_sidecar(path: str, label: str) -> list[str]:
        try:
            with open(path, "r", encoding="utf-8") as handle:
                lines = [line.rstrip("\r\n") for line in handle]
        except OSError as error:
            parser.error(f"读取 {label} 失败: {error}")
        while lines and not lines[-1].strip():
            lines.pop()
        lines = [line.strip() for line in lines]
        if len(lines) != count:
            parser.error(f"{label} 有 {len(lines)} 行，但文本有 {count} 条")
        return lines

    instruct_values = args.instruct
    if args.instruct_file:
        instruct_values = read_sidecar(args.instruct_file, "--instruct-file")
    speaker_values = args.speaker
    if args.speaker_file:
        speaker_values = read_sidecar(args.speaker_file, "--speaker-file")
    language_values = default_language
    if args.language_file:
        language_values = read_sidecar(args.language_file, "--language-file")
    ref_audio_values = args.ref_audio
    if args.ref_audio_file:
        ref_audio_values = read_sidecar(args.ref_audio_file, "--ref-audio-file")
    ref_text_values = args.ref_text
    if args.ref_text_file:
        ref_text_values = read_sidecar(args.ref_text_file, "--ref-text-file")

    # 参数结构校验
    speaker_values = _normalize_speakers(speaker_values, parser)
    languages = language_values if isinstance(language_values, list) else [language_values]
    allowed_languages = set(SUPPORTED_LANGUAGES + ["Auto"])
    invalid_languages = [lang for lang in languages if lang not in allowed_languages]
    if invalid_languages:
        parser.error(f"未知语言: {', '.join(invalid_languages)}（可选: {', '.join(SUPPORTED_LANGUAGES + ['Auto'])}）")
    if mode == "voice_design":
        design_values = instruct_values if isinstance(instruct_values, list) else [instruct_values]
        if not all(str(item).strip() for item in design_values):
            parser.error("voice_design 的 -i/--instruct 或 --instruct-file 每行不能为空")
    if mode == "voice_clone":
        if not ref_audio_values:
            parser.error("voice_clone 模式需要 --ref-audio 或 --ref-audio-file")
        if not args.xvec_only:
            texts = ref_text_values if isinstance(ref_text_values, list) else [ref_text_values]
            if not all(str(item).strip() for item in texts):
                parser.error("voice_clone 的 ICL 模式需要每行参考文本；仅声纹请加 --xvec-only")

    # 配置里的默认值同样要校验（argparse 只校验显式传入的值）
    if args.dtype not in DTYPES:
        parser.error(f"非法精度: {args.dtype}（可选: {', '.join(DTYPES)}）")
    if args.attn_impl not in ATTN_IMPLEMENTATIONS:
        parser.error(f"非法注意力实现: {args.attn_impl}"
                     f"（可选: {', '.join(ATTN_IMPLEMENTATIONS)}）")

    try:
        model_kwargs = _parse_json_object(args.model_kwargs, "--model-kwargs")
        generation_kwargs = _parse_json_object(args.generation_kwargs, "--generation-kwargs")
    except ValueError as error:
        parser.error(str(error))
    if {"device_map", "dtype", "attn_implementation",
        "quantization_config", "load_in_8bit", "load_in_4bit"} & model_kwargs.keys():
        parser.error("--model-kwargs 不得覆盖 --device/--dtype/--attn-impl/--quantization，"
                     "请使用专用参数")

    gen_kwargs = dict(
        generation_kwargs=generation_kwargs,
        seed=args.seed,
        non_streaming=args.non_streaming,
        max_new_tokens=args.max_new_tokens,
        temperature=args.temperature,
        top_k=args.top_k,
        top_p=args.top_p,
        repetition_penalty=args.repetition_penalty,
        do_sample=args.do_sample,
        subtalker_dosample=(
            bool(args.subtalker_dosample) if args.subtalker_dosample is not None
            else (False if not args.do_sample else None)
        ),
        subtalker_top_k=args.subtalker_top_k,
        subtalker_top_p=args.subtalker_top_p,
        subtalker_temperature=args.subtalker_temperature,
        eos_token_id=args.eos_token_id,
    )

    common = dict(
        output=args.output,
        overwrite=args.overwrite,
        device=args.device,
        dtype=args.dtype,
        attn_implementation=args.attn_impl,
        model_kwargs=model_kwargs,
        quantization=args.quantization,
    )

    try:
        if mode == "custom_voice":
            result = generate_custom_voice(
                text=text, speaker=speaker_values, language=language_values,
                instruct=instruct_values, model_name=model_name,
                **common, **gen_kwargs,
            )
        elif mode == "voice_design":
            result = generate_voice_design(
                text=text, instruct=instruct_values, language=language_values,
                **common, **gen_kwargs,
            )
        elif mode == "voice_clone":
            result = generate_voice_clone(
                text=text, ref_audio=ref_audio_values, ref_text=ref_text_values,
                language=language_values, model_name=model_name,
                x_vector_only=args.xvec_only,
                **common, **gen_kwargs,
            )
        else:
            parser.error(f"未知模式: {mode}")
    except UnsupportedFeatureError as error:
        print(f"[tts] 能力不支持: {error}", file=sys.stderr)
        sys.exit(2)
    except QuantizationError as error:
        print(f"[tts] 量化不可用: {error}", file=sys.stderr)
        sys.exit(2)
    except DevicePolicyError as error:
        print(f"[tts] 设备策略错误: {error}", file=sys.stderr)
        sys.exit(2)
    except OutputConflictError as error:
        print(f"[tts] 错误: {error}", file=sys.stderr)
        sys.exit(1)
    except ValueError as error:
        print(f"[tts] 错误: {error}", file=sys.stderr)
        sys.exit(1)

    outputs = [str(p) for p in (result or [])]
    record = write_run_record({
        "mode": mode,
        "model": model_name,
        "modelVersion": version,
        "capabilities": list(caps.features),
        "speaker": speaker_values,
        "language": language_values,
        "instruct": instruct_values,
        "refAudio": ref_audio_values,
        "refText": ref_text_values,
        "instructFile": args.instruct_file,
        "speakerFile": args.speaker_file,
        "languageFile": args.language_file,
        "refAudioFile": args.ref_audio_file,
        "refTextFile": args.ref_text_file,
        "textCount": count,
        "device": args.device,
        "dtype": args.dtype,
        "quantization": args.quantization,
        "attnImpl": args.attn_impl,
        "seed": args.seed,
        "outputs": outputs,
    })
    if record is not None:
        print(f"[tts] 生成记录: {record}")

    print(f"\n[tts] 完成: {result}")


if __name__ == "__main__":
    main()
