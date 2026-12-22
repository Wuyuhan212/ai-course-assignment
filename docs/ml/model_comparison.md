# M6-1 模拟日志多模型训练与评估

> 数据来源：带噪声模拟日志，用于流程验证和模型对比，不代表真实玩家分布。

本文件由 `ml/train_models.py` 自动生成。

## 数据与划分

- 数据集：`data/simulated_logs.csv`，共 900 条；normal=476，stuck=424。
- 特征（固定顺序）：`time_spent`、`wrong_answers`、`npc_talks`、`move_distance`、`chests_opened`、`restarts`、`hints_used`、`completed`。
- 标签：`normal` / `stuck`（模型内部编码 normal=0、stuck=1，positive=stuck）。
- 分层划分：70% / 15% / 15%（random_state=42）；训练/验证/测试 = 630 / 135 / 135。
- 划分后类别数：train(normal=333, stuck=297)；validation(normal=71, stuck=64)；test(normal=72, stuck=63)。
- 预处理：StandardScaler，仅在训练集上拟合；所有模型均使用该预处理。
- 模型选择：按验证集 F1 选择最佳模型；F1 相同时比较验证集 Accuracy；测试集只用于最终报告。

## 模型对比

Precision / Recall / F1 均以 `stuck` 为正类；推理耗时在测试集上重复预测后取平均。

| 模型 | 验证 Accuracy | 验证 Precision | 验证 Recall | 验证 F1 | 测试 Accuracy | 测试 Precision | 测试 Recall | 测试 F1 | 推理耗时 (ms/样本) | 拟合耗时 (s) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 逻辑回归（最佳） | 0.748 | 0.750 | 0.703 | 0.726 | 0.785 | 0.774 | 0.762 | 0.768 | 0.0059 | 0.006 |
| 随机森林 | 0.696 | 0.677 | 0.688 | 0.682 | 0.748 | 0.716 | 0.762 | 0.738 | 0.0785 | 0.278 |
| MLP（sklearn） | 0.696 | 0.695 | 0.641 | 0.667 | 0.719 | 0.698 | 0.698 | 0.698 | 0.0065 | 0.920 |
| PyTorch MLP（可选） | 0.689 | 0.672 | 0.672 | 0.672 | 0.704 | 0.689 | 0.667 | 0.677 | 0.0058 | 1.322 |

最佳模型：**逻辑回归**（模型 key：`logistic_regression`，按验证集 F1 选出）。

## 混淆矩阵

各模型测试集混淆矩阵见 `docs/ml/confusion_matrix.png`；最佳模型的数值如下（行=真实，列=预测）：

| 真实 \ 预测 | normal | stuck |
|---|---:|---:|
| normal | 58 | 14 |
| stuck | 15 | 48 |

## 训练曲线

`docs/ml/training_curve.png`：sklearn MLPClassifier 的 loss 曲线；PyTorch 小 MLP 同时记录了训练 loss 与验证 loss。

## 可选模型

- PyTorch 已安装，PyTorch 小 MLP 已参与训练与对比。

## 输出文件

- 最佳模型：`ml/model.pkl`
- 指标 JSON：`docs/ml/metrics.json`
- 模型对比表：`docs/ml/model_comparison.md`
- 混淆矩阵图：`docs/ml/confusion_matrix.png`
- 训练曲线：`docs/ml/training_curve.png`

## 加载最佳模型

```python
import pickle
import pandas as pd

with open("ml/model.pkl", "rb") as f:
    bundle = pickle.load(f)

X = pd.DataFrame([[0.0] * len(bundle["features"])], columns=bundle["features"])
if bundle["model_type"] == "sklearn_pipeline":
    pred = bundle["model"].predict(X)
else:
    import torch
    with torch.no_grad():
        logits = bundle["model"](torch.tensor(bundle["scaler"].transform(X), dtype=torch.float32))
        pred = logits.argmax(dim=1).numpy()
print(bundle["label_names"][int(pred[0])])
```

## 复现命令（项目根目录）

```bash
pip install -r ml/requirements.txt
python ml/generate_logs.py
python ml/train_models.py
```

- 环境：Python 3.10.22, numpy 2.2.6, pandas 2.3.3, scikit-learn 1.7.2, matplotlib 3.10.9, torch 2.14.1+cpu

