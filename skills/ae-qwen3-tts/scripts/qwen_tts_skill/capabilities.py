"""模型能力分级与 1.7B 专属特性门控。

本技能把 0.6B 视为轻量/低精度档：它可以做预置音色和语音克隆，
但不暴露 1.7B 的情感/风格指令（instruct）、音色设计（voice_design）
和批量 instruct 文件接口。
"""

from __future__ import annotations

from dataclasses import dataclass, asdict

from .constants import DEFAULT_MODEL_NAME

FEATURE_LABELS = {
    "custom_voice": "预置音色朗读",
    "voice_clone": "参考音频克隆",
    "streaming": "流式/非流式生成",
    "instruct": "情感、语速、风格指令控制（1.7B 专属）",
    "batch_instruct": "逐行 instruct / 音色描述文件（1.7B 专属）",
    "voice_design": "自然语言音色设计（1.7B 专属）",
}


class UnsupportedFeatureError(ValueError):
    """当前模型档位不支持该 1.7B 专属特性。"""


@dataclass(frozen=True)
class Capabilities:
    model_name: str
    tier: str
    supports_custom_voice: bool
    supports_voice_clone: bool
    supports_streaming: bool
    supports_instruct: bool
    supports_batch_instruct: bool
    supports_voice_design: bool
    features: tuple[str, ...]

    def as_dict(self) -> dict:
        return asdict(self)

    def labels(self) -> list[str]:
        return [FEATURE_LABELS[name] for name in self.features]

    def require(self, feature: str, context: str = "") -> None:
        if feature not in self.features:
            prefix = f"{context}：" if context else ""
            raise UnsupportedFeatureError(
                f"{prefix}该能力仅 1.7B 模型支持；当前选择的是 {self.model_name}。"
                " 去掉 --model-name 0.6b，或显式改用 1.7b。"
            )


def get_capabilities(model_name: str = DEFAULT_MODEL_NAME) -> Capabilities:
    if model_name not in ("0.6b", "1.7b"):
        raise ValueError(f"未知模型规模: {model_name}（可选: 0.6b / 1.7b）")
    full = model_name == "1.7b"
    features = ["custom_voice", "voice_clone", "streaming"]
    if full:
        features += ["instruct", "batch_instruct", "voice_design"]
    return Capabilities(
        model_name=model_name,
        tier="full" if full else "lite",
        supports_custom_voice=True,
        supports_voice_clone=True,
        supports_streaming=True,
        supports_instruct=full,
        supports_batch_instruct=full,
        supports_voice_design=full,
        features=tuple(features),
    )
