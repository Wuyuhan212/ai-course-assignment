"""M6-2 local FastAPI inference backend for the campus treasure game.

The service loads the real bundle trained by M6-1 from ``ml/model.pkl`` and
returns the model's prediction for one player's eight gameplay features.
All inputs are treated as an unordered JSON object; ``FEATURE_ORDER`` below is
the single source of truth for the column order passed to the sklearn pipeline.
"""

from __future__ import annotations

import pickle
import time
from pathlib import Path
from typing import Literal

import numpy as np
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, ConfigDict, Field


ROOT_DIR = Path(__file__).resolve().parents[1]
MODEL_PATH = ROOT_DIR / "ml" / "model.pkl"

FEATURE_ORDER = (
    "time_spent",
    "wrong_answers",
    "npc_talks",
    "move_distance",
    "chests_opened",
    "restarts",
    "hints_used",
    "completed",
)
LABEL_NAMES = ("normal", "stuck")


class PredictRequest(BaseModel):
    """The eight features extracted from the current game session."""

    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    time_spent: float = Field(ge=0, description="当前一局累计用时（秒）")
    wrong_answers: int = Field(ge=0, description="本局答错次数")
    npc_talks: int = Field(ge=0, description="本局打开 NPC 对话的次数")
    move_distance: float = Field(ge=0, description="本局累计移动距离（世界单位）")
    chests_opened: int = Field(ge=0, le=5, description="本局已打开宝箱数")
    restarts: int = Field(ge=0, description="本次页面会话内累计重开次数")
    hints_used: int = Field(ge=0, description="本局已查看的谜题提示次数")
    completed: Literal[0, 1] = Field(description="本局是否已完成全部宝箱")


class PredictResponse(BaseModel):
    prediction: Literal["normal", "stuck"]
    confidence: float
    latency_ms: float
    model: str


def _load_model_bundle() -> tuple[object, str, tuple[object, ...], dict[object, str]]:
    """Load the M6-1 bundle once and validate its inference contract."""
    if not MODEL_PATH.is_file():
        raise RuntimeError(f"找不到模型文件：{MODEL_PATH}")

    try:
        with MODEL_PATH.open("rb") as model_file:
            bundle = pickle.load(model_file)
    except Exception as exc:  # pragma: no cover - startup failure is environment-specific
        raise RuntimeError(f"无法加载模型文件：{MODEL_PATH}") from exc

    if not isinstance(bundle, dict):
        raise RuntimeError("模型文件格式错误：期望包含模型元数据的字典。")
    if bundle.get("model_type") != "sklearn_pipeline":
        raise RuntimeError(
            "当前后端只支持 M6-1 导出的 sklearn_pipeline 模型，"
            f"实际为：{bundle.get('model_type')!r}。"
        )
    if tuple(bundle.get("features", ())) != FEATURE_ORDER:
        raise RuntimeError("模型特征顺序与 M6-2 固定顺序不一致，拒绝加载。")
    if tuple(bundle.get("label_names", ())) != LABEL_NAMES:
        raise RuntimeError("模型标签必须依次为 normal、stuck。")

    pipeline = bundle.get("model")
    if pipeline is None or not hasattr(pipeline, "predict_proba"):
        raise RuntimeError("模型缺少 predict_proba，无法计算置信度。")

    raw_classes = tuple(pipeline.classes_.tolist())
    class_to_label: dict[object, str] = {}
    for raw_class in raw_classes:
        if isinstance(raw_class, (int, np.integer)) and int(raw_class) in (0, 1):
            class_to_label[raw_class] = LABEL_NAMES[int(raw_class)]
        elif isinstance(raw_class, str) and raw_class in LABEL_NAMES:
            class_to_label[raw_class] = raw_class
        else:
            raise RuntimeError(f"模型包含未知类别：{raw_class!r}。")
    if set(class_to_label.values()) != set(LABEL_NAMES):
        raise RuntimeError("模型必须同时包含 normal 与 stuck 两个类别。")

    model_name = bundle.get("best_model") or bundle.get("best_model_display_name")
    if not isinstance(model_name, str) or not model_name.strip():
        model_name = type(pipeline).__name__

    return pipeline, model_name, raw_classes, class_to_label


MODEL, MODEL_NAME, MODEL_CLASSES, MODEL_CLASS_LABELS = _load_model_bundle()

app = FastAPI(
    title="Campus Treasure M6-2 Inference API",
    version="1.0.0",
    description="本地加载真实 ml/model.pkl，为结算界面提供 normal/stuck 推理。",
)

# 本地静态页可能运行在 127.0.0.1、localhost、其他本地端口或 file://。
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


@app.get("/health")
def health() -> dict[str, object]:
    """Report that the service and the real model bundle are ready."""
    return {
        "status": "ok",
        "model": MODEL_NAME,
        "features": list(FEATURE_ORDER),
    }


@app.post("/predict", response_model=PredictResponse)
def predict(payload: PredictRequest) -> PredictResponse:
    """Run one real model inference, timing only preprocessing + prediction."""
    try:
        row = [getattr(payload, feature) for feature in FEATURE_ORDER]
        features = np.asarray([row], dtype=np.float64)
        started = time.perf_counter()
        probabilities = MODEL.predict_proba(features)
        latency_ms = (time.perf_counter() - started) * 1000.0

        if getattr(probabilities, "ndim", 0) != 2 or probabilities.shape[1] != len(MODEL_CLASSES):
            raise ValueError("模型返回的概率矩阵形状不符合预期")
        best_index = int(np.argmax(probabilities[0]))
        prediction = MODEL_CLASS_LABELS[MODEL_CLASSES[best_index]]
        confidence = float(probabilities[0][best_index])
        if not np.isfinite(confidence) or not 0.0 <= confidence <= 1.0:
            raise ValueError("模型返回了无效置信度")
    except Exception as exc:
        raise HTTPException(status_code=500, detail="模型推理失败") from exc

    return PredictResponse(
        prediction=prediction,
        confidence=confidence,
        latency_ms=latency_ms,
        model=MODEL_NAME,
    )
