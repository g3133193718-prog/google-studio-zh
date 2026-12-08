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
  - 鼠标悬停在已翻译的界面元素上时，无侵入弹出英文原文气泡，方便对照原始术语；支持在工具栏弹窗中随时开关。
- **可拖拽、可收起的悬浮胶囊与工具栏 Popup 面板**：
  - 页面内悬浮胶囊支持**自由拖拽、自动贴边吸附（左/右侧）、一键贴边收起与展开**，跨刷新记忆位置并在窗口缩放时自动防越界；支持在 Popup 中彻底隐藏，避免遮挡原页面按钮。
  - 点击浏览器工具栏扩展图标可打开跟随系统明暗主题的 **Popup 设置面板**：统一控制全局中英开关、悬停原文气泡开关、悬浮按钮显示/隐藏、查看并一键清空 AI 翻译缓存，以及实时增删**用户自定义词典**（优先级高于内置 `dict.js` 与 AI 缓存）。
  - 所有配置变更与缓存清理均通过 `chrome.storage` 实时同步至已打开的支持站点，无需刷新页面即可生效。

---

## 🌐 支持站点

当前 `manifest.json` 默认匹配以下域名：

- `https://aistudio.google.com/*`（Google AI Studio）
- `https://*.flow.google/*` / `https://*.flow.google.com/*`（Google Flow）
- `https://*.flowmusic.google/*` / `https://*.flowmusic.app/*`（Google Flow Music）
- `https://*.labs.google/*`（Google Labs）

---

## 💻 运行环境要求

- **静态词典与自定义词典汉化**：支持所有基于 Chromium 内核的现代浏览器（Chrome / Edge / Brave / Arc 等）。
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
   - **激活 / 重试端侧 AI**：若悬浮按钮显示 `译：中文 (点此激活AI)` 或 `译：中文 (点此重试AI)`，点击即可触发或重试本地翻译模型加载；
   - **拖拽与收起悬浮胶囊**：按住悬浮胶囊可拖动到屏幕左/右任意高度并自动贴边记忆；点击旁侧箭头可折叠成贴边窄标签；
   - **工具栏 Popup 面板**：点击浏览器右上角扩展图标，可随时开关总翻译、悬停原文气泡、页面悬浮按钮，一键清空 AI 缓存，或直接增删自定义术语词典。

---

## 📁 项目结构

```text
google-studio-zh/
├── manifest.json   # Chrome 扩展清单配置（Manifest V3，v0.2.0，权限、图标与弹窗入口）
├── dict.js         # Google AI Studio & Flow 专业术语静态词典
├── content.js      # 核心脚本：DOM 扫描、四层防误译过滤、自定义词典优先匹配、端侧 AI 调度、悬停气泡、可拖拽/贴边悬浮胶囊与实时同步
├── popup.html      # 工具栏 Popup 设置弹窗结构
├── popup.css       # Popup 弹窗样式（跟随系统明暗主题）
├── popup.js        # Popup 交互逻辑（开关控制、缓存统计与清理、极简自定义词典管理）
├── icons/          # 扩展图标（16 / 48 / 128 PNG）
└── README.md       # 项目说明文档
```

---

## 🛠️ 自定义与扩展

- **在 Popup 中随时增删自定义词典**：无需改代码，在扩展弹窗中直接添加「英文原文 → 中文译文」词条即可实时覆盖内置词典与 AI 缓存。
- **扩充内置静态词典**：在 `dict.js` 的 `window.GSTUDIO_DICT` 中新增 `"英文原文": "中文译文"` 键值对。
- **补充站点排除选择器**：在 `content.js` 的 `SITE_EXCLUDE_SELECTORS` 中按域名追加需要保护的 DOM 选择器，避免特定区域被翻译。
- **增配支持域名**：在 `manifest.json` 的 `content_scripts[0].matches` 中添加新的 URL 匹配规则，并在浏览器扩展管理页重新加载扩展即可生效。
