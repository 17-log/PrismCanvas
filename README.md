<div align="center">
  <img src="assets/logo.svg" width="96" height="96" alt="PrismCanvas Logo" />
  <h1>PrismCanvas</h1>
  <p><strong>Refract one creative prompt across multiple AI image models — side by side, role-locked, and inspected at 800% zoom.</strong></p>

  <p>
    <a href="README.md"><strong>English</strong></a> · <a href="README.zh-CN.md">简体中文</a>
  </p>

  <p>
    <a href="https://github.com/17-log/PrismCanvas/releases/latest"><img src="https://img.shields.io/github/v/release/17-log/PrismCanvas?style=flat-square&color=0ea5e9" alt="Latest Release" /></a>
    <img src="https://img.shields.io/badge/Manifest-V3-3b82f6?style=flat-square" alt="Manifest V3" />
    <img src="https://img.shields.io/badge/Browsers-Chrome%20%7C%20Edge%20%7C%20Brave%20%7C%20Arc-10b981?style=flat-square" alt="Supported Browsers" />
    <img src="https://img.shields.io/badge/AI%20Tab%20Polish-Gemini%20Flash-f59e0b?style=flat-square" alt="Gemini Flash Real-Time Tab" />
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-a855f7?style=flat-square" alt="MIT License" /></a>
  </p>
</div>

<br />

<p align="center">
  <img src="assets/screenshots/promo-en.gif" width="100%" alt="PrismCanvas Interactive Studio Demo" />
</p>

---

## ✨ Why PrismCanvas?

Creating commercial-grade visuals or consistent character/product renders across **ChatGPT**, **Google Gemini**, and other AI platforms usually means juggling tabs, re-uploading reference images over and over, fighting structure drift, and squinting at compressed thumbnails.

**PrismCanvas** turns your browser into a unified **Multi-Model AI Image Studio**:

- **🪟 Live Multi-Panel Split Workbench** — Run `ChatGPT`, `Gemini`, `Grok`, `Claude`, `Doubao`, `Kimi`, `Qwen`, `DeepSeek`, or any custom AI website / OpenAI-compatible API side by side using your existing web sessions. Drag the vertical splitter between the live AI stage and your bottom prompt studio at any time without reloading iframes.
- **🎯 Role-Locked References & Red-Pen Annotator** — Attach multiple reference images (`Ref 1`, `Ref 2`, …) that adaptively scale as you expand the composer. Assign explicit visual roles (**Lock Subject Geometry**, **Borrow Lighting & Mood**, **Style Reference**, **Composition Layout**) and draw red-pen callouts or pad aspect ratios (`1:1`, `3:4`, `16:9`, `9:16`) right inside the studio before sending.
- **🎬 Visual Director Bar + Custom Chips** — Toggle framing, studio lighting, and anti-hallucination guardrails (*Lock Geometry*, *Preserve Logo & Typography*, *Grounded Contact Shadow*, *Zero AI Plastic Look*), or create and persist your own custom director parameter chips.
- **⚡ Real-Time Gemini Flash `Tab` Prompt Crafting** — Type a rough idea in plain language. PrismCanvas calls **Gemini 3 Flash / 2.5 Flash** (or any OpenAI-compatible endpoint) in real time to rewrite your draft into a complete, subject-tailored visual prompt — press **`Tab`** to upgrade in one keystroke, with 1-click **Undo**.
- **🔀 3-Variant A/B/C Split Dispatch** — Generate three distinct creative angles (*Clean Studio*, *Moody Editorial*, *Organic Lifestyle*) and dispatch A → Window 1, B → Window 2, C → Window 3 simultaneously.
- **🔍 96vw Fullscreen Comparator & 800% Deep Zoom** — Inspect every generated output side by side with independent or synchronized mouse-wheel zoom (`1x–8x`), dive into the **Single-Image 800% Deep Zoom Inspector** with drag-pan and locked-coordinate model tab switching, or click **Use as Ref** to relay a Gemini render directly into ChatGPT's native brush editor (**Studio Edit**).

---

## 🖼️ Studio Feature Tour

| **1. Role-Locked References & Flash `Tab` Polish** | **2. Parallel Multi-Model Generation & Relay** |
| :---: | :---: |
| ![Split Studio & Flash Tab](assets/screenshots/hero-studio-split-en.png) | ![Parallel Generation Results](assets/screenshots/feature-parallel-results.png) |
| **3. 96vw Side-by-Side Studio Comparator** | **4. 100%–800% Deep Zoom Macro Inspector** |
| ![Fullscreen Comparator Grid](assets/screenshots/feature-comparator-grid.png) | ![800% Deep Zoom Inspector](assets/screenshots/feature-deep-zoom-800.png) |

---

## 🚀 Quick Installation (Chrome / Edge / Brave / Arc)

1. Download **[`prismcanvas-1.0.0-release.zip`](https://github.com/17-log/PrismCanvas/releases/latest)** and unzip it, or clone this repository:
   ```bash
   git clone https://github.com/17-log/PrismCanvas.git
   ```
2. Open your Chromium browser's extension page:
   - **Chrome**: `chrome://extensions`
   - **Microsoft Edge**: `edge://extensions`
3. Enable **Developer mode** (top-right toggle in Chrome, left sidebar in Edge).
4. Click **Load unpacked** and select the `PrismCanvas` directory.
5. Click the **PrismCanvas** prism icon in your toolbar (or press `Ctrl+Shift+E` / `Cmd+Shift+E`) to launch the studio!

---

## ⚡ Configuring Real-Time `Tab` AI Optimization

PrismCanvas uses genuine LLM intelligence (zero canned boilerplate templates) for `Tab` prompt optimization and 3-variant creative expansion:

1. Click **`Key`** next to the **`Tab AI`** button in the bottom studio bar.
2. Choose a quick preset or enter any OpenAI-compatible endpoint:
   - **Google Gemini Official** *(Recommended)*: `https://generativelanguage.googleapis.com/v1beta/openai/chat/completions` with model `gemini-3-flash-preview` or `gemini-2.5-flash`
   - **OpenRouter**: `https://openrouter.ai/api/v1/chat/completions` with `google/gemini-2.5-flash`
   - **DeepSeek**: `https://api.deepseek.com/chat/completions` with `deepseek-chat`
   - **Custom Relay / Local Ollama**: Paste any base `/v1` URL and click **Fetch Models** to auto-discover available Flash/chat models.
3. *(Tip)* If you already configured a Custom API Provider in **Settings**, PrismCanvas automatically detects and reuses its API key when the dedicated studio key is left blank.

---

## ⌨️ Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl + Shift + E` / `Cmd + Shift + E` | Open or focus **PrismCanvas** Studio |
| `Ctrl + Shift + L` / `Cmd + Shift + L` | Open the built-in **Prompt Library** |
| `Tab` *(inside prompt input)* | Trigger or accept real-time **Gemini Flash** whole-prompt optimization |
| `Enter` / `Shift + Enter` | Send to all active panels / Insert newline |
| `Alt + I` | Focus & expand prompt composer |
| `Alt + V` | Collapse composer into minimal **Review Dock** for full-height image viewing |
| `Esc` | Close active Lightbox / Comparator / Focused solo panel |

---

## 🔒 Privacy & Architecture

- **100% Local-First**: All workspace layouts, custom director chips, prompt libraries, and API keys stay strictly inside your browser's local storage (`chrome.storage.local` & extension-origin `IndexedDB`).
- **Zero Telemetry**: No analytics servers, no tracking pixels, and no background calls to third-party servers other than the AI providers you explicitly use.
- **Pure Vanilla ES Modules (Zero Build Step)**: Load the repository directly as an unpacked Manifest V3 extension — easy to audit, customize, and hack on.

```text
PrismCanvas/
├── assets/                  # Brand vector logo & promotional showcase media
├── background/              # MV3 service worker (parallel coordination & OpenAI/Gemini bridge)
├── content-scripts/         # Provider-specific image bar injection, upload & prompt drivers
├── data/prompt-libraries/   # Starter studio prompt templates & multilingual guides
├── icons/                   # Extension toolbar & AI provider icons
├── modules/                 # Comparator, 800% zoom inspector, red-pen editor, Flash optimizer
├── multi-panel/             # Main split-screen AI Image Studio UI
├── options/                 # Provider manager, custom web/API setup & theme settings
├── rules/                   # DeclarativeNetRequest rules for embedded split-pane framing
└── _locales/                # 10-language localization bundles
```

---

## 📄 License

Released under the [MIT License](LICENSE).
