#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Train and compare models on the M6-1 noisy simulated logs.

数据来源：带噪声模拟日志，用于流程验证和模型对比，不代表真实玩家分布。

Run from the repository root:
    python ml/generate_logs.py
    python ml/train_models.py

Outputs:
    ml/model.pkl
    docs/ml/metrics.json
    docs/ml/model_comparison.md
    docs/ml/confusion_matrix.png
    docs/ml/training_curve.png
"""

from __future__ import annotations

import json
import pickle
import sys
import time
from pathlib import Path
from typing import Any, Callable

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import sklearn
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
)
from sklearn.model_selection import train_test_split
from sklearn.neural_network import MLPClassifier
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

# PyTorch is optional. It is imported only when available; otherwise the
# optional MLP is skipped and this fact is written into the generated reports.
try:
    import torch
    from torch import nn

    TORCH_AVAILABLE = True
except Exception:
    torch = None
    nn = None
    TORCH_AVAILABLE = False

SEED = 42

FEATURES = [
    "time_spent",
    "wrong_answers",
    "npc_talks",
    "move_distance",
    "chests_opened",
    "restarts",
    "hints_used",
    "completed",
]
LABEL_COLUMN = "label"
LABEL_NAMES = ("normal", "stuck")
POSITIVE_LABEL = "stuck"

DATA_SOURCE_NOTE = (
    "数据来源：带噪声模拟日志，用于流程验证和模型对比，不代表真实玩家分布。"
)

ROOT = Path(__file__).resolve().parents[1]
CSV_PATH = ROOT / "data" / "simulated_logs.csv"
MODEL_PATH = ROOT / "ml" / "model.pkl"
DOCS_DIR = ROOT / "docs" / "ml"


def label_to_binary(series: pd.Series) -> np.ndarray:
    """Encode normal/stuck labels as 0/1 (stuck is the positive class)."""
    return (series.astype(str).str.lower() == POSITIVE_LABEL).astype(int).to_numpy()


def load_dataset(path: Path) -> pd.DataFrame:
    if not path.exists():
        raise FileNotFoundError(
            f"未找到数据文件：{path}\n"
            "请先在项目根目录运行：python ml/generate_logs.py"
        )

    df = pd.read_csv(path)
    required = FEATURES + [LABEL_COLUMN]
    missing = [column for column in required if column not in df.columns]
    if missing:
        raise ValueError(f"CSV 缺少字段：{missing}；实际字段：{list(df.columns)}")
    if df[required].isna().any().any():
        raise ValueError("CSV 中存在缺失值，请重新运行 ml/generate_logs.py。")

    non_numeric = [
        column
        for column in FEATURES
        if not pd.api.types.is_numeric_dtype(df[column])
    ]
    if non_numeric:
        raise ValueError(f"特征列必须为数值型，发现非数值列：{non_numeric}")

    labels = df[LABEL_COLUMN].astype(str).str.strip().str.lower()
    invalid = sorted(set(labels) - set(LABEL_NAMES))
    if invalid:
        raise ValueError(f"label 只能是 {LABEL_NAMES}，发现：{invalid}")
    if labels.nunique() != 2:
        raise ValueError("数据中需要同时包含 normal 与 stuck 两个类别。")

    result = df.copy()
    result[LABEL_COLUMN] = labels
    return result


def stratified_split(
    df: pd.DataFrame,
) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    """Return stratified 70% / 15% / 15% train / validation / test splits."""
    train_df, temp_df = train_test_split(
        df,
        test_size=0.30,
        random_state=SEED,
        stratify=df[LABEL_COLUMN],
    )
    val_df, test_df = train_test_split(
        temp_df,
        test_size=0.50,
        random_state=SEED,
        stratify=temp_df[LABEL_COLUMN],
    )
    return train_df.copy(), val_df.copy(), test_df.copy()


def class_counts(df: pd.DataFrame) -> dict[str, int]:
    counts = df[LABEL_COLUMN].value_counts()
    return {name: int(counts.get(name, 0)) for name in LABEL_NAMES}


def compute_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> dict[str, Any]:
    """Compute binary metrics with stuck as the positive class."""
    return {
        "accuracy": float(accuracy_score(y_true, y_pred)),
        "precision": float(
            precision_score(
                y_true, y_pred, pos_label=1, zero_division=0
            )
        ),
        "recall": float(
            recall_score(y_true, y_pred, pos_label=1, zero_division=0)
        ),
        "f1": float(
            f1_score(y_true, y_pred, pos_label=1, zero_division=0)
        ),
        "confusion_matrix": confusion_matrix(
            y_true, y_pred, labels=[0, 1]
        ).tolist(),
        "support": {
            "normal": int(np.sum(y_true == 0)),
            "stuck": int(np.sum(y_true == 1)),
        },
    }


def timed_predict(
    predict_fn: Callable[[pd.DataFrame], np.ndarray],
    frame: pd.DataFrame,
    repeats: int = 30,
) -> tuple[np.ndarray, float, float]:
    """Return predictions and average inference time (ms/call, ms/sample)."""
    predictions = predict_fn(frame)  # warm-up
    start = time.perf_counter()
    for _ in range(repeats):
        predictions = predict_fn(frame)
    elapsed = time.perf_counter() - start
    ms_per_call = elapsed / repeats * 1000.0
    ms_per_sample = ms_per_call / len(frame)
    return predictions, ms_per_call, ms_per_sample


def make_sklearn_models() -> list[dict[str, Any]]:
    return [
        {
            "key": "logistic_regression",
            "display_name": "逻辑回归",
            "plot_name": "Logistic regression",
            "note": "StandardScaler + LogisticRegression",
            "pipeline": Pipeline(
                [
                    ("scaler", StandardScaler()),
                    (
                        "clf",
                        LogisticRegression(max_iter=1000, random_state=SEED),
                    ),
                ]
            ),
        },
        {
            "key": "random_forest",
            "display_name": "随机森林",
            "plot_name": "Random forest",
            "note": "StandardScaler + RandomForestClassifier(n_estimators=300)",
            "pipeline": Pipeline(
                [
                    ("scaler", StandardScaler()),
                    (
                        "clf",
                        RandomForestClassifier(
                            n_estimators=300,
                            random_state=SEED,
                            n_jobs=1,
                        ),
                    ),
                ]
            ),
        },
        {
            "key": "mlp",
            "display_name": "MLP（sklearn）",
            "plot_name": "MLP (sklearn)",
            "note": (
                "StandardScaler + MLPClassifier("
                "hidden_layer_sizes=(32, 16), max_iter=600)"
            ),
            "pipeline": Pipeline(
                [
                    ("scaler", StandardScaler()),
                    (
                        "clf",
                        MLPClassifier(
                            hidden_layer_sizes=(32, 16),
                            activation="relu",
                            solver="adam",
                            alpha=1e-3,
                            batch_size=64,
                            learning_rate_init=1e-3,
                            max_iter=600,
                            random_state=SEED,
                        ),
                    ),
                ]
            ),
        },
    ]


def evaluate_sklearn_model(
    spec: dict[str, Any],
    train_df: pd.DataFrame,
    val_df: pd.DataFrame,
    test_df: pd.DataFrame,
) -> tuple[dict[str, Any], dict[str, Any], list[float] | None]:
    pipeline: Pipeline = spec["pipeline"]
    y_train = label_to_binary(train_df[LABEL_COLUMN])
    y_val = label_to_binary(val_df[LABEL_COLUMN])
    y_test = label_to_binary(test_df[LABEL_COLUMN])

    fit_start = time.perf_counter()
    pipeline.fit(train_df[FEATURES], y_train)
    fit_time = time.perf_counter() - fit_start

    val_pred = pipeline.predict(val_df[FEATURES])
    test_pred, ms_call, ms_sample = timed_predict(
        lambda frame: pipeline.predict(frame[FEATURES]),
        test_df,
    )

    loss_curve: list[float] | None = None
    if spec["key"] == "mlp":
        loss_curve = [
            float(value)
            for value in pipeline.named_steps["clf"].loss_curve_
        ]

    result = {
        "key": spec["key"],
        "display_name": spec["display_name"],
        "plot_name": spec["plot_name"],
        "note": spec["note"],
        "model_type": "sklearn_pipeline",
        "fit_time_s": float(fit_time),
        "inference_ms_per_call": float(ms_call),
        "inference_ms_per_sample": float(ms_sample),
        "validation": compute_metrics(y_val, val_pred),
        "test": compute_metrics(y_test, test_pred),
    }
    artifact = {"kind": "sklearn_pipeline", "pipeline": pipeline}
    return result, artifact, loss_curve


def build_torch_model(input_dim: int) -> Any:
    return nn.Sequential(
        nn.Linear(input_dim, 32),
        nn.ReLU(),
        nn.Linear(32, 16),
        nn.ReLU(),
        nn.Linear(16, 2),
    )


def train_torch_model(
    train_df: pd.DataFrame,
    val_df: pd.DataFrame,
    seed: int,
    epochs: int = 300,
) -> dict[str, Any]:
    """Train a small optional PyTorch MLP and return its fitted artifacts."""
    torch.manual_seed(seed)
    scaler = StandardScaler().fit(train_df[FEATURES])

    x_train = torch.tensor(
        scaler.transform(train_df[FEATURES]), dtype=torch.float32
    )
    y_train = torch.tensor(
        label_to_binary(train_df[LABEL_COLUMN]), dtype=torch.long
    )
    x_val = torch.tensor(
        scaler.transform(val_df[FEATURES]), dtype=torch.float32
    )
    y_val = torch.tensor(
        label_to_binary(val_df[LABEL_COLUMN]), dtype=torch.long
    )

    model = build_torch_model(len(FEATURES))
    criterion = nn.CrossEntropyLoss()
    optimizer = torch.optim.Adam(
        model.parameters(), lr=0.01, weight_decay=1e-4
    )

    train_losses: list[float] = []
    val_losses: list[float] = []
    for _ in range(epochs):
        model.train()
        optimizer.zero_grad()
        loss = criterion(model(x_train), y_train)
        loss.backward()
        optimizer.step()
        train_losses.append(float(loss.item()))

        model.eval()
        with torch.no_grad():
            val_loss = criterion(model(x_val), y_val)
        val_losses.append(float(val_loss.item()))

    def predict_frame(frame: pd.DataFrame) -> np.ndarray:
        model.eval()
        features = torch.tensor(
            scaler.transform(frame[FEATURES]), dtype=torch.float32
        )
        with torch.no_grad():
            logits = model(features)
        return torch.argmax(logits, dim=1).cpu().numpy()

    return {
        "model": model,
        "scaler": scaler,
        "predict": predict_frame,
        "train_loss": train_losses,
        "val_loss": val_losses,
    }


def evaluate_torch_model(
    torch_result: dict[str, Any],
    val_df: pd.DataFrame,
    test_df: pd.DataFrame,
    fit_time: float,
) -> dict[str, Any]:
    predict_fn = torch_result["predict"]
    y_val = label_to_binary(val_df[LABEL_COLUMN])
    y_test = label_to_binary(test_df[LABEL_COLUMN])

    val_pred = predict_fn(val_df)
    test_pred, ms_call, ms_sample = timed_predict(predict_fn, test_df)

    return {
        "key": "torch_mlp",
        "display_name": "PyTorch MLP（可选）",
        "plot_name": "MLP (PyTorch, optional)",
        "note": (
            f"StandardScaler + PyTorch 小 MLP"
            f"（{len(FEATURES)}-32-16-2，300 epochs）"
        ),
        "model_type": "pytorch_mlp",
        "fit_time_s": float(fit_time),
        "inference_ms_per_call": float(ms_call),
        "inference_ms_per_sample": float(ms_sample),
        "validation": compute_metrics(y_val, val_pred),
        "test": compute_metrics(y_test, test_pred),
    }


def plot_confusion_matrices(
    results: list[dict[str, Any]],
    best_key: str,
    path: Path,
) -> None:
    cols = 2
    rows = (len(results) + cols - 1) // cols
    fig, axes = plt.subplots(
        rows,
        cols,
        figsize=(5.4 * cols, 4.6 * rows),
        squeeze=False,
    )
    axes_flat = axes.ravel()

    for ax, result in zip(axes_flat, results):
        cm = np.asarray(result["test"]["confusion_matrix"])
        ax.imshow(cm, interpolation="nearest", cmap="Blues")
        threshold = cm.max() / 2.0 if cm.size else 0.0
        for i in range(cm.shape[0]):
            for j in range(cm.shape[1]):
                ax.text(
                    j,
                    i,
                    f"{int(cm[i, j])}",
                    ha="center",
                    va="center",
                    color="white" if cm[i, j] > threshold else "black",
                    fontsize=11,
                )
        ax.set_xticks([0, 1])
        ax.set_xticklabels(list(LABEL_NAMES))
        ax.set_yticks([0, 1])
        ax.set_yticklabels(list(LABEL_NAMES))
        ax.set_xlabel("Predicted")
        ax.set_ylabel("True")
        title = result["plot_name"]
        if result["key"] == best_key:
            title += " (best)"
        ax.set_title(title, fontsize=10)

    for ax in axes_flat[len(results):]:
        ax.axis("off")

    fig.suptitle(
        "Test-set confusion matrices (rows = true, columns = predicted)",
        fontsize=12,
    )
    fig.tight_layout()
    fig.savefig(path, dpi=150)
    plt.close(fig)


def plot_training_curves(
    training_history: dict[str, Any],
    path: Path,
    torch_skipped: bool,
) -> None:
    sklearn_loss = training_history.get("sklearn_mlp_train_loss", [])
    torch_train = training_history.get("torch_train_loss", [])
    torch_val = training_history.get("torch_val_loss", [])
    has_torch = bool(torch_train)

    if not sklearn_loss and not has_torch:
        fig, ax = plt.subplots(figsize=(7, 4.2))
        ax.text(
            0.5,
            0.5,
            "No loss curve recorded",
            ha="center",
            va="center",
            transform=ax.transAxes,
        )
        ax.axis("off")
        fig.tight_layout()
        fig.savefig(path, dpi=150)
        plt.close(fig)
        return

    panel_count = int(bool(sklearn_loss)) + int(has_torch)
    fig, axes = plt.subplots(
        1,
        panel_count,
        figsize=(6.5 * panel_count, 4.2),
        squeeze=False,
    )
    panel_axes = axes[0]
    ax_index = 0

    if sklearn_loss:
        ax = panel_axes[ax_index]
        ax_index += 1
        epochs = np.arange(1, len(sklearn_loss) + 1)
        ax.plot(epochs, sklearn_loss, label="train loss", color="#1f77b4")
        ax.set_title("sklearn MLPClassifier training loss")
        ax.set_xlabel("Epoch")
        ax.set_ylabel("Loss")
        ax.grid(True, alpha=0.3)
        ax.legend()
        if torch_skipped:
            ax.text(
                0.99,
                0.97,
                "PyTorch not used",
                transform=ax.transAxes,
                ha="right",
                va="top",
                fontsize=8,
                alpha=0.6,
            )

    if has_torch:
        ax = panel_axes[ax_index]
        epochs = np.arange(1, len(torch_train) + 1)
        ax.plot(epochs, torch_train, label="train loss", color="#ff7f0e")
        ax.plot(epochs, torch_val, label="validation loss", color="#2ca02c")
        ax.set_title("PyTorch MLP training / validation loss")
        ax.set_xlabel("Epoch")
        ax.set_ylabel("Loss")
        ax.grid(True, alpha=0.3)
        ax.legend()

    fig.tight_layout()
    fig.savefig(path, dpi=150)
    plt.close(fig)


def write_markdown(
    path: Path,
    payload: dict[str, Any],
    results: list[dict[str, Any]],
    best: dict[str, Any],
    training_history: dict[str, Any],
) -> None:
    dataset = payload["dataset"]
    split = payload["split"]
    lines: list[str] = []
    lines.append("# M6-1 模拟日志多模型训练与评估")
    lines.append("")
    lines.append(f"> {DATA_SOURCE_NOTE}")
    lines.append("")
    lines.append("本文件由 `ml/train_models.py` 自动生成。")
    lines.append("")
    lines.append("## 数据与划分")
    lines.append("")
    lines.append(
        f"- 数据集：`{dataset['path']}`，共 {dataset['n_samples']} 条；"
        f"normal={dataset['label_counts']['normal']}，"
        f"stuck={dataset['label_counts']['stuck']}。"
    )
    lines.append(
        "- 特征（固定顺序）："
        + "、".join(f"`{feature}`" for feature in dataset["features"])
        + "。"
    )
    lines.append(
        "- 标签：`normal` / `stuck`（模型内部编码 normal=0、stuck=1，"
        "positive=stuck）。"
    )
    lines.append(
        f"- 分层划分：70% / 15% / 15%（random_state={SEED}）；"
        f"训练/验证/测试 = {split['sizes']['train']} / "
        f"{split['sizes']['validation']} / {split['sizes']['test']}。"
    )
    lines.append(
        "- 划分后类别数："
        f"train(normal={split['class_counts']['train']['normal']}, "
        f"stuck={split['class_counts']['train']['stuck']})；"
        f"validation(normal={split['class_counts']['validation']['normal']}, "
        f"stuck={split['class_counts']['validation']['stuck']})；"
        f"test(normal={split['class_counts']['test']['normal']}, "
        f"stuck={split['class_counts']['test']['stuck']})。"
    )
    lines.append(f"- 预处理：{payload['preprocessing']}")
    lines.append(
        "- 模型选择：按验证集 F1 选择最佳模型；F1 相同时比较验证集 Accuracy；"
        "测试集只用于最终报告。"
    )
    lines.append("")
    lines.append("## 模型对比")
    lines.append("")
    lines.append(
        "Precision / Recall / F1 均以 `stuck` 为正类；"
        "推理耗时在测试集上重复预测后取平均。"
    )
    lines.append("")
    lines.append(
        "| 模型 | 验证 Accuracy | 验证 Precision | 验证 Recall | 验证 F1 "
        "| 测试 Accuracy | 测试 Precision | 测试 Recall | 测试 F1 "
        "| 推理耗时 (ms/样本) | 拟合耗时 (s) |"
    )
    lines.append("|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|")

    for result in results:
        name = result["display_name"]
        if result["key"] == best["key"]:
            name += "（最佳）"
        val = result["validation"]
        test = result["test"]
        lines.append(
            "| {name} | {va:.3f} | {vp:.3f} | {vr:.3f} | {vf:.3f} "
            "| {ta:.3f} | {tp:.3f} | {tr:.3f} | {tf:.3f} "
            "| {ms:.4f} | {fit:.3f} |".format(
                name=name,
                va=val["accuracy"],
                vp=val["precision"],
                vr=val["recall"],
                vf=val["f1"],
                ta=test["accuracy"],
                tp=test["precision"],
                tr=test["recall"],
                tf=test["f1"],
                ms=result["inference_ms_per_sample"],
                fit=result["fit_time_s"],
            )
        )

    lines.append("")
    lines.append(
        f"最佳模型：**{best['display_name']}**"
        f"（模型 key：`{best['key']}`，按验证集 F1 选出）。"
    )
    lines.append("")
    lines.append("## 混淆矩阵")
    lines.append("")
    lines.append(
        "各模型测试集混淆矩阵见 `docs/ml/confusion_matrix.png`；"
        "最佳模型的数值如下（行=真实，列=预测）："
    )
    lines.append("")
    lines.append("| 真实 \\ 预测 | normal | stuck |")
    lines.append("|---|---:|---:|")
    cm = best["test"]["confusion_matrix"]
    lines.append(f"| normal | {cm[0][0]} | {cm[0][1]} |")
    lines.append(f"| stuck | {cm[1][0]} | {cm[1][1]} |")
    lines.append("")
    lines.append("## 训练曲线")
    lines.append("")
    curve_text = (
        "`docs/ml/training_curve.png`：sklearn MLPClassifier 的 loss 曲线"
    )
    if training_history.get("torch_train_loss"):
        curve_text += "；PyTorch 小 MLP 同时记录了训练 loss 与验证 loss。"
    else:
        curve_text += "。"
    lines.append(curve_text)
    lines.append("")

    skipped = payload["skipped_models"]
    if skipped:
        lines.append("## 跳过的可选模型")
        lines.append("")
        for item in skipped:
            lines.append(f"- `{item['model']}`：{item['reason']}")
        lines.append("")
    else:
        lines.append("## 可选模型")
        lines.append("")
        lines.append("- PyTorch 已安装，PyTorch 小 MLP 已参与训练与对比。")
        lines.append("")

    lines.append("## 输出文件")
    lines.append("")
    lines.append("- 最佳模型：`ml/model.pkl`")
    lines.append("- 指标 JSON：`docs/ml/metrics.json`")
    lines.append("- 模型对比表：`docs/ml/model_comparison.md`")
    lines.append("- 混淆矩阵图：`docs/ml/confusion_matrix.png`")
    lines.append("- 训练曲线：`docs/ml/training_curve.png`")
    lines.append("")
    lines.append("## 加载最佳模型")
    lines.append("")
    lines.append("```python")
    lines.append("import pickle")
    lines.append("import pandas as pd")
    lines.append("")
    lines.append('with open("ml/model.pkl", "rb") as f:')
    lines.append("    bundle = pickle.load(f)")
    lines.append("")
    lines.append(
        'X = pd.DataFrame([[0.0] * len(bundle["features"])], '
        'columns=bundle["features"])'
    )
    lines.append('if bundle["model_type"] == "sklearn_pipeline":')
    lines.append('    pred = bundle["model"].predict(X)')
    lines.append("else:")
    lines.append("    import torch")
    lines.append("    with torch.no_grad():")
    lines.append(
        '        logits = bundle["model"]('
        'torch.tensor(bundle["scaler"].transform(X), '
        "dtype=torch.float32))"
    )
    lines.append("        pred = logits.argmax(dim=1).numpy()")
    lines.append('print(bundle["label_names"][int(pred[0])])')
    lines.append("```")
    lines.append("")
    lines.append("## 复现命令（项目根目录）")
    lines.append("")
    lines.append("```bash")
    lines.append("pip install -r ml/requirements.txt")
    lines.append("python ml/generate_logs.py")
    lines.append("python ml/train_models.py")
    lines.append("```")
    lines.append("")

    env = payload["environment"]
    env_text = (
        f"- 环境：Python {env['python']}, numpy {env['numpy']}, "
        f"pandas {env['pandas']}, scikit-learn {env['scikit_learn']}, "
        f"matplotlib {env['matplotlib']}"
    )
    if env.get("torch"):
        env_text += f", torch {env['torch']}"
    else:
        env_text += ", torch 未安装"
    lines.append(env_text)
    lines.append("")

    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def main() -> None:
    df = load_dataset(CSV_PATH)
    train_df, val_df, test_df = stratified_split(df)

    results: list[dict[str, Any]] = []
    artifacts: dict[str, dict[str, Any]] = {}
    training_history: dict[str, Any] = {}

    for spec in make_sklearn_models():
        result, artifact, loss_curve = evaluate_sklearn_model(
            spec, train_df, val_df, test_df
        )
        results.append(result)
        artifacts[result["key"]] = artifact
        if loss_curve is not None:
            training_history["sklearn_mlp_train_loss"] = loss_curve
        print(
            f"[完成] {result['display_name']}: "
            f"val F1={result['validation']['f1']:.3f}, "
            f"test F1={result['test']['f1']:.3f}"
        )

    torch_result: dict[str, Any] | None = None
    skipped_models: list[dict[str, str]] = []

    if TORCH_AVAILABLE:
        try:
            fit_start = time.perf_counter()
            torch_result = train_torch_model(train_df, val_df, seed=SEED)
            torch_fit_time = time.perf_counter() - fit_start
            torch_metrics = evaluate_torch_model(
                torch_result, val_df, test_df, torch_fit_time
            )
            results.append(torch_metrics)
            artifacts["torch_mlp"] = {
                "kind": "pytorch_mlp",
                "model": torch_result["model"],
                "scaler": torch_result["scaler"],
            }
            training_history["torch_train_loss"] = torch_result["train_loss"]
            training_history["torch_val_loss"] = torch_result["val_loss"]
            print(
                f"[完成] {torch_metrics['display_name']}: "
                f"val F1={torch_metrics['validation']['f1']:.3f}, "
                f"test F1={torch_metrics['test']['f1']:.3f}"
            )
        except Exception as exc:
            torch_result = None
            skipped_models.append(
                {
                    "model": "pytorch_mlp",
                    "reason": (
                        "PyTorch 已安装但训练失败，已跳过："
                        f"{type(exc).__name__}: {exc}"
                    ),
                }
            )
            print(f"[跳过] PyTorch MLP：训练失败（{type(exc).__name__}）。")
    else:
        skipped_models.append(
            {
                "model": "pytorch_mlp",
                "reason": "PyTorch 未安装，已自动跳过。",
            }
        )
        print("[跳过] PyTorch MLP：未安装。")

    best = sorted(
        results,
        key=lambda item: (
            -item["validation"]["f1"],
            -item["validation"]["accuracy"],
            item["key"],
        ),
    )[0]
    best_key = best["key"]

    split_info = {
        "method": (
            "两次 train_test_split，stratify=label，random_state="
            f"{SEED}"
        ),
        "ratios": {"train": 0.70, "validation": 0.15, "test": 0.15},
        "sizes": {
            "train": int(len(train_df)),
            "validation": int(len(val_df)),
            "test": int(len(test_df)),
        },
        "class_counts": {
            "train": class_counts(train_df),
            "validation": class_counts(val_df),
            "test": class_counts(test_df),
        },
    }

    models_payload = {
        result["key"]: {
            "display_name": result["display_name"],
            "note": result["note"],
            "model_type": result["model_type"],
            "fit_time_s": result["fit_time_s"],
            "inference_ms_per_call": result["inference_ms_per_call"],
            "inference_ms_per_sample": result["inference_ms_per_sample"],
            "validation": result["validation"],
            "test": result["test"],
        }
        for result in results
    }

    payload = {
        "data_source_note": DATA_SOURCE_NOTE,
        "dataset": {
            "path": CSV_PATH.relative_to(ROOT).as_posix(),
            "n_samples": int(len(df)),
            "features": FEATURES,
            "label_column": LABEL_COLUMN,
            "label_values": list(LABEL_NAMES),
            "label_encoding": {"normal": 0, "stuck": 1},
            "label_counts": class_counts(df),
        },
        "split": split_info,
        "preprocessing": (
            "StandardScaler，仅在训练集上拟合；所有模型均使用该预处理。"
        ),
        "confusion_matrix_layout": {
            "rows": "true label",
            "columns": "predicted label",
            "order": list(LABEL_NAMES),
        },
        "selection": {
            "metric": "validation_f1",
            "tie_breaker": "validation_accuracy",
            "best_model": best["key"],
            "best_model_display_name": best["display_name"],
        },
        "models": models_payload,
        "training_history": training_history,
        "skipped_models": skipped_models,
        "environment": {
            "python": sys.version.split()[0],
            "numpy": np.__version__,
            "pandas": pd.__version__,
            "scikit_learn": sklearn.__version__,
            "matplotlib": matplotlib.__version__,
            "torch": (
                getattr(torch, "__version__", None)
                if TORCH_AVAILABLE
                else None
            ),
        },
        "artifacts": {
            "model": MODEL_PATH.relative_to(ROOT).as_posix(),
            "metrics": (DOCS_DIR / "metrics.json").relative_to(ROOT).as_posix(),
            "model_comparison": (
                DOCS_DIR / "model_comparison.md"
            ).relative_to(ROOT).as_posix(),
            "confusion_matrix": (
                DOCS_DIR / "confusion_matrix.png"
            ).relative_to(ROOT).as_posix(),
            "training_curve": (
                DOCS_DIR / "training_curve.png"
            ).relative_to(ROOT).as_posix(),
        },
    }

    DOCS_DIR.mkdir(parents=True, exist_ok=True)
    MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)

    plot_confusion_matrices(
        results,
        best_key,
        DOCS_DIR / "confusion_matrix.png",
    )
    plot_training_curves(
        training_history,
        DOCS_DIR / "training_curve.png",
        torch_skipped=torch_result is None,
    )
    (DOCS_DIR / "metrics.json").write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    write_markdown(
        DOCS_DIR / "model_comparison.md",
        payload,
        results,
        best,
        training_history,
    )

    bundle: dict[str, Any] = {
        "model_type": best["model_type"],
        "best_model": best["key"],
        "best_model_display_name": best["display_name"],
        "selected_by": {
            "metric": "validation_f1",
            "tie_breaker": "validation_accuracy",
        },
        "features": FEATURES,
        "label_column": LABEL_COLUMN,
        "label_names": list(LABEL_NAMES),
        "label_encoding": {"normal": 0, "stuck": 1},
        "positive_label": POSITIVE_LABEL,
        "preprocessing": "StandardScaler fitted on the training split only",
        "seed": SEED,
        "data_source_note": DATA_SOURCE_NOTE,
        "validation": best["validation"],
        "test": best["test"],
        "inference_ms_per_sample": best["inference_ms_per_sample"],
    }
    best_artifact = artifacts[best["key"]]
    if best_artifact["kind"] == "sklearn_pipeline":
        bundle["model"] = best_artifact["pipeline"]
    else:
        bundle["model"] = best_artifact["model"]
        bundle["scaler"] = best_artifact["scaler"]

    with MODEL_PATH.open("wb") as file:
        pickle.dump(bundle, file, protocol=pickle.HIGHEST_PROTOCOL)

    print(DATA_SOURCE_NOTE)
    print(
        f"数据集：{len(df)} 条；train/val/test = "
        f"{len(train_df)}/{len(val_df)}/{len(test_df)}"
    )
    for result in results:
        print(
            f"[{result['display_name']}] "
            f"val F1={result['validation']['f1']:.3f}, "
            f"test Acc={result['test']['accuracy']:.3f}, "
            f"test F1={result['test']['f1']:.3f}"
        )
    print(f"最佳模型（验证集 F1）：{best['display_name']} -> {MODEL_PATH}")
    print(
        "输出文件："
        f"{DOCS_DIR / 'metrics.json'}、"
        f"{DOCS_DIR / 'model_comparison.md'}、"
        f"{DOCS_DIR / 'confusion_matrix.png'}、"
        f"{DOCS_DIR / 'training_curve.png'}"
    )


if __name__ == "__main__":
    main()
