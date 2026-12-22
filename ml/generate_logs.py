#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Generate reproducible noisy simulated logs for the M6-1 ML workflow.

数据来源：带噪声模拟日志，用于流程验证和模型对比，不代表真实玩家分布。

Design:
* Every row has a hidden latent state ("stuck tendency") that is never written
  to the CSV.
* The label is determined by that latent state plus independent random label
  noise. No visible feature is used to define the label.
* Visible features are generated from the same latent state plus their own
  noise, so ``normal`` and ``stuck`` sessions overlap and model comparison is
  meaningful.

Run from the repository root:
    python ml/generate_logs.py
"""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np
import pandas as pd

SEED = 42
DEFAULT_N = 900

# Fixed feature order required by Issue #45.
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

DATA_SOURCE_NOTE = (
    "数据来源：带噪声模拟日志，用于流程验证和模型对比，不代表真实玩家分布。"
)

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_OUTPUT = ROOT / "data" / "simulated_logs.csv"


def _clip_and_round(values: np.ndarray, lo: float, hi: float, digits: int | None = None) -> np.ndarray:
    """Clip values to [lo, hi] and round them to integers or decimals."""
    values = np.clip(values, lo, hi)
    if digits is None:
        return np.rint(values).astype(np.int64)
    return np.round(values, digits)


def generate_dataset(n: int = DEFAULT_N, seed: int = SEED) -> pd.DataFrame:
    """Return n simulated log rows with the fixed feature/label column order."""
    if n < 800 or n > 1000:
        raise ValueError("n 必须在 800~1000 之间（Issue #45 要求）。")

    rng = np.random.default_rng(seed)

    # Hidden state: higher values mean a stronger tendency to get stuck.
    # It is used to generate both features and the label, but is never exported.
    latent_stuck = rng.normal(loc=0.0, scale=1.0, size=n)

    # Label = hidden latent state + independent random noise.
    # This deliberately creates label noise and class overlap instead of
    # defining labels with visible-feature hard thresholds.
    label_noise = rng.normal(loc=0.0, scale=0.70, size=n)
    is_stuck = (latent_stuck + label_noise > 0.0).astype(np.int64)

    time_spent = np.exp(
        6.10 + 0.30 * latent_stuck + rng.normal(0.0, 0.22, size=n)
    )
    time_spent = _clip_and_round(time_spent, 90, 1800)

    wrong_answers = rng.poisson(np.exp(0.55 + 0.55 * latent_stuck))
    wrong_answers = np.clip(wrong_answers, 0, 12)

    npc_talks = rng.poisson(np.exp(0.85 + 0.20 * latent_stuck))
    npc_talks = np.clip(npc_talks, 0, 10)

    move_distance = np.exp(
        6.40 + 0.30 * latent_stuck + rng.normal(0.0, 0.28, size=n)
    )
    move_distance = _clip_and_round(move_distance, 80, 6000, digits=1)

    # Keep completed and chests_opened logically consistent:
    # completed == 1 implies all five chests were opened.
    completion_probability = 1.0 / (
        1.0 + np.exp(-(0.90 - 1.10 * latent_stuck))
    )
    completed = (rng.random(n) < completion_probability).astype(np.int64)
    partial_chest_probability = 1.0 / (
        1.0 + np.exp(-(0.90 - 0.35 * latent_stuck))
    )
    partial_chests = rng.binomial(4, partial_chest_probability)
    chests_opened = np.where(completed == 1, 5, partial_chests).astype(np.int64)

    restarts = rng.poisson(np.exp(-0.20 + 0.75 * latent_stuck))
    restarts = np.clip(restarts, 0, 8)

    hints_used = rng.poisson(np.exp(0.30 + 0.60 * latent_stuck))
    hints_used = np.clip(hints_used, 0, 10)

    df = pd.DataFrame(
        {
            "time_spent": time_spent,
            "wrong_answers": wrong_answers,
            "npc_talks": npc_talks,
            "move_distance": move_distance,
            "chests_opened": chests_opened,
            "restarts": restarts,
            "hints_used": hints_used,
            "completed": completed,
        }
    )
    df[LABEL_COLUMN] = np.where(is_stuck == 1, LABEL_NAMES[1], LABEL_NAMES[0])
    return df[FEATURES + [LABEL_COLUMN]]


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="生成 800~1000 条带噪声模拟日志（M6-1，固定随机种子可复现）。"
    )
    parser.add_argument(
        "--n",
        type=int,
        default=DEFAULT_N,
        help="样本数，范围 800~1000，默认 900",
    )
    parser.add_argument("--seed", type=int, default=SEED, help="随机种子，默认 42")
    parser.add_argument(
        "--output",
        type=Path,
        default=DEFAULT_OUTPUT,
        help="输出 CSV 路径，默认 data/simulated_logs.csv",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    df = generate_dataset(n=args.n, seed=args.seed)

    output_path = args.output.expanduser().resolve()
    output_path.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(output_path, index=False, encoding="utf-8")

    counts = df[LABEL_COLUMN].value_counts().to_dict()
    print(DATA_SOURCE_NOTE)
    print(f"已生成 {len(df)} 条模拟日志：{output_path}")
    print("字段顺序：" + ", ".join(df.columns))
    print(
        "标签分布：normal={normal}, stuck={stuck}".format(
            normal=int(counts.get("normal", 0)),
            stuck=int(counts.get("stuck", 0)),
        )
    )
    print(f"随机种子：{args.seed}（重复运行可复现）")


if __name__ == "__main__":
    main()
