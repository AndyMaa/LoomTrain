<p align="center">
  <img src="assets/hero-banner.svg" alt="LoomTrain v1.0 — Visual Adaptive AI Model Training Studio" width="100%" />
</p>

<p align="center">
  <a href="https://github.com/AndyMaa/LoomTrain/releases"><img src="https://img.shields.io/github/v/release/AndyMaa/LoomTrain?display_name=tag&style=flat-square&color=3b82f6" alt="Release v1.0.0" /></a>
  <a href="https://github.com/AndyMaa/LoomTrain/releases"><img src="https://img.shields.io/badge/macOS-Apple%20Silicon%20%26%20Intel-111827?style=flat-square&logo=apple&logoColor=white" alt="macOS" /></a>
  <a href="https://github.com/AndyMaa/LoomTrain/releases"><img src="https://img.shields.io/badge/Windows-10%20%2F%2011%20x64-0078D6?style=flat-square&logo=windows&logoColor=white" alt="Windows" /></a>
  <a href="https://github.com/AndyMaa/LoomTrain/releases"><img src="https://img.shields.io/badge/Android-APK%20%2F%20PWA%20%2F%20Termux-3DDC84?style=flat-square&logo=android&logoColor=white" alt="Android" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-10b981?style=flat-square" alt="MIT License" /></a>
</p>

<h3 align="center">
  不想盯着满屏报错和脚本“盲人摸象”式炼丹？<br/>
  <strong>LoomTrain</strong> 把 AI 模型训练变成一件只管看画面、点按钮、做决定的顺手事。
</h3>

<p align="center">
  <sub>简体中文 · 繁體中文 · English · Español · 日本語 · 한국어 完整内置 · 零复杂环境配置</sub>
</p>

---

## 为什么会做 LoomTrain？

很多设计师、插画师、产品人或者独立开发者，心里其实都动过一个念头：  
**「我能不能训一个真正懂我审美、只属于我自己的 AI 模型？」**

但现实往往在第 10 分钟就把热情浇灭了：

- 刚收集了几十张参考图，混着水印图、重复图和跑题图，一张张手动筛、一条条写英文打标（Caption）让人崩溃；
- 打开开源社区，FLUX、SDXL、SD 3.5、Qwen-Image、Wan 视频、Hunyuan3D……根本分不清自己的电脑和需求该选哪个；
- 上了云端显卡，抄来的训练脚本一跑就报 `CUDA OOM`、镜像拉不动或者依赖冲突，只能对着黑底白字干瞪眼；
- 好不容易把 `.safetensors` 训出来了，又卡在最后一步：**「然后呢？怎么装进本地 ComfyUI？参数怎么填？首图有点怪要重训吗？云端显卡是不是忘了关还在扣费？」**

**LoomTrain v1.0 就是冲着这些真实痛点一点点长出来的。**  
它不是一个把命令行套层壳的极客玩具，而是一套站在**真实使用者视角**打磨的 **全流程可视化自适应训练台**：你负责提供审美方向和拍板，AI 和引擎负责把中间那些让人头大的脏活累活全部接住。

---

## 它和传统“炼丹脚本”有什么不一样？

| 你以前遇到的坎 | 在 LoomTrain 里怎么解决 |
| :--- | :--- |
| **没有素材、甚至没想好训什么方向** | **00 方向探索**：结合你的硬件档位与 Hugging Face 全模态分类给灵感，像聊天一样跟大模型说一声，自动搜集无水印参考图、配齐触发词并打包 `.zip` 存进固定目录。 |
| **洗图和打标太费命，还要另买 API** | **01 智能清洗**：直接复用你电脑里**已经登录的订阅 CLI**（Antigravity / Claude Code / Codex / Gemini CLI / Qwen Code）或本地 **Ollama / LM Studio**，零额外 API 费完成去重、剔废与触发词改写；支持一键全留与多选批改。 |
| **脚本一次写死，一报错就彻底卡死** | **04 步进自适应训练**：绝不盲目一次性生成死脚本，而是每一步根据你回传的真实显卡/终端结果**动态决策下一步**；一旦显存爆了、网络断了，当场给出可点选的自愈修复方案。 |
| **训完模型躺在硬盘里不会用** | **05 训后一键交付坞**：4 步傻瓜闭环——选甜点步数、归档并提醒关停云卡省钱、自动识别模型类型（生图 / 视频 / 3D / 大语言 / 音频）并扫描本机已装的 **本地 ComfyUI 桌面端 / Draw Things / Ollama / LM Studio / Blender / Pinokio** 等 10 款软件亮绿置顶一键装入、AI 帮写专属 Prompt，首图不理想还能先给**免重训调参处方**。 |

---

## 6 步走完你的第一个专属模型

```text
  [00 探索] 没资料？聊几句自动搜图打包 .zip
       ↓
  [01 清洗] 拖进素材 / 手机相册导入 → 大模型帮你去重、打分、定触发词
       ↓
  [02 基座] 直连 Hugging Face 检索任意生图 / 视频 / 3D / LLM / 音频基座
       ↓
  [03 算力] 魔搭免费卡 / Colab / Kaggle / AutoDL / RunPod / SSH 一键直达
       ↓
  [04 训练] 6 步实时决策舱，看实测输出推进，报错当场诊断自愈
       ↓
  [05 资产] 归档模型库 · 提醒停机省费 · 一键装入 ComfyUI 等本地客户端出图
```

### 几个用过就回不去的小细节

- **直接白嫖你已有的 AI 订阅，不用再到处买 Key**  
  打开欢迎面板会自动并行扫描本机已装的 **Antigravity (AGY)、Claude Code、Codex CLI、Gemini CLI、Qwen Code、Cursor Agent、OpenCode、GitHub Copilot、Ollama、LM Studio**；没装的还能点一下直接安装，彻底零门槛；就算完全不接外部大模型，内置的像素方差 + dHash 感知去重 + 规则决策引擎也能完整跑通。
- **不仅支持生图：全模态自动识别 + 10 款本地客户端探测**  
  你训的不一定是画画模型。LoomTrain 会自动识别当前模型属于 **生图 / 视频 / 3D / 大语言 / 音频** 哪一类，并实测扫描你本机装了哪些本地软件（**本地 ComfyUI 桌面端、Draw Things、WebUI Forge、InvokeAI、DiffusionBee、Ollama、LM Studio、Jan AI、Blender 3D、Pinokio**）：装了的绿点置顶一键启动/装入，没装的一键直达官方下载页。
- **像原生系统一样克制干净（Apple Liquid Glass 质感）**  
  主界面只留真正需要你关注的核心信息和按钮，冗长的参数解释全部藏进优雅的悬浮提示里；支持 6 国语言即时切换、明/暗双主题、减弱动效无障碍模式，每次退出自动清理瞬态任务缓存（确保下次打开干净不串台），同时把你的项目草稿、搜集的数据集和自训模型库永久稳妥地留在 `~/Documents/LoomTrain_*`。

---

## 三端全平台上手（macOS / Windows / Android）

### macOS（Apple Silicon & Intel）
- **最省心（推荐）**：前往 [Releases](https://github.com/AndyMaa/LoomTrain/releases) 下载 **`LoomTrain-macOS.dmg`**，拖进「应用程序」像普通 Mac 软件一样双击打开（原生 Swift `WKWebView` 独立窗口，告别浏览器标签页）。
- **从源码直接跑 / 编译 `.dmg`**：
  ```bash
  pip3 install pillow
  bash start.sh                         # 直接启动
  bash platforms/macos/build_macos.sh   # 编译独立 LoomTrain.app 与 .dmg
  ```

### Windows 10 / 11（x64）
- **最省心（推荐）**：前往 [Releases](https://github.com/AndyMaa/LoomTrain/releases) 下载 **`LoomTrain-Windows-x64.exe`** 双击即开原生 Edge WebView2 桌面窗口。
- **免编译双击即用**：安装 Python 3.10+ 后直接双击根目录 `Start_LoomTrain_Windows.bat`（或无黑框静默版 `platforms/windows/LoomTrain_Silent.vbs`），首次会自动补装 Pillow 并拉起独立窗口。
- **从源码编译 `.exe`**：
  ```powershell
  powershell -ExecutionPolicy Bypass -File platforms\windows\build_windows.ps1
  ```

### Android 手机（Android 8.0+）
在手机上不仅能**纯独立离线跑完**相册选图清洗、打包 `.zip`（直存 `Downloads/LoomTrain/`）、选基座和云端训练全流程，还可以随时**局域网联机你的 Windows / Mac 桌面端**：

- **方式 A · 原生 APK（推荐）**：前往 [Releases](https://github.com/AndyMaa/LoomTrain/releases) 下载安装 **`LoomTrain-Android.apk`**。
- **方式 B · 手机 Wi-Fi 联机电脑端**：在电脑上用 `python3 server.py --lan` 启动，手机打开 LoomTrain → 点右上角「接入模型 → 跨设备联机」，填入电脑的局域网地址（如 `http://192.168.1.25:8787`），即可在手机上操控电脑端的本地 GPU 与订阅 CLI。
- **方式 C · Termux 完整 Python 后端 / PWA**：
  ```bash
  # 在 Termux 中直接跑完整 Python 引擎
  pkg update && pkg install -y python python-pillow
  bash platforms/android/start_termux.sh
  ```
  或者直接用手机 Chrome 打开电脑局域网地址后点击「添加到主屏幕」离线全屏运行。

---

## 项目结构一览

```text
LoomTrain/
├── server.py                      # 零框架跨平台 Python 后端（仅依赖标准库 + Pillow）
├── desktop_app.swift              # macOS 原生 Swift WKWebView 桌面容器
├── static/                        # 统一前端 UI（Liquid Glass + 6 语言 + Android 响应式 + PWA）
├── platforms/
│   ├── macos/                     # macOS .app / .dmg 构建脚本与 Info.plist
│   ├── windows/                   # Windows WebView2 桌面启动器、.bat/.vbs 与 .exe 打包脚本
│   └── android/                   # Android 原生 Kotlin Gradle APK 工程与 Termux 脚本
├── .github/workflows/             # GitHub Actions 自动并行编译 macOS / Windows / Android 安装包
├── assets/                        # 项目视觉资产
├── build_offline.py               # 纯离线单文件 HTML 打包器
└── publish_to_github.sh           # 一键安全推送与触发三端发版脚本
```

---

## 一起把它做得更好

**LoomTrain v1.0** 还在持续进化中。如果你在训练自己的风格模型、3D 资产、视频或微调小模型时遇到什么顺手/不顺手的地方，或者希望接入新的本地运行客户端、新的云端算力平台，非常欢迎直接提 [Issue](https://github.com/AndyMaa/LoomTrain/issues) 或 PR。

如果这个工具帮你省下了哪怕半天折腾环境的时间，欢迎点右上角一颗 **Star** 支持一下！

---

<p align="center">
  Made with care by <a href="https://github.com/AndyMaa">@AndyMaa</a> · Released under the <a href="LICENSE">MIT License</a>
</p>
