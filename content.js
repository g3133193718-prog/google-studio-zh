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
    '#gstudio-fab-host', '#gstudio-fab-wrap', '#gstudio-translator-btn', '#gstudio-tooltip'
  ];

  const FLOW_EXCLUDE_SELECTORS = ['[data-prompt-input]', '[data-testid*="prompt-input"]'];
  const SITE_EXCLUDE_SELECTORS = {
    'aistudio.google.com': [
      'ms-cmark-node', 'ms-text-chunk', 'ms-code-block',
      'ms-autosize-textarea', 'ms-prompt-input-wrapper',
      '.markdown-body', '.prose'
    ],
    'flow.google': FLOW_EXCLUDE_SELECTORS,
    'flow.google.com': FLOW_EXCLUDE_SELECTORS,
    'flowmusic.google': FLOW_EXCLUDE_SELECTORS,
    'flowmusic.app': FLOW_EXCLUDE_SELECTORS,
    'labs.google': FLOW_EXCLUDE_SELECTORS
  };

  function getSiteExcludeSelectors(host) {
    if (!host) return [];
    const lowerHost = host.toLowerCase();
    for (const [domain, selectors] of Object.entries(SITE_EXCLUDE_SELECTORS)) {
      if (lowerHost === domain || lowerHost.endsWith(`.${domain}`)) {
        return selectors;
      }
    }
    return [];
  }

  const hostname = (window.location && window.location.hostname) || '';
  const EXCLUDE_SELECTOR = BASE_EXCLUDE_SELECTORS
    .concat(getSiteExcludeSelectors(hostname))
    .join(',');

  // 构建大小写不敏感的静态词典与用户自定义词典
  const staticDict = new Map();
  for (const [k, v] of Object.entries(window.GSTUDIO_DICT || {})) {
    staticDict.set(k.trim(), v);
    staticDict.set(k.trim().toLowerCase(), v);
  }

  const customDict = new Map();
  function rebuildCustomDict(rawObj) {
    customDict.clear();
    if (!rawObj || typeof rawObj !== 'object') return;
    for (const [k, v] of Object.entries(rawObj)) {
      const key = typeof k === 'string' ? k.trim() : '';
      const val = typeof v === 'string' ? v.trim() : '';
      if (!key || !val) continue;
      customDict.set(key, val);
      customDict.set(key.toLowerCase(), val);
    }
  }

  function isInCustomDict(text) {
    return customDict.has(text) || customDict.has(text.toLowerCase());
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
  let tooltipEnabled = true;
  let fabVisible = true;
  let fabState = { side: 'right', yRatio: 1, collapsed: false };
  let isDraggingFab = false;

  let translator = null;
  let aiStatus = 'unknown'; // 'unknown' | 'unsupported' | 'downloadable' | 'downloading' | 'ready' | 'failed'
  let initPromise = null;

  const translationCache = new Map();
  const inFlight = new Map();

  // 记录修改过的文本节点（用于一键还原）以及父元素对应的英文原文（用于悬停提示）
  const originalTextMap = new WeakMap();
  const elementOrigMap = new WeakMap();
  const modifiedNodes = new Set();

  function normalizeFabState(raw) {
    const base = { side: 'right', yRatio: 1, collapsed: false };
    if (!raw || typeof raw !== 'object') return base;
    return {
      side: raw.side === 'left' ? 'left' : 'right',
      yRatio: typeof raw.yRatio === 'number' && Number.isFinite(raw.yRatio)
        ? Math.max(0, Math.min(1, raw.yRatio))
        : 1,
      collapsed: Boolean(raw.collapsed)
    };
  }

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

  // 1. 初始化缓存、配置与实时同步监听
  function bootstrap() {
    if (!document.body) return;
    chrome.storage.local.get(
      [
        'gstudio_cache',
        'gstudio_enabled',
        'gstudio_tooltip_enabled',
        'gstudio_fab_visible',
        'gstudio_fab_state',
        'gstudio_custom_dict'
      ],
      (res) => {
        if (res.gstudio_cache && typeof res.gstudio_cache === 'object') {
          for (const [k, v] of Object.entries(res.gstudio_cache)) {
            translationCache.set(k, v);
          }
        }
        if (typeof res.gstudio_enabled === 'boolean') {
          enabled = res.gstudio_enabled;
        }
        if (typeof res.gstudio_tooltip_enabled === 'boolean') {
          tooltipEnabled = res.gstudio_tooltip_enabled;
        }
        if (typeof res.gstudio_fab_visible === 'boolean') {
          fabVisible = res.gstudio_fab_visible;
        }
        if (res.gstudio_fab_state) {
          fabState = normalizeFabState(res.gstudio_fab_state);
        }
        rebuildCustomDict(res.gstudio_custom_dict);

        createFloatingButton();
        createHoverTooltip();
        bindStorageSync();

        if (enabled) {
          startObserver();
          scanAndTranslate(document.body);
          tryAutoInitTranslator().then((t) => {
            if (t && enabled) {
              scanAndTranslate(document.body);
            }
          });
        }
      }
    );
  }

  function retranslatePage() {
    restoreAll();
    if (enabled && document.body) {
      scanAndTranslate(document.body);
    }
  }

  function setEnabledState(nextEnabled, persist = false) {
    clearTimeout(aiNoticeTimer);
    aiNoticeTimer = null;
    enabled = Boolean(nextEnabled);
    if (persist) {
      chrome.storage.local.set({ gstudio_enabled: enabled });
    }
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
  }

  function bindStorageSync() {
    if (!chrome.storage || !chrome.storage.onChanged) return;
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== 'local') return;

      if (changes.gstudio_enabled && typeof changes.gstudio_enabled.newValue === 'boolean') {
        if (changes.gstudio_enabled.newValue !== enabled) {
          setEnabledState(changes.gstudio_enabled.newValue, false);
        }
      }

      if (changes.gstudio_tooltip_enabled && typeof changes.gstudio_tooltip_enabled.newValue === 'boolean') {
        tooltipEnabled = changes.gstudio_tooltip_enabled.newValue;
        if (!tooltipEnabled) {
          hideTooltip();
        }
      }

      if (changes.gstudio_fab_visible && typeof changes.gstudio_fab_visible.newValue === 'boolean') {
        fabVisible = changes.gstudio_fab_visible.newValue;
        applyFabVisibility();
      }

      if (changes.gstudio_fab_state && !isDraggingFab) {
        fabState = normalizeFabState(changes.gstudio_fab_state.newValue);
        renderFabLayout(false);
      }

      if (changes.gstudio_custom_dict) {
        rebuildCustomDict(changes.gstudio_custom_dict.newValue);
        if (enabled) {
          retranslatePage();
        }
      }

      if (changes.gstudio_cache) {
        const nextCache = changes.gstudio_cache.newValue;
        if (!nextCache || typeof nextCache !== 'object' || Object.keys(nextCache).length === 0) {
          clearTimeout(saveTimer);
          saveTimer = null;
          translationCache.clear();
          inFlight.clear();
          if (enabled) {
            retranslatePage();
          }
        } else {
          for (const [k, v] of Object.entries(nextCache)) {
            translationCache.set(k, v);
          }
        }
      }
    });
  }

  // 节流保存缓存
  let saveTimer = null;
  function scheduleSaveCache() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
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
    if (!text) return skipAndClean();
    if (/[\u4e00-\u9fa5]/.test(text)) return skipAndClean();

    // 图标字体检测必须放在词典放行之前，防止 close / edit / delete 等图标字形被误译
    if (/^[a-z0-9_]+$/i.test(text)) {
      const font = window.getComputedStyle(parent).fontFamily || '';
      if (/material|symbol|icon/i.test(font)) return skipAndClean();
    }

    // 用户自定义词典优先放行
    if (isInCustomDict(text)) return false;

    if (text.length < 2 || text.length > MAX_UI_TEXT_LENGTH) return skipAndClean();
    if (!/[a-zA-Z]{2,}/.test(text)) return skipAndClean();

    if (!isInStaticDict(text) && isNonUiText(text)) return skipAndClean();

    return false;
  }

  // 4. 翻译文本（优先级：自定义词典 > 内置静态词典 > 本地缓存 > 端侧 AI）
  async function translateText(text) {
    const lower = text.toLowerCase();
    if (customDict.has(text)) return customDict.get(text);
    if (customDict.has(lower)) return customDict.get(lower);
    if (staticDict.has(text)) return staticDict.get(text);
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

  function getOverlayMountRoot() {
    return document.documentElement || document.body;
  }

  function showTopLayer(el) {
    if (!el || !el.isConnected) return;
    if (typeof el.showPopover === 'function') {
      try {
        if (!el.matches(':popover-open')) {
          el.showPopover();
        }
      } catch (_) {}
    }
  }

  function hideTopLayer(el) {
    if (!el) return;
    if (typeof el.hidePopover === 'function') {
      try {
        if (el.matches(':popover-open')) {
          el.hidePopover();
        }
      } catch (_) {}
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
    if (typeof tooltipEl.showPopover === 'function') {
      tooltipEl.setAttribute('popover', 'manual');
    }
    Object.assign(tooltipEl.style, {
      position: 'fixed',
      inset: 'auto',
      margin: '0',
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
      whiteSpace: 'pre-wrap',
      overflow: 'visible'
    });
    getOverlayMountRoot().appendChild(tooltipEl);

    document.addEventListener('mouseover', handleMouseOver, { passive: true });
    document.addEventListener('mousedown', hideTooltip, { capture: true, passive: true });
    document.addEventListener('scroll', hideTooltip, { capture: true, passive: true });
  }

  function getOriginalInfo(el) {
    if (!el || (el.closest && el.closest('#gstudio-fab-host, #gstudio-fab-wrap, #gstudio-tooltip'))) {
      return null;
    }
    let cur = el;
    // 向上查找最多 3 层，防止鼠标停在按钮内部的图标上无法触发
    for (let depth = 0; cur && depth < 3; depth++, cur = cur.parentElement) {
      if (
        cur.id === 'gstudio-fab-host' ||
        cur.id === 'gstudio-fab-wrap' ||
        cur.id === 'gstudio-translator-btn' ||
        cur.id === 'gstudio-tooltip'
      ) {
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
    if (!enabled || !tooltipEnabled || !tooltipEl) {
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
      if (!enabled || !tooltipEnabled || !currentHoverTarget || !currentHoverTarget.isConnected) return;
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
    showTopLayer(tooltipEl);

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
      hideTopLayer(tooltipEl);
      tooltipEl.style.display = 'none';
    }
  }

  // 10. 页面悬浮控制胶囊（Shadow DOM + Top Layer 隔离，支持拖拽、贴边吸附、收起折叠与 Popup 控制隐藏）
  const FAB_EDGE_MARGIN = 16;
  const FAB_DRAG_THRESHOLD = 5;

  let fabHost = null;
  let fabWrap = null;
  let fabExpandedEl = null;
  let fabCollapsedEl = null;
  let btn = null;
  let btnLabel = null;
  let fabDot = null;
  let fabCollapsedDot = null;
  let collapseBtn = null;
  let suppressNextClick = false;
  let aiNoticeTimer = null;

  function persistFabState() {
    chrome.storage.local.set({ gstudio_fab_state: { ...fabState } });
  }

  function applyFabVisibility() {
    if (!fabHost) return;
    if (fabVisible) {
      fabHost.style.display = 'block';
      showTopLayer(fabHost);
      renderFabLayout(false);
    } else {
      hideTopLayer(fabHost);
      fabHost.style.display = 'none';
    }
  }

  function applyFabVerticalPosition() {
    if (!fabHost || !fabVisible) return;
    const height = fabHost.offsetHeight || 36;
    const minTop = FAB_EDGE_MARGIN;
    const maxTop = Math.max(minTop, window.innerHeight - height - FAB_EDGE_MARGIN);
    const top = Math.round(minTop + fabState.yRatio * (maxTop - minTop));
    fabHost.style.top = `${top}px`;
    fabHost.style.bottom = 'auto';
  }

  function renderFabLayout(animate = false) {
    if (!fabHost || !fabWrap) return;
    const isLeft = fabState.side === 'left';
    const isCollapsed = fabState.collapsed;

    fabHost.style.transition = animate
      ? 'left 0.18s ease, right 0.18s ease, top 0.18s ease, opacity 0.18s ease'
      : 'none';
    fabWrap.style.transition = animate ? 'border-radius 0.18s ease' : 'none';

    fabExpandedEl.style.display = isCollapsed ? 'none' : 'flex';
    fabCollapsedEl.style.display = isCollapsed ? 'flex' : 'none';

    if (isCollapsed) {
      fabWrap.style.borderRadius = isLeft ? '0 10px 10px 0' : '10px 0 0 10px';
      fabWrap.style.borderTop = '1px solid rgba(255, 255, 255, 0.18)';
      fabWrap.style.borderBottom = '1px solid rgba(255, 255, 255, 0.18)';
      fabWrap.style.borderLeft = isLeft ? 'none' : '1px solid rgba(255, 255, 255, 0.18)';
      fabWrap.style.borderRight = isLeft ? '1px solid rgba(255, 255, 255, 0.18)' : 'none';
      if (isLeft) {
        fabHost.style.left = '0px';
        fabHost.style.right = 'auto';
      } else {
        fabHost.style.right = '0px';
        fabHost.style.left = 'auto';
      }
    } else {
      fabWrap.style.borderRadius = '20px';
      fabWrap.style.border = '1px solid rgba(255, 255, 255, 0.18)';
      fabExpandedEl.style.flexDirection = isLeft ? 'row-reverse' : 'row';
      collapseBtn.textContent = isLeft ? '‹' : '›';
      btn.style.padding = isLeft ? '8px 13px 8px 10px' : '8px 10px 8px 13px';
      collapseBtn.style.padding = isLeft ? '8px 8px 8px 10px' : '8px 10px 8px 8px';
      if (isLeft) {
        fabHost.style.left = `${FAB_EDGE_MARGIN}px`;
        fabHost.style.right = 'auto';
      } else {
        fabHost.style.right = `${FAB_EDGE_MARGIN}px`;
        fabHost.style.left = 'auto';
      }
    }

    applyFabVerticalPosition();
  }

  function bindFabDragging() {
    let pointerId = null;
    let startX = 0;
    let startY = 0;
    let startLeft = 0;
    let startTop = 0;
    let wrapWidth = 0;
    let wrapHeight = 0;
    let moved = false;

    const cleanupListeners = () => {
      window.removeEventListener('pointermove', onPointerMove, true);
      window.removeEventListener('pointerup', finishDrag, true);
      window.removeEventListener('pointercancel', finishDrag, true);
      window.removeEventListener('blur', handleWindowBlur);
    };

    const onPointerMove = (e) => {
      if (pointerId === null || e.pointerId !== pointerId) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;

      if (!moved && Math.hypot(dx, dy) >= FAB_DRAG_THRESHOLD) {
        moved = true;
        isDraggingFab = true;
        suppressNextClick = true;
        try {
          fabWrap.setPointerCapture(pointerId);
        } catch (_) {}
        fabHost.style.transition = 'none';
        fabHost.style.left = `${startLeft}px`;
        fabHost.style.right = 'auto';
        fabHost.style.top = `${startTop}px`;
        fabHost.style.bottom = 'auto';
        btn.style.cursor = 'grabbing';
        fabCollapsedEl.style.cursor = 'grabbing';
      }

      if (!moved) return;

      const maxLeft = Math.max(0, window.innerWidth - wrapWidth);
      const maxTop = Math.max(FAB_EDGE_MARGIN, window.innerHeight - wrapHeight - FAB_EDGE_MARGIN);
      const nextLeft = Math.max(0, Math.min(startLeft + dx, maxLeft));
      const nextTop = Math.max(FAB_EDGE_MARGIN, Math.min(startTop + dy, maxTop));

      fabHost.style.left = `${Math.round(nextLeft)}px`;
      fabHost.style.top = `${Math.round(nextTop)}px`;
    };

    const finishDrag = (e) => {
      if (pointerId === null || (e && typeof e.pointerId === 'number' && e.pointerId !== pointerId)) {
        return;
      }
      const activePointerId = pointerId;
      cleanupListeners();
      pointerId = null;

      try {
        if (fabWrap.hasPointerCapture && fabWrap.hasPointerCapture(activePointerId)) {
          fabWrap.releasePointerCapture(activePointerId);
        }
      } catch (_) {}

      if (moved) {
        const rect = fabHost.getBoundingClientRect();
        const centerX = rect.left + rect.width / 2;
        const nextSide = centerX < window.innerWidth / 2 ? 'left' : 'right';
        const minTop = FAB_EDGE_MARGIN;
        const maxTop = Math.max(minTop, window.innerHeight - rect.height - FAB_EDGE_MARGIN);
        const span = maxTop - minTop;
        const nextRatio = span > 0 ? Math.max(0, Math.min(1, (rect.top - minTop) / span)) : 1;

        fabState.side = nextSide;
        fabState.yRatio = Number(nextRatio.toFixed(4));
        isDraggingFab = false;
        btn.style.cursor = 'pointer';
        fabCollapsedEl.style.cursor = 'pointer';
        renderFabLayout(true);
        persistFabState();

        setTimeout(() => {
          suppressNextClick = false;
        }, 0);
      } else {
        isDraggingFab = false;
        suppressNextClick = false;
        btn.style.cursor = 'pointer';
        fabCollapsedEl.style.cursor = 'pointer';
      }
      moved = false;
    };

    const handleWindowBlur = () => {
      if (pointerId !== null) {
        finishDrag(null);
      }
    };

    fabWrap.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      if (pointerId !== null) {
        finishDrag(null);
      }
      suppressNextClick = false;

      const rect = fabHost.getBoundingClientRect();
      pointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      startLeft = rect.left;
      startTop = rect.top;
      wrapWidth = rect.width;
      wrapHeight = rect.height;
      moved = false;

      window.addEventListener('pointermove', onPointerMove, true);
      window.addEventListener('pointerup', finishDrag, true);
      window.addEventListener('pointercancel', finishDrag, true);
      window.addEventListener('blur', handleWindowBlur);
    });
  }

  function createFloatingButton() {
    fabHost = document.createElement('div');
    fabHost.id = 'gstudio-fab-host';
    if (typeof fabHost.showPopover === 'function') {
      fabHost.setAttribute('popover', 'manual');
    }
    Object.assign(fabHost.style, {
      position: 'fixed',
      inset: 'auto',
      zIndex: '2147483647',
      display: fabVisible ? 'block' : 'none',
      width: 'auto',
      height: 'auto',
      maxWidth: 'none',
      maxHeight: 'none',
      margin: '0',
      padding: '0',
      border: 'none',
      background: 'transparent',
      overflow: 'visible',
      pointerEvents: 'auto',
      visibility: 'visible',
      opacity: '1'
    });

    const shadow = fabHost.attachShadow ? fabHost.attachShadow({ mode: 'open' }) : null;
    if (shadow) {
      const styleEl = document.createElement('style');
      styleEl.textContent = [
        ':host { all: initial; position: fixed !important; inset: auto; z-index: 2147483647 !important; pointer-events: auto !important; visibility: visible !important; }',
        '#gstudio-fab-wrap { pointer-events: auto; }',
        '#gstudio-fab-wrap button { pointer-events: auto; transition: background-color 0.14s ease, color 0.14s ease; }',
        '#gstudio-fab-wrap button:hover { background: rgba(255, 255, 255, 0.08) !important; }',
        '#gstudio-fab-wrap button:active { background: rgba(255, 255, 255, 0.14) !important; }'
      ].join('\n');
      shadow.appendChild(styleEl);
    }

    fabWrap = document.createElement('div');
    fabWrap.id = 'gstudio-fab-wrap';
    Object.assign(fabWrap.style, {
      display: 'flex',
      alignItems: 'center',
      background: 'rgba(28, 28, 32, 0.92)',
      color: '#fff',
      fontFamily: 'system-ui, -apple-system, sans-serif',
      backdropFilter: 'blur(10px)',
      boxShadow: '0 4px 14px rgba(0, 0, 0, 0.35)',
      userSelect: 'none',
      touchAction: 'none',
      pointerEvents: 'auto',
      boxSizing: 'border-box',
      overflow: 'hidden',
      margin: '0',
      padding: '0'
    });

    // 展开态容器
    fabExpandedEl = document.createElement('div');
    Object.assign(fabExpandedEl.style, {
      display: 'flex',
      alignItems: 'center'
    });

    btn = document.createElement('button');
    btn.id = 'gstudio-translator-btn';
    btn.type = 'button';
    btn.title = '点击切换中英文或激活 AI（可拖动位置）';
    Object.assign(btn.style, {
      border: 'none',
      background: 'transparent',
      color: '#fff',
      fontSize: '13px',
      lineHeight: '1.2',
      fontFamily: 'inherit',
      cursor: 'pointer',
      display: 'inline-flex',
      alignItems: 'center',
      gap: '7px',
      whiteSpace: 'nowrap',
      margin: '0',
      outline: 'none'
    });

    fabDot = document.createElement('span');
    Object.assign(fabDot.style, {
      width: '7px',
      height: '7px',
      borderRadius: '50%',
      flexShrink: '0',
      background: '#8ab4f8'
    });

    btnLabel = document.createElement('span');
    btn.appendChild(fabDot);
    btn.appendChild(btnLabel);

    const divider = document.createElement('span');
    Object.assign(divider.style, {
      width: '1px',
      height: '16px',
      background: 'rgba(255, 255, 255, 0.16)',
      flexShrink: '0'
    });

    collapseBtn = document.createElement('button');
    collapseBtn.id = 'gstudio-fab-collapse';
    collapseBtn.type = 'button';
    collapseBtn.title = '贴边收起';
    collapseBtn.setAttribute('aria-label', '贴边收起汉化按钮');
    Object.assign(collapseBtn.style, {
      border: 'none',
      background: 'transparent',
      color: 'rgba(255, 255, 255, 0.72)',
      fontSize: '15px',
      lineHeight: '1',
      fontFamily: 'inherit',
      cursor: 'pointer',
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      margin: '0',
      outline: 'none'
    });

    fabExpandedEl.appendChild(btn);
    fabExpandedEl.appendChild(divider);
    fabExpandedEl.appendChild(collapseBtn);

    // 贴边收起态容器
    fabCollapsedEl = document.createElement('button');
    fabCollapsedEl.id = 'gstudio-fab-collapsed';
    fabCollapsedEl.type = 'button';
    fabCollapsedEl.title = '点击展开汉化按钮（可拖动）';
    fabCollapsedEl.setAttribute('aria-label', '展开汉化按钮');
    Object.assign(fabCollapsedEl.style, {
      border: 'none',
      background: 'transparent',
      color: '#fff',
      fontFamily: 'inherit',
      cursor: 'pointer',
      display: 'none',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '5px',
      padding: '10px 7px',
      margin: '0',
      outline: 'none'
    });

    fabCollapsedDot = document.createElement('span');
    Object.assign(fabCollapsedDot.style, {
      width: '6px',
      height: '6px',
      borderRadius: '50%',
      background: '#8ab4f8'
    });

    const collapsedText = document.createElement('span');
    collapsedText.textContent = '译';
    Object.assign(collapsedText.style, {
      fontSize: '12px',
      fontWeight: '600',
      lineHeight: '1'
    });

    fabCollapsedEl.appendChild(fabCollapsedDot);
    fabCollapsedEl.appendChild(collapsedText);

    fabWrap.appendChild(fabExpandedEl);
    fabWrap.appendChild(fabCollapsedEl);

    if (shadow) {
      shadow.appendChild(fabWrap);
    } else {
      fabHost.appendChild(fabWrap);
    }
    getOverlayMountRoot().appendChild(fabHost);

    // 阻止点击/鼠标事件冒泡到宿主页面（防止被画布或 Overlay 全局监听干扰）
    for (const evtName of ['mousedown', 'mouseup', 'click']) {
      fabHost.addEventListener(evtName, (e) => {
        e.stopPropagation();
      });
    }

    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (suppressNextClick) return;
      clearTimeout(aiNoticeTimer);
      aiNoticeTimer = null;
      if (enabled && (aiStatus === 'downloadable' || aiStatus === 'failed')) {
        updateButtonText('译：激活AI中...');
        const instance = await initTranslator(true);
        if (instance && enabled) {
          scanAndTranslate(document.body);
        } else if (!instance && enabled) {
          aiStatus = 'unsupported';
          updateButtonText('译：AI不可用 (词典模式)');
          aiNoticeTimer = setTimeout(() => {
            aiNoticeTimer = null;
            updateButtonText();
          }, 2200);
        }
        return;
      }
      setEnabledState(!enabled, true);
    });

    collapseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (suppressNextClick) return;
      fabState.collapsed = true;
      renderFabLayout(true);
      persistFabState();
    });

    fabCollapsedEl.addEventListener('click', (e) => {
      e.stopPropagation();
      if (suppressNextClick) return;
      fabState.collapsed = false;
      renderFabLayout(true);
      persistFabState();
    });

    bindFabDragging();
    updateButtonText();
    if (fabVisible) {
      showTopLayer(fabHost);
    }
    renderFabLayout(false);

    window.addEventListener('resize', () => {
      if (!isDraggingFab) {
        applyFabVerticalPosition();
      }
    }, { passive: true });
  }

  function updateStatusDots() {
    let dotColor = '#8ab4f8';
    if (!enabled) {
      dotColor = '#9aa0a6';
    } else if (aiStatus === 'ready') {
      dotColor = '#81c995';
    } else if (aiStatus === 'downloadable' || aiStatus === 'failed') {
      dotColor = '#fdd663';
    }
    if (fabDot) fabDot.style.background = dotColor;
    if (fabCollapsedDot) fabCollapsedDot.style.background = dotColor;
  }

  function updateButtonText(customText) {
    if (!btnLabel) return;
    updateStatusDots();
    if (customText) {
      btnLabel.textContent = customText;
      return;
    }
    if (!enabled) {
      btnLabel.textContent = '译：已关闭 (英文)';
    } else if (aiStatus === 'ready') {
      btnLabel.textContent = '译：中文 (AI+词典)';
    } else if (aiStatus === 'downloadable') {
      btnLabel.textContent = '译：中文 (点此激活AI)';
    } else if (aiStatus === 'downloading') {
      btnLabel.textContent = '译：模型加载中...';
    } else if (aiStatus === 'failed') {
      btnLabel.textContent = '译：中文 (点此重试AI)';
    } else {
      btnLabel.textContent = '译：中文 (词典模式)';
    }
  }

  if (document.body) {
    bootstrap();
  } else {
    document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
  }
})();