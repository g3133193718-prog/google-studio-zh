# Google Studio 实时汉化插件 (google-studio-zh)

一款轻量级、零构建、无需 API Key 的浏览器扩展（Manifest V3），用于将 **Google AI Studio**、**Google Flow** 及 **Google Labs** 等网页工作台的英文界面实时翻译为中文。

---

## ✨ 核心特性

- **双层混合翻译引擎**：
  - **本地专业词典（`dict.js`）**：内置 AI Studio 与 Flow 高频专业术语，毫秒级精准替换，避免机翻生硬。
  - **浏览器端侧 AI 翻译（Chrome Built-in Translator API）**：调用浏览器内置本地 AI 模型实时翻译未知英文内容，**完全免费、离线运行、无需配置 API Key、保护隐私**。
- **SPA 实时动态监听**：基于 `MutationObserver` 与防抖批处理，自动捕获页面路由切换、弹窗菜单、动态面板中的新增英文文本。
- **Google 界面专属防破坏保护**：
  - 智能跳过 Material Symbols / Google Symbols / `mat-icon` 等图标字体文本，防止页面图标损坏乱码。
  - 严格排除输入框（`input` / `textarea` / `contenteditable`）与代码块（`code` / `pre`），不干扰 Prompt 编写与代码复制。
- **一键中英切换与缓存加速**：
  - 页面右下角内置悬浮控制按钮，支持瞬间在“中文界面”与“纯英文原版”之间无损切换。
  - 自动将翻译结果持久化缓存至 `chrome.storage.local`，二次打开页面极速加载。

---

## 🌐 支持站点

当前 `manifest.json` 默认匹配以下域名：

- `https://aistudio.google.com/*`（Google AI Studio）
- `https://flow.google/*`（Google Flow）
- `https://flowmusic.google/*`（Google Flow Music）
- `https://labs.google/*`（Google Labs）

---

## 💻 运行环境要求

- **静态词典汉化**：支持所有基于 Chromium 内核的现代浏览器（Chrome / Edge / Brave / Arc 等）。
- **端侧 AI 实时全量翻译**：需要桌面端 **Chrome 138+** 或 **Edge 148+**（内置 `Translator API` 支持）。

---

## 📁 项目结构

```text
google-studio-zh/
├── manifest.json   # Chrome 扩展清单配置（Manifest V3，权限与匹配域名）
├── dict.js         # Google AI Studio & Flow 专业术语静态词典
├── content.js      # 核心脚本：DOM 扫描、防碎图标过滤、端侧 AI 调度、缓存与悬浮按钮
└── README.md       # 项目说明文档