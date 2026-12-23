# 校园寻宝：星图谜踪

一个用 **Three.js r128** 制作的纯静态 3D 校园寻宝解谜游戏：在程序化低模校园中探索，向校园里的引路人打听线索，找到五只宝箱，解开五道谜题，集齐五角星图。核心游戏无需后端即可完整游玩；可选的本地 FastAPI 推理后端会在通关结算时给出 AI 评估。

[**在线试玩**](https://Wuyuhan212.github.io/ai-course-assignment/) · [仓库](https://github.com/Wuyuhan212/ai-course-assignment) · [M5-1 测试报告](docs/M5-1-test-report.md)

![游戏实际运行截图（桌面 1440×900）](docs/game-screenshot.png)

## 项目简介与玩法

星图社在校园里留下五只宝箱，每只宝箱封存着一角星图，五位校园引路人各守着一只宝箱的线索。

1. 阅读三页开场剧情（可跳过）。
2. 在 3D 校园中自由移动，按画面提示与 5 位 NPC 交谈，获取两级宝箱位置线索。
3. 找到 5 只宝箱（图书馆、教学大楼、体育馆、荔园学生宿舍、岁月湖餐厅附近），靠近后按 `E` 或点击屏幕提示打开谜题。
4. 答对谜题即可开箱并获得一角星图碎片；答错可无限重试，也可以使用两级提示。
5. 集齐 5/5 后进入结局与通关结算（Game Over 页面），可重新开始或重置进度。

谜题共 5 道：文字谜语（字里的光）、数字密码（星轨密码）、地图坐标（方格里的星位）、逻辑选择（四楼住着谁）、顺序排列（最后一条星轨）。游戏进度与音频偏好保存在浏览器 `localStorage` 中，刷新页面后可恢复。

## 平台支持

本项目是**桌面网页端游戏**，推荐使用桌面 Chrome / Edge 与键盘鼠标游玩：使用键盘 `WASD`/方向键移动、`E` 交互。键鼠是主要操作方式，完整流程已在桌面 1440×900 视口下验证。

手机/窄屏端不保证完整移动与完整通关，**不作为正式支持平台**。现有触屏仅提供基础交互（如单指拖动镜头、点击界面）；390×844 视口下仅验证了页面可打开、可查看及这些基础交互，不代表完整操作支持。触屏设备未做虚拟摇杆适配，也未提供其他触屏移动操控，不计划新增手机端完整操控。

## 在线试玩

<https://Wuyuhan212.github.io/ai-course-assignment/>

- 由 `main` 分支通过 GitHub Actions 自动部署到 GitHub Pages，使用 HTTPS。
- 首次进入后需要点击或按键一次才会播放背景音乐（浏览器自动播放策略）。
- GitHub Pages 仅托管纯静态前端，**不能运行 Python / FastAPI 后端**，也不能自动启动本机 `127.0.0.1:8000`。直接访问在线试玩并完成 Game Over 时，“本局评估”卡片会显示“模型服务未连接”的降级提示，不会产生预测值；真实模型评估需按“AI 辅助评估”在本地启动后端演示，或自行另行部署后端。

## 操作说明

### 键盘与鼠标

| 操作 | 按键 / 方式 |
| --- | --- |
| 移动 | `W` `A` `S` `D` 或方向键（相对相机朝向移动；斜向不加速） |
| 环绕镜头 | 在画布上按住鼠标左键拖动 |
| 缩放镜头 | 鼠标滚轮（距离限制 12–46） |
| 与 NPC 交谈 / 调查宝箱 | 靠近后按 `E`，或直接点击屏幕上的交互提示 |
| 提交谜题答案 | 在输入框中按 `Enter`，或点击「提交答案」 |
| 关闭对话 / 谜题弹窗 | `Esc` 或点击关闭按钮 |
| 开场剧情 | `←` / `→` 翻页，`Esc` 跳过；也可点击「跳过开场」 |
| 切换时段 | `T` 或右上角时段按钮（早晨 → 黄昏 → 夜晚） |
| 重新开始 | 结算页面按 `R` 或点击「重新开始」 |
| 静音 / 调整音量 | 右下角「静音 / 取消静音」「音量 − / 音量 ＋」 |
| 碰撞体调试 | 勾选底部提示条的「碰撞体」（默认关闭，仅供调试） |

## 功能清单

- **3D 校园**：12 栋命名建筑（教学大楼、图书馆、体育馆、游泳馆、数学学院、岁月湖餐厅、校医院、荔园学生宿舍 A/B/C 栋、榕园学生宿舍、学术交流中心）；4 处水系（若海、隐湖、沕水、慧池）+ 环湖护栏与双层动态水纹；3 个运动场（东田径场、西田径场、足球场）；5 条道路（逸仙大道、若海环湖路、林荫路、学堂路、荔园路）；3 个广场（榕园广场、图书馆前广场、岁月湖餐厅前广场）。
- **程序化低模美术**：建筑立面/屋顶/窗格/入口、道路与路缘、圆形广场铺装、双田径场分道线、足球场草皮与球门、水系岸线与护栏、120 棵乔木 + 180 处低矮花丛 + 9 个花坛 + 20 块草坪（使用 InstancedMesh 控制 draw call），建筑/水系/场地名称标签。
- **主角与相机**：原创低模主角与待机/行走动画；第三人称阻尼跟随相机；鼠标拖拽环绕、滚轮缩放限位；遮挡时自动拉近；相机不穿地、不进入建筑。
- **碰撞与移动**：建筑旋转 OBB、水系与校园边界多边形、球门框、树干、花坛边框碰撞；贴墙滑动；低矮花丛、树冠、草坪可穿行。
- **NPC**：5 名 NPC（校园向导、图书管理员、生活区管理员、体育老师、林同学）沿固定路线巡逻并相互避让；近距离提示；两级线索对话；对话期间锁定移动。
- **宝箱与谜题**：5 个固定宝箱（离线用固定种子生成后写入数据）；5 道谜题；答案校验（忽略大小写、全半角、空白）；两级提示；答错重试；奖励卡；星图碎片；5/5 结局与通关结算；重新开始 / 重置进度；`localStorage` 存档恢复。
- **氛围与反馈**：早晨 / 黄昏 / 夜晚三套时段与 1.2 秒平滑切换；夜晚宝箱光柱；开箱 3D 粒子与屏幕粒子反馈；开箱 / 通关音效（Web Audio 实时合成）。
- **音频**：本地背景音乐循环播放（默认音量 25%，首次手势后启动）；静音、音量 ±5%、偏好持久化；打开剧情/谜题/奖励/结算时自动压低背景音乐。
- **HUD 与适配**：星图收集进度、当前目标、操作提示条；弹窗焦点管理；重置进度按钮。
- **AI 结算评估（M6-2，已合并到 main）**：仅在通关结算/Game Over 界面采集本局 8 项轻量行为特征，调用 `http://127.0.0.1:8000/predict`，在独立“本局评估”卡片中展示真实模型返回的评估、置信度、推理耗时与模型名；后端未启动、超时或请求失败时只显示降级提示，不伪造结果，也不阻塞重新开始。
- **工程化**：无构建步骤、无运行时框架、无外部 CDN；GitHub Actions 自动部署；本地测试报告见 [docs/M5-1-test-report.md](docs/M5-1-test-report.md)。

## 技术栈

- **本地 Three.js r128 的纯静态前端**：`lib/three.min.js` 为本地副本，页面通过经典 `<script>` 加载全局 `THREE`。
- **HTML + CSS + 原生 JavaScript（前端）**：无打包器、无 `npm` 运行时依赖；前端本身无服务器端运行环境，核心游戏不依赖后端。所有脚本为同源静态文件，所有资源使用相对路径，可直接部署在 GitHub Pages 子路径 `/ai-course-assignment/` 下。
- **程序化资源**：模型使用 Three.js 内置几何体组装；立面、道路、场地、水面等纹理使用 `CanvasTexture` 程序化绘制；植被与护栏使用 `InstancedMesh`；音效使用 Web Audio API 合成；前端唯一外部媒体资源是本地 `assets/bgm.mp3`，不加载外部 CDN 或联网资源。
- **数据与渲染分离**：`data/campus.js`（校园布局、NPC 路径、宝箱、交互线索）、`data/puzzles.js`（5 道谜题、开场/结局剧情、答案、提示）。
- **静态部署与本地推理**：GitHub Actions + GitHub Pages（`.github/workflows/deploy-pages.yml`）只发布静态前端；M6-2 的 FastAPI 后端在本机运行，加载 M6-1 用 scikit-learn 1.7.2 训练的真实 `ml/model.pkl`，按固定特征顺序推理并返回 `normal` / `stuck`、置信度、实测推理耗时与模型名。前端只在结算时用 `fetch` 调用本地 `/predict`，不会用 `fetch` 加载游戏数据或外部资源。
- **测试环境**：Chrome 141 headless（CDP 自动化）、Node.js 24（测试脚本只在本机运行，不提交仓库）。M5-1 回归结果：功能 50/50 PASS、性能/稳定性 15/15 PASS，平均约 60 FPS。

## 目录结构

```text
.
├── index.html                      # 页面入口、内联样式与核心脚本加载
├── backend/
│   ├── app.py                      # M6-2 FastAPI：加载真实模型，提供 /health、/predict 与本地 CORS
│   └── requirements.txt            # 后端推理依赖（FastAPI、Uvicorn、NumPy、scikit-learn）
├── lib/
│   ├── three.min.js                # Three.js r128 本地库（原样保留，含 MIT 许可声明）
│   └── .gitkeep
├── data/
│   ├── campus.js                   # 校园布局、道路/水系/广场、NPC 路径、5 个宝箱
│   ├── puzzles.js                  # 5 道谜题、答案、提示、开场/结局剧情
│   └── simulated_logs.csv          # M6-1 带噪声模拟日志（仅供流程验证，不代表真实玩家）
├── src/
│   ├── main.js                     # 引导、模块注册、渲染循环、resize/后台暂停
│   ├── scene.js                    # 3D 场景：建筑、场地、水系、道路、植被、标签
│   ├── collision.js                # 2D 碰撞世界（OBB / 多边形 / 圆）与移动解算
│   ├── character.js                # 原创低模主角与待机/行走动画
│   ├── player.js                   # 键盘输入、第三人称相机、移动与碰撞接入
│   ├── daynight.js                 # 早晨/黄昏/夜晚时段与平滑切换
│   ├── npc.js                      # 5 名 NPC 的巡逻、避让与交互数据
│   ├── treasure.js                 # 宝箱实体、夜间光柱、开箱粒子
│   └── ui.js                       # HUD、剧情/谜题/结算、音频、存档与 M6-2 轻量特征/结算评估
├── assets/
│   ├── campus-map.png              # 校园平面参考图（布局提炼用，不在运行时加载/贴地）
│   └── bgm.mp3                     # 背景音乐
├── ml/
│   ├── generate_logs.py            # M6-1 可复现模拟日志生成脚本（固定随机种子）
│   ├── train_models.py             # M6-1 多模型训练、对比、导出最佳模型
│   ├── requirements.txt            # 数据生成/训练依赖（torch 可选）
│   └── model.pkl                   # M6-1 训练好的真实模型（逻辑回归 Pipeline，后端直接加载）
├── docs/
│   ├── M5-1-test-report.md         # M5-1 功能回归与性能测试报告
│   ├── game-screenshot.png         # 实际运行截图
│   └── ml/                         # M6-1 训练评估报告、指标与图表
├── .github/workflows/deploy-pages.yml  # GitHub Pages 自动部署工作流
└── README.md
```

> `refs/`（实景参考照片）与 `_review_tmp/`（本地测试临时文件）不属于仓库内容，不随仓库提交，运行时也不会加载。

## 本地运行

无需安装依赖、无需构建。需要支持 WebGL 的桌面端浏览器（推荐 Chrome / Edge；已实测 Chrome 141）。

```bash
git clone https://github.com/Wuyuhan212/ai-course-assignment.git
cd ai-course-assignment

# 任选一种本地静态服务器（示例：Python 3）
python -m http.server 8080
# 然后打开 http://127.0.0.1:8080/
```

其他等价方式：

- 直接双击仓库根目录的 `index.html`，用 Chrome / Edge 打开（`file://` 也可启动；推荐仍用本地 HTTP 服务，便于音频与 MIME 行为一致）。
- 使用任意静态文件服务器（如 `npx http-server`、VS Code Live Server）指向仓库根目录即可。

首次进入后先点击画面或按任意键，背景音乐才会开始播放。要跳过开场可直接点击「跳过开场」。

## AI 辅助评估（M6-2，已合并到 main）

> **模拟数据声明**：`data/simulated_logs.csv` 是 M6-1 生成的带噪声模拟日志，仅用于课程流程验证与模型对比，**不代表真实玩家分布，也不应作为真实学情或能力判断依据**。`ml/model.pkl` 与 `docs/ml/` 中的模型、指标、图表和对比报告都来自这份模拟数据。
>
> **合并状态**：M6-2 的 FastAPI 后端与前端结算接入已合并到 `main`，无需切换 PR 分支。仓库已包含训练好的真实 `ml/model.pkl`，直接启动后端即可演示，无需重新训练或执行数据生成。

核心玩法保持纯静态可玩，不依赖后端。只有进入通关结算 / Game Over 时，前端才会向 `http://127.0.0.1:8000/predict` 发起本局唯一一次业务 `fetch`，并立即显示独立的“本局评估”卡片：

- **请求中**：显示“正在连接本地模型服务，获取本局评估…”。
- **请求成功**：仅使用后端返回的 `prediction`、`confidence`、`latency_ms`、`model` 渲染“本局评估：normal/stuck，置信度，推理耗时，模型名”。
- **后端未启动、3.5 秒超时、HTTP 错误或响应字段无效**：仅显示“本局评估暂不可用：模型服务未连接（本地推理后端未启动或请求失败）。请确认 http://127.0.0.1:8000 可访问；不影响重新开始。”，不显示预测值或置信度，不写死任何结果。

“重新开始 / 重置进度”始终可用，不会等待评估请求；重开会隐藏评估卡片并取消或忽略旧请求的迟到响应。该 `fetch` 只用于发送本局特征，不用于加载游戏数据或外部资源。

### 环境依赖

- **前端**：支持 WebGL 的桌面 Chrome / Edge，无需构建步骤，也无需 Node.js 运行时依赖。
- **数据生成 / 训练（M6-1）**：Python 3.10+；在仓库根目录执行 `python -m pip install -r ml/requirements.txt`。其中 `torch>=2.0` 为可选依赖，未安装时会自动跳过 PyTorch MLP。M6-1 原始训练环境为 Python 3.10.22、NumPy 2.2.6、pandas 2.3.3、scikit-learn 1.7.2、matplotlib 3.10.9。
- **本地推理后端（M6-2）**：Python 3.10+；在仓库根目录执行 `python -m pip install -r backend/requirements.txt`（FastAPI、Uvicorn、NumPy、scikit-learn 1.7.2；固定 scikit-learn 版本以兼容 `ml/model.pkl`）。建议新建虚拟环境后分别安装，勿提交 `venv/`、`.venv/` 或 `__pycache__/`。

### 1. 生成模拟数据与训练模型（可选复现 M6-1）

仓库已包含 M6-1 的生成结果、训练产物和真实模型 `ml/model.pkl`，直接做 M6-2 演示可跳过本步骤。需要从零复现时，在仓库根目录运行：

```bash
python -m pip install -r ml/requirements.txt
python ml/generate_logs.py
python ml/train_models.py
```

`generate_logs.py` 使用固定随机种子（默认 42）生成 900 条带噪声模拟日志并写入 `data/simulated_logs.csv`；`train_models.py` 训练和比较逻辑回归、随机森林、sklearn MLP（以及可选的 PyTorch MLP），按验证集 F1 导出最佳 `ml/model.pkl` 与 `docs/ml/` 报告、指标和图表。重新运行会覆盖这些生成文件；只做后端演示时不必重跑，更不要手改 `ml/model.pkl`。

### 2. 启动本地推理后端

在仓库根目录启动（默认只监听本机回环地址）：

```bash
python -m uvicorn backend.app:app --host 127.0.0.1 --port 8000
```

等价命令：`uvicorn backend.app:app --host 127.0.0.1 --port 8000`。启动时会从 `ml/model.pkl` 加载真实模型、校验特征顺序和类别；模型缺失或格式不符会直接报错，不会退回伪造结果。后端开启本地 CORS（`allow_origins=["*"]`），允许本地静态前端或 `file://` 演示页访问。接口：

- `GET /health`：返回 `status`（`ok`）、`model` 与固定 `features` 顺序。
- `POST /predict`：请求体是包含下列 8 个字段的 JSON 对象（字段顺序不限，后端按固定顺序送入模型，多余字段或负数等非法值返回 422）；成功返回 `{"prediction":"normal|stuck","confidence":0.0~1.0,"latency_ms":数值,"model":"logistic_regression"}`。`confidence` 是预测类别的模型概率，`latency_ms` 是本次模型预处理与推理的实测耗时，`model` 来自模型包中的最佳模型名。

| 字段 | 前端轻量采集口径 |
| --- | --- |
| `time_spent` | 当前一局累计用时（秒），复用现有游戏计时。 |
| `wrong_answers` | 本局答错次数，提交错误答案时累计；刷新恢复时用既有存档的作答次数与已开箱数的差值恢复。 |
| `npc_talks` | 本次页面会话中本局成功打开 NPC 对话的次数（重复交谈也计数，重开后清零）。 |
| `move_distance` | 按帧累计的玩家水平位置位移（世界单位，估算实际移动距离；重开后清零）。 |
| `chests_opened` | 本局已打开的宝箱数，复用现有收集进度。 |
| `restarts` | 本次页面会话内触发“重新开始 / 重置进度”的累计次数（刷新页面清零）。 |
| `hints_used` | 本局成功展开的两级谜题提示次数（重开后清零）。 |
| `completed` | 进入通关结算时复用完成状态记为 `1`；未完成时为 `0`。 |

新增的特征计数只保存在内存中，**不写入或改动既有 `localStorage` 存档**；刷新后仍只恢复原存档的进度、用时与作答次数，答错计数由后两者的差值恢复，对话、提示、移动距离、重开次数等仅内存计数从零重新统计。原有的键鼠输入、相机、碰撞、谜题、宝箱、NPC、昼夜、光柱粒子与音频逻辑均未被改写。

健康检查与一次真实推理示例（在另一个终端执行）：

```bash
curl -s http://127.0.0.1:8000/health
curl -s -X POST http://127.0.0.1:8000/predict \
  -H "Content-Type: application/json" \
  -d '{"time_spent":480,"wrong_answers":1,"npc_talks":4,"move_distance":860,"chests_opened":5,"restarts":0,"hints_used":1,"completed":1}'
```

### 3. 前后端连通演示步骤（最终验收）

1. **启动后端（终端 A，仓库根目录）**：执行 `python -m pip install -r backend/requirements.txt` 安装依赖，再执行 `python -m uvicorn backend.app:app --host 127.0.0.1 --port 8000`。访问 <http://127.0.0.1:8000/health>（或执行上方 `curl`），确认 `status` 为 `ok`、`model` 为 `logistic_regression`、`features` 为固定 8 项且顺序正确。
2. **启动前端（终端 B，仓库根目录）**：执行 `python -m http.server 8080 --bind 127.0.0.1`，用桌面 Chrome / Edge 打开 <http://127.0.0.1:8080/>。
3. **打通真实模型推理**：使用键盘和鼠标完成 5 个谜题并进入 Game Over。独立的“本局评估”卡片先显示标题和“正在连接本地模型服务，获取本局评估…”；请求成功后，同一卡片显示后端返回的 `normal` 或 `stuck`、置信度百分比、推理耗时（`ms`）以及模型名（当前模型为 `logistic_regression`）。终端 A 应出现 `POST /predict` 成功日志（HTTP 200），浏览器开发者工具的 Network 面板中应仅有这一处对 `127.0.0.1:8000/predict` 的业务请求。若仍显示降级，请先确认 `/health` 正常，再重新开始并再次进入 Game Over（失败后不会自动轮询重试）。
4. **验证降级与不阻塞重开**：停止终端 A 的后端（或全程不启动后端），刷新页面并再次进入 Game Over。“本局评估”卡片仍立即出现，但正文为“本局评估暂不可用：模型服务未连接（本地推理后端未启动或请求失败）。请确认 http://127.0.0.1:8000 可访问；不影响重新开始。”，不出现预测值或置信度；点击“重新开始”或按 `R` 可立即重开，不被请求或 3.5 秒超时阻塞。

**GitHub Pages 限制**：Pages 只能托管纯静态文件，无法在该环境运行 Python / FastAPI 后端，也不会自动启动 `127.0.0.1:8000`。直接访问在线试玩站点并完成游戏时，Game Over 的“本局评估”卡片会显示“模型服务未连接”降级提示，不会生成或展示真实预测；要展示真实模型评估，必须按上面步骤在本地启动后端演示，或自行将后端部署到可访问的服务器并在前端调整 API 地址（M6-2 本次交付仅面向本地演示）。

## 部署到 GitHub Pages

仓库已包含工作流 [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml)：当 `main` 有新提交或手动触发（Actions → Deploy static site to GitHub Pages → Run workflow）时，自动检出仓库、上传根目录静态文件并部署到 Pages。

首次启用（仓库管理员操作一次）：

1. 进入仓库 **Settings → Pages**。
2. 在 **Build and deployment** 中将 **Source** 选择为 **GitHub Actions**（不要选择 “Deploy from a branch”）。
3. 将本工作流合并到 `main`，或手动运行一次工作流。
4. 等待 Actions 中 `Deploy static site to GitHub Pages` 成功，访问 <https://Wuyuhan212.github.io/ai-course-assignment/>。

部署要点：

- 工作流从 `main` 自动部署，站点根目录为仓库根目录（`index.html` 所在目录）；`main` 最新提交与部署内容一致。
- 所有前端脚本、样式、图片与音频都使用相对路径，可部署在 `/ai-course-assignment/` 子路径下；核心游戏不依赖后端、数据库或外部 CDN。
- 工作流只发布仓库中已跟踪的静态前端文件，**不运行、也不包含 Python 后端**；GitHub Pages 在线站点无法提供 FastAPI 推理，结算时会显示降级提示。本地启动后端演示的步骤见上文“AI 辅助评估（M6-2，已合并到 main）”。
- 站点不包含 `refs/`、`_review_tmp/`、`node_modules`、`venv/`、`__pycache__` 等本地文件或缓存。
- Fork 后部署：在 fork 仓库中同样启用 Pages（Source = GitHub Actions），并修改 README 中的在线地址即可；无需修改任何资源路径。

## 素材、地图与版权署名

- **项目代码、程序化模型/贴图/材质、谜题与剧情、Web Audio 合成音效**：本项目原创（课程作业），除下列第三方素材外未使用外部模型、贴图、字体文件或联网资源。
- **Three.js r128**：`lib/three.min.js` 为官方构建的本地副本，文件顶部保留 `@license` 声明；Three.js 使用 **MIT License**，Copyright © 2010-2021 Three.js Authors。原项目：<https://github.com/mrdoob/three.js>，许可文本：<https://github.com/mrdoob/three.js/blob/r128/LICENSE>。
- **校园地图参考图 `assets/campus-map.png`**：中山大学珠海校区总平面图，由课程/项目素材提供，仅用于人工提炼建筑、水系、道路的相对位置与坐标换算，**运行时不会加载此图，也不会把它贴到地面**（见 `data/campus.js` 的 `sourceMap` 说明）。原图版权归原权利人（学校及原图作者）所有，本项目不主张其版权，仅供课程学习使用；如需公开传播或商用，请取得原图授权或替换为自有素材。
- **背景音乐 `assets/bgm.mp3`**：项目作者提供的“无版权音乐”素材，原文件名 `no-copyright-music-2026-corporate-632312`，按原文件重命名后提交；仓库未附带该素材的授权文件，本项目未对其许可范围做独立核验。公开传播前请确认其授权，或替换为自有/明确授权素材。
- **`refs/` 实景照片**：仅作开发参考使用，不随仓库提交，也不会在运行时加载；版权归各自权利人所有。
- **开源许可**：本仓库暂未声明独立的开源许可证文件；在没有额外声明的情况下，代码版权归项目作者所有，第三方素材与 Three.js 仍适用其各自许可。

## 已知问题与限制

1. **刷新时背景音乐可能被中止**：刷新或跳转时浏览器可能对 `assets/bgm.mp3` 记录 `net::ERR_ABORTED`（媒体请求被导航取消，不是控制台报错，不影响游戏）；M5-1 测试中在刷新时记录到 2 次。
2. **对浏览器/性能的要求**：需要 WebGL 与硬件加速；已实测桌面 Chrome 1440×900 约 60 FPS，未在低端集成显卡上做完整帧率测试，也没有画质档位/性能设置。
3. **存档仅在本地**：进度与音频偏好保存在当前浏览器的 `localStorage` 中，没有账号或云同步；清除站点数据或更换浏览器会丢失进度。
4. **首次音乐需要手势**：受浏览器自动播放策略限制，首次点击/按键前不会播放背景音乐。
5. **示意精度**：校园建筑、水系、道路为按参考地图人工提炼的程序化灰盒/低模示意，不是测绘级精度，也没有覆盖校园全部设施。
6. **未实现的可选扩展**：四季主题（Issue #15）、小地图与部分视觉扩展（Issue #16）等早期规划项未纳入最终实现；当前版本聚焦于 5 个宝箱/谜题、NPC 线索与昼夜氛围。
7. **BGM 授权**：见“素材、地图与版权署名”，公开传播前需确认背景音乐许可。
8. **AI 评估需要本地后端**：M6-2 的推理后端仅用于本地演示，GitHub Pages 纯静态托管无法运行 Python；未启动或无法访问 `http://127.0.0.1:8000` 时，结算区只显示降级提示，不影响游戏重开。模拟日志与模型输出仅用于流程验证，不代表真实玩家分布。

## 验证记录

- 本地静态服务（Chrome 141 headless + CDP）：桌面 1440×900 完成 2 次完整通关（开场 → 5 个谜题/宝箱 → 结局 → Game Over → 重新开始），功能回归 **50/50 PASS**；控制台错误 0、未捕获异常 0、失败请求 0；仅同源请求，无外部 CDN、无 `refs/` 请求；刷新时 2 次 `assets/bgm.mp3` 被导航取消（`ERR_ABORTED`，已知问题 2）。
- 页面顶部与底部提示条中的旧里程碑占位文案均已移除（底部前缀改为「操作提示」），`document.title` 与主标题均为「校园寻宝：星图谜踪」。
- 更完整的测试过程、数据与性能记录见 [docs/M5-1-test-report.md](docs/M5-1-test-report.md)。
<!-- trigger pages deploy -->
