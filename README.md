# Google Studio 实时汉化插件 (google-studio-zh)

一款轻量级、零构建、无需 API Key 的浏览器扩展（Manifest V3），用于将 **Google AI Studio**、**Google Flow** 及 **Google Labs** 等网页工作台的英文界面实时翻译为中文。

---

## ✨ 核心特性

- **双层混合翻译引擎**：
  - **本地专业词典（`dict.js`）**：内置 AI Studio 与 Flow 高频专业术语，毫秒级精准替换，避免机翻生硬。
  - **浏览器端侧 AI 翻译（Chrome Built-in Translator API）**：调用浏览器内置本地 AI 模型实时翻译未知英文内容，**完全免费、离线运行、无需配置 API Key、保护隐私**。
- **SPA 实时动态监听**：基于 `MutationObserver` 与防抖批处理，自动捕获页面路由切换、弹窗菜单、动态面板中的新增英文文本。
- **Google 界面专属防破坏保护（四层内容排除）**：
  - 智能跳过 Material Symbols / Google Symbols / `mat-icon` 等图标字体文本，防止页面图标损坏乱码。
  - 严格排除输入框（`input` / `textarea` / 各类 `contenteditable` / `[role="textbox"]`）、代码块（`code` / `pre`）与代码编辑器（Monaco / CodeMirror / Ace），不干扰 Prompt 编写与代码复制。
  - 按站点隔离 AI Studio 与 Flow 正文区（如 `ms-cmark-node`、`ms-text-chunk`、`[data-prompt-input]`），并过滤模型名称（如 `Gemini 2.5 Pro`）、URL、代码标识符、快捷键与纯大写技术缩写，同时设置单节点 200 字符长度上限兜底，避免误译用户输入与模型回复。
- **悬停查看英文原文**：
  - 鼠标悬停在已翻译的界面元素上时，无侵入弹出英文原文气泡，方便对照原始术语。
- **一键中英切换与缓存加速**：
  - 页面右下角内置悬浮控制按钮，自动显示当前引擎状态（`AI+词典` / `点此激活AI` / `词典模式`），支持在“中文界面”与“纯英文原版”之间无损切换。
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

## 🚀 安装与使用

1. 下载或克隆本仓库到本地目录：
   ```bash
   git clone <repository-url>
   ```
2. 打开 Chrome（`chrome://extensions/`）或 Edge（`edge://extensions/`）的扩展程序管理页面。
3. 开启右上角的 **开发者模式**。
4. 点击 **加载已解压的扩展程序**，选择本项目的根目录（包含 `manifest.json` 的文件夹）。
5. 打开支持的 Google 站点即可自动生效：
   - **激活端侧 AI**：若按钮显示 `译：中文 (点此激活AI)`，点击一次即可触发本地翻译模型下载并升级为 `AI+词典` 模式；
   - **中英切换**：点击右下角悬浮按钮即可在中/英文界面间无损还原与切换；
   - **对照原文**：将鼠标悬停在已汉化的界面文本上，可实时查看英文原文气泡。

---

## 📁 项目结构

```text
google-studio-zh/
├── manifest.json   # Chrome 扩展清单配置（Manifest V3，权限与匹配域名）
├── dict.js         # Google AI Studio & Flow 专业术语静态词典
├── content.js      # 核心脚本：DOM 扫描、四层防误译过滤、端侧 AI 调度、悬停气泡、缓存与悬浮按钮
└── README.md       # 项目说明文档
```

---

## 🛠️ 自定义与扩展

- **扩充专业术语词典**：在 `dict.js` 的 `window.GSTUDIO_DICT` 中新增 `"英文原文": "中文译文"` 键值对（词典优先级高于端侧 AI 翻译与常规过滤规则）。
- **补充站点排除选择器**：在 `content.js` 的 `SITE_EXCLUDE_SELECTORS` 中按域名追加需要保护的 DOM 选择器，避免特定区域被翻译。
- **增配支持域名**：在 `manifest.json` 的 `content_scripts[0].matches` 中添加新的 URL 匹配规则，并在浏览器扩展管理页重新加载扩展即可生效。
