from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import gradio as gr

from config import MODEL_CHOICES, MODEL_NAME_TO_KEY
from predictor import load_model_predictor
from preprocessing import extract_stat_features

_PREDICTOR_CACHE: dict[str, object] = {}


def _get_predictor(model_name: str):
    model_key = MODEL_NAME_TO_KEY[model_name]
    if model_key not in _PREDICTOR_CACHE:
        _PREDICTOR_CACHE[model_key] = load_model_predictor(model_key)
    return _PREDICTOR_CACHE[model_key]


def _format_features(features: dict) -> str:
    return "\n".join(f"{name}: {value}" for name, value in features.items())


def predict(model_name: str, text: str):
    try:
        predictor = _get_predictor(model_name)
    except Exception as exc:  # noqa: BLE001 - hiển thị lỗi nạp model lên UI
        raise gr.Error(f"Không nạp được model '{model_name}': {exc}") from exc

    result = predictor.predict(text)

    # Dùng lại đúng bước tiền xử lý của model để hiển thị content sạch.
    prepare_step = predictor.pipeline.named_steps["prepare"]
    cleaned = str(prepare_step.preprocessor.transform([text])[0])

    # 7 đặc trưng thống kê tính trên văn bản thô (giống lúc train).
    features = extract_stat_features(text)

    probabilities = result.get("proba")
    if not probabilities:
        probabilities = {result["label"]: 1.0}
    return probabilities, cleaned, _format_features(features)


def build_demo() -> gr.Interface:
    return gr.Interface(
        fn=predict,
        inputs=[
            gr.Dropdown(
                choices=MODEL_CHOICES,
                value=MODEL_CHOICES[0],
                label="Chọn model",
            ),
            gr.Textbox(
                lines=4,
                placeholder="Nhập bình luận review...",
                label="Bình luận",
            ),
        ],
        outputs=[
            gr.Label(num_top_classes=3, label="Dự đoán"),
            gr.Textbox(label="Content sau tiền xử lý", lines=3),
            gr.Textbox(label="7 đặc trưng thống kê", lines=8),
        ],
        title="Phân loại cảm xúc review game",
        description=(
            "Nhập bình luận và chọn model để dự đoán "
            "tích cực / tiêu cực / không liên quan."
        ),
    )


if __name__ == "__main__":
    build_demo().launch()
