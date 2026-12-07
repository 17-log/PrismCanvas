<div align="center">
  <img src="assets/logo.svg" width="96" height="96" alt="PrismCanvas Logo" />
  <h1>PrismCanvas · 棱镜画坊</h1>
  <p><strong>一束灵感折射多模型并行画面 —— 支持参考图角色锁定、Gemini Flash 实时 Tab 润色与 800% 像素级同屏精修的开源 AI 生图工作台。</strong></p>

  <p>
    <a href="README.md">English</a> · <a href="README.zh-CN.md"><strong>简体中文</strong></a>
  </p>

  <p>
    <a href="https://github.com/17-log/PrismCanvas/releases/latest"><img src="https://img.shields.io/github/v/release/17-log/PrismCanvas?style=flat-square&label=%E6%9C%80%E6%96%B0%E7%89%88%E6%9C%AC&color=0ea5e9" alt="Latest Release" /></a>
    <img src="https://img.shields.io/badge/Manifest-V3-3b82f6?style=flat-square" alt="Manifest V3" />
    <img src="https://img.shields.io/badge/支持浏览器-Chrome%20%7C%20Edge%20%7C%20Brave%20%7C%20Arc-10b981?style=flat-square" alt="Supported Browsers" />
    <img src="https://img.shields.io/badge/实时提示词引擎-Gemini%20Flash-f59e0b?style=flat-square" alt="Gemini Flash Real-Time Tab" />
    <a href="LICENSE"><img src="https://img.shields.io/badge/开源协议-MIT-a855f7?style=flat-square" alt="MIT License" /></a>
  </p>
</div>

<br />

<p align="center">
  <img src="assets/screenshots/promo-zh.gif" width="100%" alt="PrismCanvas 棱镜画坊实机演示动画" />
</p>

---

## ✨ 为什么选择 PrismCanvas（棱镜画坊）？

在日常商业视觉设计、电商静物生图与多模型效果测试中，创作者往往需要在 **ChatGPT**、**Google Gemini** 等多个网页标签页之间反复切换、重复上传多张参考图、手写防崩坏约束，且难以同屏放大比对细节。

**PrismCanvas（棱镜画坊）** 将浏览器升级为一体化的 **多模型并行 AI 生图与精修画坊**：

- **🪟 多窗口同屏实时工作台** — 直接复用浏览器已登录的 `ChatGPT`、`Gemini`、`豆包`、`Grok`、`Claude`、`Kimi`、`千问`、`DeepSeek` 或任意自定义网页 / OpenAI 协议接口，一屏并排生成。上下分界线支持自由拖拽拉伸（**零刷新丝滑调节**），2K 大屏下字体与组件清晰舒适。
- **🎯 参考图角色锁定 + 发送前红笔圈选标注** — 支持多参考图（`图1`、`图2`…）随输入区高度自适应放大预览；可为每张参考图单独指定角色（**主体锁定 / 光影参考 / 风格迁移 / 构图布局**），并内置轻量级**红笔涂鸦圈选与画幅留白扩展（`1:1` / `3:4` / `16:9` / `9:16`）**，指哪改哪不跑偏。
- **🎬 视觉导演参数栏（支持自定义持久化）** — 一键勾选画幅构图、影棚布光与防崩坏护栏（*锁死结构比例*、*保留 Logo 文字*、*真实接地阴影*、*去 AI 塑料感*），并支持随时新增和保存你专属的**自定义导演参数**。
- **⚡ 最新 Gemini Flash 实时 `Tab` 提示词润色** — 告别生硬死板的固定拼接词！输入简短大白话需求停顿后（或直接按 `Tab`），自动调用 **Gemini 3 Flash / 2.5 Flash** 结合你的主体语义（画猫、人像、静物、插画自适应）实时重写整段高质量提示词；按 **`Tab`** 键瞬时替换，并支持一键**撤回原句**。
- **🔀 A/B/C 三路创意并发投递** — 一键拓展三套差异化视觉方案（如 *商业纯净 / 电影氛围 / 自然实景*），自动将方案 A、B、C 分别并发投递到窗口 1、2、3 同台竞技。
- **🔍 96vw 全屏同台对比器 & 800% 单图深潜检视** — 支持多图并排独立滚轮放大或同位置同步缩放（`1x–8x`），点击**单图放大**秒开全屏高清灯箱（支持 **`100%~800%` 滚轮无级放大 + 拖拽平移 + 锁定倍率跨窗口切换比对**）。Gemini 窗口提供纯净**「放大看图」**，ChatGPT 窗口额外提供专属**「大屏改图」**（自动全屏收起底栏并唤起原生画笔精修台），任意出图均可一键**「设为参考图」**跨模型接力精修。

---

## 🖼️ 核心工作流预览

| **1. 参考图角色锁定、红笔标注与 Flash `Tab` 实时润色** | **2. 多窗口一键并发出图与跨模型接力操作条** |
| :---: | :---: |
| ![多屏工作台与实时 Tab 优化](assets/screenshots/hero-studio-split.png) | ![多窗口并发出图结果](assets/screenshots/feature-parallel-results.png) |
| **3. 96vw 全屏多模型细节对比器** | **4. 100%~800% 单图无级深潜看细节** |
| ![全屏多图对比器](assets/screenshots/feature-comparator-grid.png) | ![单图全屏深潜放大检视](assets/screenshots/feature-deep-zoom-800.png) |

---

## 🚀 30 秒快速安装（Chrome / Edge / Brave / Arc）

1. 直接前往 **[Releases 页面](https://github.com/17-log/PrismCanvas/releases/latest)** 下载免编译解压包 `prismcanvas-1.0.0-release.zip` 并解压，或克隆本仓库到本地：
   ```bash
   git clone https://github.com/17-log/PrismCanvas.git
   ```
2. 打开浏览器的扩展管理页面：
   - **Chrome**：地址栏输入 `chrome://extensions`
   - **Microsoft Edge**：地址栏输入 `edge://extensions`
3. 开启右上角（或左侧栏）的 **「开发者模式（Developer mode）」**。
4. 点击 **「加载已解压的扩展程序（Load unpacked）」**，选择 `PrismCanvas` 文件夹即可完成安装。
5. 点击浏览器工具栏上的 **PrismCanvas** 棱镜图标（或按快捷键 `Ctrl+Shift+E` / `Command+Shift+E`）立即开始创作！

---

## ⚡ 配置 Gemini Flash 实时 `Tab` 优化

PrismCanvas 的实时 `Tab` 补全与一键优化完全由真实大模型驱动（无本地固定套话）：

1. 点击底部工具栏 `Tab AI 优化` 右侧的 **`配Key`** 按钮。
2. 选择内置快捷渠道预设，或填入任意兼容 OpenAI 协议的接口地址：
   - **Google Gemini 官方** *(推荐)*：`https://generativelanguage.googleapis.com/v1beta/openai/chat/completions`（默认模型 `gemini-3-flash-preview`，自动回退兼容 `gemini-2.5-flash`）
   - **OpenRouter**：`https://openrouter.ai/api/v1/chat/completions`（如 `google/gemini-2.5-flash`）
   - **DeepSeek 官方**：`https://api.deepseek.com/chat/completions`（`deepseek-chat`）
   - **任意 OpenAI 兼容中转 / 本地 Ollama**：支持只填域名或 `/v1` 自动补全路径，点击 **「拉取模型」** 即可一键获取可用模型列表。
3. *(省心提示)* 如果你已在插件设置页添加过「自定义 API 渠道」，留空专属 Key 时会自动检测并直接复用已有 Key。

---

## ⌨️ 常用快捷键

| 快捷键 | 功能说明 |
| :--- | :--- |
| `Ctrl + Shift + E` / `Cmd + Shift + E` | 打开或聚焦 **PrismCanvas** 多屏工作台 |
| `Ctrl + Shift + L` / `Cmd + Shift + L` | 打开内置 **生图提示词库** |
| `Tab` *(输入框内)* | 立即触发或一键采纳 **Gemini Flash** 整段优化提示词 |
| `Enter` / `Shift + Enter` | 并发发送到所选窗口 / 输入框内换行 |
| `Alt + I` | 快速聚焦并展开底部创作输入台 |
| `Alt + V` | 一键收起底部输入台进入 **专注看图** 模式 |
| `Esc` | 退出全屏看图灯箱 / 对比器 / 单窗大屏改图模式 |

---

## 🔒 隐私安全与工程架构

- **100% 本地存储**：所有分屏预设、自定义导演参数、提示词库以及你的 API Key 均仅保存在当前浏览器本地（`chrome.storage.local` 与扩展源隔离 `IndexedDB`），绝不上传至任何第三方统计服务器。
- **零构建纯原生 ES Modules**：无需打包编译即可直接通过 Chrome / Edge 加载源码运行，代码清晰透明、易于二次定制。

```text
PrismCanvas/
├── assets/                  # 品牌矢量图标、高清宣传动图 (promo-zh.gif / promo-en.gif) 与截图
├── background/              # MV3 后台服务进程（并发调度与 OpenAI / Gemini Flash 协议桥接）
├── content-scripts/         # 各 AI 平台图片悬浮动作条注入、WebP 附件投递与编辑器驱动
├── data/prompt-libraries/   # 内置生图提示词模板库与多语言指南
├── icons/                   # 扩展多尺寸图标与各 AI 站点图标
├── modules/                 # 96vw 对比器、800% 细节检视器、红笔标注画板与 Flash 提示词引擎
├── multi-panel/             # 核心多窗口同屏 AI 生图工作台界面与交互逻辑
├── options/                 # 站点管理、自定义网页/API 渠道接入与主题快捷键设置
├── rules/                   # DeclarativeNetRequest 同屏内嵌响应头规则
└── _locales/                # 10 种语言本地化文案包
```

---

## 📄 开源协议

本项目基于 [MIT License](LICENSE) 开源发布。
