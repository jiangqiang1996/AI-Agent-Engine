"""可选量化后端。

量化与 ``modelVersion`` 正交：``modelVersion`` 决定模型规模与基线精度，
``quantization`` 决定是否在加载时把线性层换成低比特权重。

全部后端都通过 Transformers 的 ``quantization_config`` 接入，因此要求
qwen_tts 的 ``AutoModel.from_pretrained`` 路径支持该参数。部分后端有硬性
设备 / 精度约束（见 ``QUANTIZATIONS``），违反时在模型下载与加载之前就报错。
"""

from __future__ import annotations

from dataclasses import dataclass
from importlib.metadata import version as _pkg_version
from importlib.util import find_spec


class QuantizationError(ValueError):
    """量化后端不可用、设备不支持或精度不匹配。"""


@dataclass(frozen=True)
class QuantizationSpec:
    name: str
    label: str
    backend: str
    requires: tuple[str, ...]
    devices: tuple[str, ...]
    dtypes: tuple[str, ...]
    recommended_dtype: str | None
    install: str
    note: str


QUANTIZATIONS: dict[str, QuantizationSpec] = {
    "none": QuantizationSpec(
        name="none",
        label="不量化（原生精度）",
        backend="none",
        requires=(),
        devices=("cpu", "cuda"),
        dtypes=("float32", "bfloat16", "float16"),
        recommended_dtype=None,
        install="",
        note="权重按 modelVersion 的精度加载",
    ),
    "torchao-int8-weight-only": QuantizationSpec(
        name="torchao-int8-weight-only",
        label="torchao INT8 仅权重量化",
        backend="torchao",
        requires=("torchao",),
        devices=("cpu", "cuda"),
        dtypes=("float32", "bfloat16"),
        recommended_dtype=None,
        install="pip install torchao",
        note="权重 int8、激活原精度；CPU/GPU 通用，显存与内存约降到 1/4",
    ),
    "torchao-int8-dynamic": QuantizationSpec(
        name="torchao-int8-dynamic",
        label="torchao INT8 动态激活量化",
        backend="torchao",
        requires=("torchao",),
        devices=("cpu", "cuda"),
        dtypes=("float32",),
        recommended_dtype="float32",
        install="pip install torchao",
        note="权重与激活动态 int8；CPU 上最省内存，但解码速度可能更慢",
    ),
    "torchao-int4-weight-only": QuantizationSpec(
        name="torchao-int4-weight-only",
        label="torchao INT4 仅权重量化",
        backend="torchao",
        requires=("torchao",),
        devices=("cuda",),
        dtypes=("bfloat16",),
        recommended_dtype="bfloat16",
        install="pip install torchao",
        note="仅 CUDA（CPU 需要未随技能分发的 mslk 内核）；体积最小，量化误差也最大",
    ),
    "bnb-8bit": QuantizationSpec(
        name="bnb-8bit",
        label="bitsandbytes 8bit",
        backend="bitsandbytes",
        requires=("bitsandbytes",),
        devices=("cuda",),
        dtypes=("bfloat16", "float16"),
        recommended_dtype="bfloat16",
        install="pip install bitsandbytes",
        note="仅 NVIDIA GPU；模型加载时按 int8 量化",
    ),
    "bnb-4bit": QuantizationSpec(
        name="bnb-4bit",
        label="bitsandbytes 4bit（NF4）",
        backend="bitsandbytes",
        requires=("bitsandbytes",),
        devices=("cuda",),
        dtypes=("bfloat16", "float16"),
        recommended_dtype="bfloat16",
        install="pip install bitsandbytes",
        note="仅 NVIDIA GPU；NF4 4bit 权重，显存最省",
    ),
    "quanto-int8": QuantizationSpec(
        name="quanto-int8",
        label="optimum-quanto INT8",
        backend="quanto",
        requires=("optimum.quanto",),
        devices=("cpu", "cuda"),
        dtypes=("float32", "bfloat16"),
        recommended_dtype=None,
        install="pip install optimum-quanto",
        note="权重 int8、激活浮点；CPU/GPU 通用",
    ),
    "hqq-int4": QuantizationSpec(
        name="hqq-int4",
        label="HQQ INT4",
        backend="hqq",
        requires=("hqq",),
        devices=("cpu", "cuda"),
        dtypes=("float32",),
        recommended_dtype="float32",
        install="pip install hqq",
        note="4bit 半二次量化；无校准数据但加载时量化较慢（约 1 分钟/模型）",
    ),
}

QUANTIZATION_NAMES = list(QUANTIZATIONS)


def is_backend_available(backend: str) -> bool:
    """量化后端依赖是否已安装（不看版本）。"""
    if backend == "none":
        return True
    modules = {
        "torchao": ("torchao",),
        "bitsandbytes": ("bitsandbytes",),
        "quanto": ("optimum.quanto",),
        "hqq": ("hqq",),
    }.get(backend)
    if modules is None:
        return False
    for module in modules:
        try:
            if find_spec(module) is None:
                return False
        except (ImportError, ModuleNotFoundError):
            return False
    return True


def backend_version(backend: str) -> str | None:
    """已安装后端的版本号（用于诊断输出）。"""
    if backend == "none":
        return None
    package = {"torchao": "torchao", "bitsandbytes": "bitsandbytes",
               "quanto": "optimum-quanto", "hqq": "hqq"}.get(backend)
    if package is None:
        return None
    try:
        return _pkg_version(package)
    except Exception:
        return None


def get_quantization(name: str) -> QuantizationSpec:
    """按名称取量化规格；未知名称直接报错。"""
    if name not in QUANTIZATIONS:
        raise QuantizationError(
            f"未知量化方式: {name}（可选: {', '.join(QUANTIZATION_NAMES)}）")
    return QUANTIZATIONS[name]


def resolve_quantization(name: str | None, device: str, dtype: str) -> QuantizationSpec:
    """校验量化方式与设备 / 精度的组合，返回生效规格。

    模型下载与加载之前调用：后端缺失、设备不支持、精度不匹配都直接失败，
    不会静默降级成未量化。
    """
    spec = get_quantization(name or "none")
    if spec.backend == "none":
        return spec
    device_kind = "cuda" if device.startswith("cuda") else device
    if device_kind not in spec.devices:
        raise QuantizationError(
            f"{spec.label} 不支持 {device}；可用设备: {', '.join(spec.devices)}")
    if not is_backend_available(spec.backend):
        raise QuantizationError(
            f"{spec.label} 需要额外依赖: {spec.install}"
            "（也可运行 python scripts/install.py --quant "
            f"{spec.backend}）")
    if dtype not in spec.dtypes:
        raise QuantizationError(
            f"{spec.label} 只支持精度 {', '.join(spec.dtypes)}，当前为 {dtype}。"
            " 请用 --dtype 指定受支持的精度。")
    return spec


def build_quantization_config(spec: QuantizationSpec, dtype: str):
    """构造 Transformers 的 quantization_config；none 返回 None。"""
    if spec.backend == "none":
        return None
    if not is_backend_available(spec.backend):
        raise QuantizationError(f"{spec.label} 需要额外依赖: {spec.install}")
    try:
        if spec.backend == "torchao":
            from torchao.quantization import (
                Int4WeightOnlyConfig,
                Int8DynamicActivationInt8WeightConfig,
                Int8WeightOnlyConfig,
            )
            from transformers import TorchAoConfig

            configs = {
                "torchao-int8-weight-only": Int8WeightOnlyConfig,
                "torchao-int8-dynamic": Int8DynamicActivationInt8WeightConfig,
                "torchao-int4-weight-only": Int4WeightOnlyConfig,
            }
            return TorchAoConfig(configs[spec.name](), modules_to_not_convert=[])
        if spec.backend == "bitsandbytes":
            import torch
            from transformers import BitsAndBytesConfig

            if spec.name == "bnb-8bit":
                return BitsAndBytesConfig(load_in_8bit=True, llm_int8_skip_modules=[])
            return BitsAndBytesConfig(
                load_in_4bit=True,
                bnb_4bit_quant_type="nf4",
                bnb_4bit_compute_dtype=torch.bfloat16 if dtype == "bfloat16" else torch.float16,
                llm_int8_skip_modules=[],
            )
        if spec.backend == "quanto":
            from transformers import QuantoConfig

            return QuantoConfig(weights="int8", modules_to_not_convert=[])
        if spec.backend == "hqq":
            from transformers import HqqConfig

            return HqqConfig(nbits=4, skip_modules=[])
    except QuantizationError:
        raise
    except Exception as error:
        raise QuantizationError(
            f"{spec.label} 初始化失败: {error}；请检查依赖版本（{spec.install}）") from error
    raise QuantizationError(f"未实现的量化后端: {spec.backend}")
