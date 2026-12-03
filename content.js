(() => {
  if (window.__GSTUDIO_ZH_LOADED__) return;
  window.__GSTUDIO_ZH_LOADED__ = true;

  const MAX_UI_TEXT_LENGTH = 200;

  const BASE_EXCLUDE_SELECTORS = [
    'script', 'style', 'noscript', 'textarea', 'input', 'code', 'pre', 'svg',
    'mat-icon', '[contenteditable]:not([contenteditable="false"])',
    '[role="textbox"]', '[aria-multiline="true"]',
    'kbd', 'samp', 'var', 'canvas', 'math',
    '.monaco-editor', '.cm-editor', '.CodeMirror', '.ace_editor',
    '[translate="no"]', '.notranslate',
    '.material-icons', '.material-symbols-outlined', '.material-symbols-rounded',
    '.material-symbols-sharp', '.google-symbols',
    '#gstudio-translator-btn', '#gstudio-tooltip'
  ];

  const SITE_EXCLUDE_SELECTORS = {
    'aistudio.google.com': [
      'ms-cmark-node', 'ms-text-chunk', 'ms-code-block',
      'ms-autosize-textarea', 'ms-prompt-input-wrapper',
      '.markdown-body', '.prose'
    ],
    'flow.google': ['[data-prompt-input]', '[data-testid*="prompt-input"]'],
    'flowmusic.google': ['[data-prompt-input]', '[data-testid*="prompt-input"]'],
    'labs.google': ['[data-prompt-input]', '[data-testid*="prompt-input"]']
  };

  const hostname = (window.location && window.location.hostname) || '';
  const EXCLUDE_SELECTOR = BASE_EXCLUDE_SELECTORS
    .concat(SITE_EXCLUDE_SELECTORS[hostname] || [])
    .join(',');

  // 构建大小写不敏感的静态词典
  const staticDict = new Map();
  for (const [k, v] of Object.entries(window.GSTUDIO_DICT || {})) {
    staticDict.set(k.trim(), v);
    staticDict.set(k.trim().toLowerCase(), v);
  }

  function isInStaticDict(text) {
    return staticDict.has(text) || staticDict.has(text.toLowerCase());
  }

  function isNonUiText(text) {
    // 1. 模型名与版本 ID
    if (/^(?:gemini|imagen|veo|lyria|gemma|learnlm|text-embedding|chirp)(?:[-\s]+[a-z0-9.]+){0,6}$/i.test(text)) {
      return true;
    }
    // 2. URL / 邮箱 / 文件或路由路径
    if (/^https?:\/\//i.test(text) ||
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text) ||
        /^(?:\/|\.\.?\/|[a-zA-Z]:\\)\S*$/.test(text)) {
      return true;
    }
    // 3. 代码标识符：snake_case、camelCase、多段或含数字 kebab-case
    if (/^[a-z0-9]+(?:_[a-z0-9]+)+$/.test(text) ||
        /^[a-z]+[A-Z][a-zA-Z0-9]*$/.test(text) ||
        /^[a-z0-9]+(?:-[a-z0-9]+){2,}$/.test(text) ||
        /^[a-z0-9]+-[a-z0-9-]*\d[a-z0-9-]*$/.test(text)) {
      return true;
    }
    // 4. 快捷键组合
    if (/^(?:(?:Ctrl|Cmd|Command|Alt|Shift|Opt|Option|Meta|⌘|⌥|⌃|⇧)\s*\+\s*)+(?:[A-Z0-9]|Enter|Return|Tab|Esc|Escape|Space|Backspace|Delete|Up|Down|Left|Right|F\d{1,2})$/i.test(text)) {
      return true;
    }
    // 5. 版本号与纯数值带单位
    if (/^v?\d+(?:\.\d+){1,3}(?:-[a-z0-9.]+)?$/i.test(text) ||
        /^[\d,.\s]+(?:ms|s|kb|mb|gb|tb|px|%|tokens?)$/i.test(text)) {
      return true;
    }
    // 6. 纯大写技术缩写
    if (/^(?:API|JSON|SDK|URL|URI|HTTP|HTTPS|HTML|CSS|SQL|CSV|PDF|PNG|JPG|JPEG|GIF|WEBP|SVG|MP4|MP3|WAV|FPS|GPU|CPU|TPU|RAM|VRAM|TPM|RPM|RPD|UTC|GMT|ISO|UUID|JWT|SSH|CLI|IDE|DOM|UI|UX)$/.test(text)) {
      return true;
    }
    return false;
  }

  let enabled = true;
  let translator = null;
  let aiStatus = 'unknown'; // 'unknown' | 'unsupported' | 'downloadable' | 'downloading' | 'ready' | 'failed'
  let initPromise = null;

  const translationCache = new Map();
  const inFlight = new Map();

  // 记录修改过的文本节点（用于一键还原）以及父元素对应的英文原文（用于悬停提示）
  const originalTextMap = new WeakMap();
  const elementOrigMap = new WeakMap();
  const modifiedNodes = new Set();

  function clearNodeRecord(node) {
    originalTextMap.delete(node);
    modifiedNodes.delete(node);
    const parent = node.parentElement;
    if (parent && elementOrigMap.has(parent)) {
      const map = elementOrigMap.get(parent);
      map.delete(node);
      if (map.size === 0) {
        elementOrigMap.delete(parent);
      }
    }
  }

  // 1. 初始化缓存与开关状态
  function bootstrap() {
    if (!document.body) return;
    chrome.storage.local.get(['gstudio_cache', 'gstudio_enabled'], (res) => {
      if (res.gstudio_cache) {
        for (const [k, v] of Object.entries(res.gstudio_cache)) {
          translationCache.set(k, v);
        }
      }
      if (typeof res.gstudio_enabled === 'boolean') {
        enabled = res.gstudio_enabled;
      }
      createFloatingButton();
      createHoverTooltip();
      if (enabled) {
        startObserver();
        scanAndTranslate(document.body);
        tryAutoInitTranslator().then((t) => {
          if (t && enabled) {
            scanAndTranslate(document.body);
          }
        });
      }
    });
  }

  // 节流保存缓存
  let saveTimer = null;
  function scheduleSaveCache() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const obj = Object.fromEntries(Array.from(translationCache.entries()).slice(-3000));
      chrome.storage.local.set({ gstudio_cache: obj });
    }, 1500);
  }

  // 2. 初始化 Chrome 内置 Translator API
  async function initTranslator(fromUserGesture = false) {
    if (translator) {
      aiStatus = 'ready';
      return translator;
    }
    if (initPromise) return initPromise;
    if (!('Translator' in self)) {
      aiStatus = 'unsupported';
      updateButtonText();
      return null;
    }

    initPromise = (async () => {
      try {
        const status = await self.Translator.availability({
          sourceLanguage: 'en',
          targetLanguage: 'zh'
        });
        if (status === 'unavailable') {
          aiStatus = 'unsupported';
          return null;
        }
        if (status === 'downloadable' && !fromUserGesture) {
          aiStatus = 'downloadable';
          return null;
        }

        aiStatus = 'downloading';
        updateButtonText('译：准备AI模型...');
        translator = await self.Translator.create({
          sourceLanguage: 'en',
          targetLanguage: 'zh',
          monitor(m) {
            m.addEventListener('downloadprogress', (e) => {
              const ratio = (e.total && e.total > 1) ? (e.loaded / e.total) : (e.loaded || 0);
              const pct = Math.max(0, Math.min(100, Math.round(ratio * 100)));
              updateButtonText(`下载翻译模型 ${pct}%`);
            });
          }
        });
        aiStatus = 'ready';
        return translator;
      } catch (err) {
        console.warn('[Google Studio 汉化] 内置 Translator 初始化跳过:', err);
        aiStatus = 'failed';
        return null;
      } finally {
        initPromise = null;
        updateButtonText();
      }
    })();

    return initPromise;
  }

  async function tryAutoInitTranslator() {
    return initTranslator(false);
  }

  // 3. 过滤不应翻译的节点
  function shouldSkipNode(node) {
    if (!node || node.nodeType !== Node.TEXT_NODE) return true;
    const parent = node.parentElement;
    if (!parent) return true;

    const record = originalTextMap.get(node);
    const raw = node.nodeValue || '';
    if (record && raw === record.translated) return true;

    const skipAndClean = () => {
      if (record) clearNodeRecord(node);
      return true;
    };

    if (parent.closest(EXCLUDE_SELECTOR)) return skipAndClean();

    const text = raw.trim();
    if (!text || text.length < 2 || text.length > MAX_UI_TEXT_LENGTH) return skipAndClean();

    if (/[\u4e00-\u9fa5]/.test(text)) return skipAndClean();
    if (!/[a-zA-Z]{2,}/.test(text)) return skipAndClean();

    // 图标字体检测必须放在词典放行之前，防止 close / edit / delete 等图标字形被误译
    if (/^[a-z0-9_]+$/i.test(text)) {
      const font = window.getComputedStyle(parent).fontFamily || '';
      if (/material|symbol|icon/i.test(font)) return skipAndClean();
    }

    if (!isInStaticDict(text) && isNonUiText(text)) return skipAndClean();

    return false;
  }

  // 4. 翻译文本
  async function translateText(text) {
    if (staticDict.has(text)) return staticDict.get(text);
    const lower = text.toLowerCase();
    if (staticDict.has(lower)) return staticDict.get(lower);
    if (translationCache.has(text)) return translationCache.get(text);
    if (!translator) return null;
    if (inFlight.has(text)) return inFlight.get(text);

    const promise = translator.translate(text)
      .then((res) => {
        if (res && res !== text) {
          translationCache.set(text, res);
          scheduleSaveCache();
        }
        return res;
      })
      .catch(() => null)
      .finally(() => inFlight.delete(text));

    inFlight.set(text, promise);
    return promise;
  }

  // 5. 处理单个文本节点并绑定悬停原文记录
  async function processTextNode(node) {
    if (!enabled || shouldSkipNode(node)) return;

    const raw = node.nodeValue;
    const trimmed = raw.trim();
    const leading = raw.match(/^\s*/)[0];
    const trailing = raw.match(/\s*$/)[0];

    const zh = await translateText(trimmed);
    if (!zh || zh === trimmed || !enabled || !node.isConnected) return;
    if (node.nodeValue !== raw) return;

    const finalText = `${leading}${zh}${trailing}`;
    originalTextMap.set(node, { orig: raw, trimmedOrig: trimmed, translated: finalText });

    // 关联到父元素，供悬停时无侵入查看原文
    const parent = node.parentElement;
    if (parent) {
      if (!elementOrigMap.has(parent)) {
        elementOrigMap.set(parent, new Map());
      }
      elementOrigMap.get(parent).set(node, trimmed);
    }

    node.nodeValue = finalText;
    modifiedNodes.add(node);
  }

  // 6. 扫描 DOM 子树
  function scanAndTranslate(root) {
    if (!enabled || !root) return;
    if (root.nodeType === Node.TEXT_NODE) {
      processTextNode(root);
      return;
    }
    if (root.nodeType !== Node.ELEMENT_NODE && root !== document.body) return;
    if (root.matches && root.matches(EXCLUDE_SELECTOR)) return;

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      processTextNode(node);
    }
  }

  // 7. 一键还原纯英文
  function restoreAll() {
    hideTooltip();
    for (const node of Array.from(modifiedNodes)) {
      if (node.isConnected) {
        const record = originalTextMap.get(node);
        if (record && node.nodeValue === record.translated) {
          node.nodeValue = record.orig;
        }
      }
      clearNodeRecord(node);
    }
  }

  // 8. 实时监听动态内容
  const pendingRoots = new Set();
  let observerTimer = null;
  let isObserving = false;

  const observer = new MutationObserver((mutations) => {
    if (!enabled) return;
    for (const m of mutations) {
      if (m.type === 'characterData') {
        pendingRoots.add(m.target);
      } else if (m.type === 'childList') {
        for (const n of m.addedNodes) {
          pendingRoots.add(n);
        }
      }
    }
    if (pendingRoots.size > 0 && !observerTimer) {
      observerTimer = setTimeout(() => {
        const roots = Array.from(pendingRoots);
        pendingRoots.clear();
        observerTimer = null;
        for (const r of roots) {
          if (r.isConnected) scanAndTranslate(r);
        }
      }, 150);
    }
  });

  function startObserver() {
    if (!document.body || isObserving) return;
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true
    });
    isObserving = true;
  }

  function stopObserver() {
    if (isObserving) {
      observer.disconnect();
      isObserving = false;
    }
    pendingRoots.clear();
    if (observerTimer) {
      clearTimeout(observerTimer);
      observerTimer = null;
    }
  }

  // =========================================================
  // 9. v0.2 新增：悬停显示英文原文气泡（不破坏页面 DOM 结构）
  // =========================================================
  let tooltipEl = null;
  let tooltipTimer = null;
  let currentHoverTarget = null;

  function createHoverTooltip() {
    tooltipEl = document.createElement('div');
    tooltipEl.id = 'gstudio-tooltip';
    Object.assign(tooltipEl.style, {
      position: 'fixed',
      zIndex: '2147483647',
      display: 'none',
      pointerEvents: 'none',
      maxWidth: '360px',
      padding: '6px 10px',
      borderRadius: '8px',
      background: 'rgba(20, 20, 24, 0.94)',
      border: '1px solid rgba(255, 255, 255, 0.16)',
      color: '#e8eaed',
      fontSize: '12px',
      lineHeight: '1.45',
      fontFamily: 'system-ui, -apple-system, sans-serif',
      boxShadow: '0 6px 18px rgba(0, 0, 0, 0.45)',
      backdropFilter: 'blur(8px)',
      wordBreak: 'break-word',
      whiteSpace: 'pre-wrap'
    });
    document.body.appendChild(tooltipEl);

    document.addEventListener('mouseover', handleMouseOver, { passive: true });
    document.addEventListener('mousedown', hideTooltip, { capture: true, passive: true });
    document.addEventListener('scroll', hideTooltip, { capture: true, passive: true });
  }

  function getOriginalInfo(el) {
    let cur = el;
    // 向上查找最多 3 层，防止鼠标停在按钮内部的图标上无法触发
    for (let depth = 0; cur && depth < 3; depth++, cur = cur.parentElement) {
      if (cur.id === 'gstudio-translator-btn' || cur.id === 'gstudio-tooltip') {
        return null;
      }
      const map = elementOrigMap.get(cur);
      if (map && map.size > 0) {
        const texts = [];
        for (const [textNode, orig] of map.entries()) {
          if (!textNode.isConnected) {
            map.delete(textNode);
            continue;
          }
          const rec = originalTextMap.get(textNode);
          if (rec && textNode.nodeValue === rec.translated) {
            texts.push(orig);
          }
        }
        if (texts.length > 0) {
          return { target: cur, text: texts.join(' ') };
        }
      }
    }
    return null;
  }

  function handleMouseOver(e) {
    if (!enabled || !tooltipEl) {
      hideTooltip();
      return;
    }
    const info = getOriginalInfo(e.target);
    if (!info) {
      hideTooltip();
      return;
    }
    if (info.target === currentHoverTarget) return;

    hideTooltip();
    currentHoverTarget = info.target;
    tooltipTimer = setTimeout(() => {
      if (!enabled || !currentHoverTarget || !currentHoverTarget.isConnected) return;
      showTooltip(info.target, info.text);
    }, 220);
  }

  function showTooltip(targetEl, origText) {
    if (!tooltipEl) return;
    tooltipEl.textContent = '';

    const badge = document.createElement('span');
    badge.textContent = 'EN';
    Object.assign(badge.style, {
      display: 'inline-block',
      marginRight: '6px',
      padding: '1px 5px',
      borderRadius: '4px',
      background: 'rgba(138, 180, 248, 0.2)',
      color: '#8ab4f8',
      fontSize: '10px',
      fontWeight: '600',
      verticalAlign: 'middle'
    });

    const content = document.createElement('span');
    content.textContent = origText;
    content.style.verticalAlign = 'middle';

    tooltipEl.appendChild(badge);
    tooltipEl.appendChild(content);
    tooltipEl.style.display = 'block';

    // 计算位置：默认显示在元素正上方，空间不足则自动放到正下方
    const rect = targetEl.getBoundingClientRect();
    const tipRect = tooltipEl.getBoundingClientRect();
    const gap = 8;

    let top = rect.top - tipRect.height - gap;
    if (top < 8) {
      top = rect.bottom + gap;
    }
    let left = rect.left + (rect.width - tipRect.width) / 2;
    left = Math.max(8, Math.min(left, window.innerWidth - tipRect.width - 8));
    top = Math.max(8, Math.min(top, window.innerHeight - tipRect.height - 8));

    tooltipEl.style.left = `${Math.round(left)}px`;
    tooltipEl.style.top = `${Math.round(top)}px`;
  }

  function hideTooltip() {
    clearTimeout(tooltipTimer);
    tooltipTimer = null;
    currentHoverTarget = null;
    if (tooltipEl) {
      tooltipEl.style.display = 'none';
    }
  }

  // 10. 页面右下角悬浮控制按钮
  let btn = null;
  function createFloatingButton() {
    btn = document.createElement('button');
    btn.id = 'gstudio-translator-btn';
    Object.assign(btn.style, {
      position: 'fixed',
      right: '16px',
      bottom: '16px',
      zIndex: '2147483647',
      padding: '8px 14px',
      borderRadius: '20px',
      border: '1px solid rgba(255,255,255,0.2)',
      background: 'rgba(28, 28, 32, 0.88)',
      color: '#fff',
      fontSize: '13px',
      fontFamily: 'system-ui, sans-serif',
      cursor: 'pointer',
      backdropFilter: 'blur(8px)',
      boxShadow: '0 4px 12px rgba(0,0,0,0.3)'
    });
    updateButtonText();

    btn.addEventListener('click', async () => {
      if (aiStatus === 'downloading') return;
      if (enabled && aiStatus === 'downloadable') {
        const instance = await initTranslator(true);
        if (instance && enabled) {
          scanAndTranslate(document.body);
        }
        return;
      }

      enabled = !enabled;
      chrome.storage.local.set({ gstudio_enabled: enabled });
      updateButtonText();
      if (enabled) {
        startObserver();
        scanAndTranslate(document.body);
        if (aiStatus === 'unknown') {
          tryAutoInitTranslator().then((t) => {
            if (t && enabled) {
              scanAndTranslate(document.body);
            }
          });
        }
      } else {
        stopObserver();
        restoreAll();
      }
    });

    document.body.appendChild(btn);
  }

  function updateButtonText(customText) {
    if (!btn) return;
    if (customText) {
      btn.textContent = customText;
      return;
    }
    if (!enabled) {
      btn.textContent = '译：已关闭 (英文)';
    } else if (aiStatus === 'ready') {
      btn.textContent = '译：中文 (AI+词典)';
    } else if (aiStatus === 'downloadable') {
      btn.textContent = '译：中文 (点此激活AI)';
    } else if (aiStatus === 'downloading') {
      btn.textContent = '译：模型加载中...';
    } else if (aiStatus === 'failed') {
      btn.textContent = '译：中文 (词典模式 · AI不可用)';
    } else {
      btn.textContent = '译：中文 (词典模式)';
    }
  }

  if (document.body) {
    bootstrap();
  } else {
    document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
  }
})();