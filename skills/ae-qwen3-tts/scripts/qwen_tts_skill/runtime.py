"""模型加载（进程内单例）。"""

from __future__ import annotations

import gc
import json
import time

from .devices import resolve_device, resolve_dtype
from .model_store import ensure_model
from .quantization import build_quantization_config, resolve_quantization

_model = None
_model_key: str | None = None


def _apply_qwen_tts_compat() -> None:
    """量化加载所需的 qwen_tts 兼容补丁。

    qwen_tts 0.1.1 的模型类没有实现 ``get_input_embeddings``，Transformers 的
    torchao 量化器在装载权重时会调用它；同时 ``Qwen3TTSTokenizer.from_pretrained``
    会原样转发 ``quantization_config``，导致语音解码器也被量化（音质受损且其
    模型类同样缺 ``get_input_embeddings``）。补丁只在量化路径启用：
      1. 顶层模型返回 talker 的输入嵌入；
      2. 语音分词器加载前剔除 ``quantization_config``。
    """
    from qwen_tts.core.models.modeling_qwen3_tts import Qwen3TTSForConditionalGeneration
    from qwen_tts.inference.qwen3_tts_tokenizer import Qwen3TTSTokenizer

    if not getattr(Qwen3TTSForConditionalGeneration, "_ae_embedding_patch", False):
        def _get_input_embeddings(self):
            talker = getattr(self, "talker", None)
            if talker is not None:
                try:
                    return talker.get_input_embeddings()
                except Exception:
                    return getattr(getattr(talker, "model", None), "embed_tokens", None)
            return None

        Qwen3TTSForConditionalGeneration.get_input_embeddings = _get_input_embeddings
        Qwen3TTSForConditionalGeneration._ae_embedding_patch = True

    if not getattr(Qwen3TTSTokenizer, "_ae_quant_patch", False):
        original = Qwen3TTSTokenizer.from_pretrained.__func__

        @classmethod
        def _from_pretrained_without_quantization(cls, path, **kwargs):
            kwargs.pop("quantization_config", None)
            return original(cls, path, **kwargs)

        Qwen3TTSTokenizer.from_pretrained = _from_pretrained_without_quantization
        Qwen3TTSTokenizer._ae_quant_patch = True


def get_model(
    registry_key: str,
    device: str = "auto",
    dtype: str = "auto",
    attn_implementation: str = "auto",
    model_kwargs: dict | None = None,
    quantization: str = "none",
):
    """获取或初始化模型（进程内单例）。

    device/dtype 支持 auto 自动解析。GPU 可用但加载失败时直接抛错，
    不回退 CPU（策略禁止）。quantization 在后端缺失、设备/精度不匹配时
    会在模型下载前抛出 QuantizationError。

    Args:
        registry_key: MODEL_REGISTRY 键。
        device: auto / cuda:N / cpu。
        dtype: auto / bfloat16 / float16 / float32。
        attn_implementation: auto / sdpa / flash_attention_2 / eager / flex_attention。
        model_kwargs: 额外透传给 from_pretrained 的参数。
        quantization: none / torchao-* / bnb-* / quanto-int8 / hqq-int4。
    """
    global _model, _model_key

    device = resolve_device(device)
    dtype = resolve_dtype(dtype, device)
    quant = resolve_quantization(quantization, device, dtype)
    model_kwargs = dict(model_kwargs or {})
    cache_key = (
        f"{registry_key}:{device}:{dtype}:{attn_implementation}:{quant.name}:"
        f"{json.dumps(model_kwargs, sort_keys=True)}"
    )
    if _model is not None and _model_key == cache_key:
        return _model

    import torch
    from qwen_tts import Qwen3TTSModel

    if _model is not None:
        print("[tts] 释放已加载模型，切换模型配置 ...")
        del _model
        _model = None
        _model_key = None
        gc.collect()
        if torch.cuda.is_available():
            torch.cuda.empty_cache()

    model_path = ensure_model(registry_key)

    dtype_map = {
        "bfloat16": torch.bfloat16,
        "float16": torch.float16,
        "float32": torch.float32,
    }
    load_kwargs: dict = dict(device_map=device, dtype=dtype_map[dtype], **model_kwargs)
    if attn_implementation and attn_implementation != "auto":
        load_kwargs["attn_implementation"] = attn_implementation
    if quant.backend != "none":
        _apply_qwen_tts_compat()
        load_kwargs["quantization_config"] = build_quantization_config(quant, dtype)

    print(f"[tts] 加载模型到 {device} (dtype={dtype}"
          + (f", quant={quant.name}" if quant.backend != "none" else "")
          + (f", attn={attn_implementation}" if attn_implementation != "auto" else "")
          + ") ...")
    t0 = time.time()
    try:
        model = Qwen3TTSModel.from_pretrained(model_path, **load_kwargs)
    except Exception as error:
        if device.startswith("cuda"):
            raise RuntimeError(
                f"GPU ({device}) 加载失败: {error}\n"
                "  策略禁止回退 CPU。请修复 CUDA 环境（python scripts/install.py --cuda auto），\n"
                "  或确认已安装与本机 GPU 匹配的 CUDA 版 PyTorch。") from error
        raise
    _model = model
    _model_key = cache_key
    print(f"[tts] 模型加载完成 ({time.time() - t0:.1f}s, device={device}, dtype={dtype}"
          + (f", quant={quant.name}" if quant.backend != "none" else "") + ")")
    return _model
