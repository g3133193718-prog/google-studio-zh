(() => {
  const STORAGE_KEYS = [
    'gstudio_enabled',
    'gstudio_tooltip_enabled',
    'gstudio_fab_visible',
    'gstudio_cache',
    'gstudio_custom_dict'
  ];

  const toggleEnabled = document.getElementById('toggle-enabled');
  const toggleTooltip = document.getElementById('toggle-tooltip');
  const toggleFab = document.getElementById('toggle-fab');
  const globalStatus = document.getElementById('global-status');
  const versionBadge = document.getElementById('version-badge');
  const cacheCountEl = document.getElementById('cache-count');
  const btnClearCache = document.getElementById('btn-clear-cache');
  const dictCountEl = document.getElementById('dict-count');
  const dictForm = document.getElementById('custom-dict-form');
  const inputEn = document.getElementById('dict-en');
  const inputZh = document.getElementById('dict-zh');
  const feedbackEl = document.getElementById('dict-feedback');
  const dictListEl = document.getElementById('custom-dict-list');

  let customDict = {};
  let lastCacheCount = 0;
  let feedbackTimer = null;
  let clearBtnTimer = null;

  if (chrome.runtime && typeof chrome.runtime.getManifest === 'function') {
    const manifest = chrome.runtime.getManifest();
    if (manifest && manifest.version && versionBadge) {
      versionBadge.textContent = `v${manifest.version}`;
    }
  }

  function showFeedback(message, isError = false) {
    clearTimeout(feedbackTimer);
    feedbackEl.textContent = message;
    feedbackEl.classList.toggle('is-error', isError);
    if (message) {
      feedbackTimer = setTimeout(() => {
        feedbackEl.textContent = '';
        feedbackEl.classList.remove('is-error');
      }, 2400);
    }
  }

  function renderGlobalStatus(enabled) {
    toggleEnabled.checked = enabled;
    globalStatus.textContent = enabled ? '已开启实时汉化' : '已暂停（显示英文原版）';
  }

  function renderCacheCount(cacheObj) {
    const count = cacheObj && typeof cacheObj === 'object' ? Object.keys(cacheObj).length : 0;
    lastCacheCount = count;
    cacheCountEl.textContent = `已缓存 ${count} 条`;
    if (!clearBtnTimer) {
      btnClearCache.disabled = count === 0;
      btnClearCache.textContent = '清空缓存';
    }
  }

  function renderCustomDict(dictObj) {
    customDict = dictObj && typeof dictObj === 'object' ? { ...dictObj } : {};
    const entries = Object.entries(customDict);
    dictCountEl.textContent = `${entries.length} 条`;
    dictListEl.textContent = '';

    if (entries.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'dict-empty';
      empty.textContent = '暂无自定义词条';
      dictListEl.appendChild(empty);
      return;
    }

    // 最新添加的显示在顶部
    for (const [en, zh] of entries.reverse()) {
      const item = document.createElement('div');
      item.className = 'dict-item';

      const pair = document.createElement('div');
      pair.className = 'dict-pair';

      const enSpan = document.createElement('span');
      enSpan.className = 'dict-en';
      enSpan.textContent = en;
      enSpan.title = en;

      const arrow = document.createElement('span');
      arrow.className = 'dict-arrow';
      arrow.textContent = '→';

      const zhSpan = document.createElement('span');
      zhSpan.className = 'dict-zh';
      zhSpan.textContent = zh;
      zhSpan.title = zh;

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn-delete';
      delBtn.textContent = '×';
      delBtn.title = `删除「${en}」`;
      delBtn.setAttribute('aria-label', `删除 ${en}`);
      delBtn.addEventListener('click', () => {
        const next = { ...customDict };
        delete next[en];
        chrome.storage.local.set({ gstudio_custom_dict: next }, () => {
          renderCustomDict(next);
          showFeedback('已删除词条');
        });
      });

      pair.appendChild(enSpan);
      pair.appendChild(arrow);
      pair.appendChild(zhSpan);
      item.appendChild(pair);
      item.appendChild(delBtn);
      dictListEl.appendChild(item);
    }
  }

  function loadState() {
    chrome.storage.local.get(STORAGE_KEYS, (res) => {
      const enabled = typeof res.gstudio_enabled === 'boolean' ? res.gstudio_enabled : true;
      const tooltipEnabled = typeof res.gstudio_tooltip_enabled === 'boolean' ? res.gstudio_tooltip_enabled : true;
      const fabVisible = typeof res.gstudio_fab_visible === 'boolean' ? res.gstudio_fab_visible : true;

      renderGlobalStatus(enabled);
      toggleTooltip.checked = tooltipEnabled;
      toggleFab.checked = fabVisible;
      renderCacheCount(res.gstudio_cache);
      renderCustomDict(res.gstudio_custom_dict);
    });
  }

  toggleEnabled.addEventListener('change', () => {
    const enabled = toggleEnabled.checked;
    renderGlobalStatus(enabled);
    chrome.storage.local.set({ gstudio_enabled: enabled });
  });

  toggleTooltip.addEventListener('change', () => {
    chrome.storage.local.set({ gstudio_tooltip_enabled: toggleTooltip.checked });
  });

  toggleFab.addEventListener('change', () => {
    chrome.storage.local.set({ gstudio_fab_visible: toggleFab.checked });
  });

  btnClearCache.addEventListener('click', () => {
    chrome.storage.local.set({ gstudio_cache: {} }, () => {
      lastCacheCount = 0;
      cacheCountEl.textContent = '已缓存 0 条';
      btnClearCache.disabled = true;
      btnClearCache.textContent = '已清空';
      clearTimeout(clearBtnTimer);
      clearBtnTimer = setTimeout(() => {
        clearBtnTimer = null;
        btnClearCache.textContent = '清空缓存';
        btnClearCache.disabled = lastCacheCount === 0;
      }, 1500);
    });
  });

  dictForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const en = inputEn.value.trim();
    const zh = inputZh.value.trim();

    if (!en || !zh) {
      showFeedback('请同时填写英文原文和中文译文', true);
      if (!en) inputEn.focus();
      else inputZh.focus();
      return;
    }

    const next = { ...customDict };
    // 大小写不敏感去重，避免同一英文出现多条冲突记录
    const lowerEn = en.toLowerCase();
    let replaced = false;
    for (const existingKey of Object.keys(next)) {
      if (existingKey.toLowerCase() === lowerEn) {
        delete next[existingKey];
        replaced = true;
      }
    }
    next[en] = zh;

    chrome.storage.local.set({ gstudio_custom_dict: next }, () => {
      renderCustomDict(next);
      inputEn.value = '';
      inputZh.value = '';
      inputEn.focus();
      showFeedback(replaced ? '已更新同名词条并实时生效' : '已添加并实时生效');
    });
  });

  if (chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== 'local') return;
      if (changes.gstudio_enabled && typeof changes.gstudio_enabled.newValue === 'boolean') {
        renderGlobalStatus(changes.gstudio_enabled.newValue);
      }
      if (changes.gstudio_tooltip_enabled && typeof changes.gstudio_tooltip_enabled.newValue === 'boolean') {
        toggleTooltip.checked = changes.gstudio_tooltip_enabled.newValue;
      }
      if (changes.gstudio_fab_visible && typeof changes.gstudio_fab_visible.newValue === 'boolean') {
        toggleFab.checked = changes.gstudio_fab_visible.newValue;
      }
      if (changes.gstudio_cache) {
        renderCacheCount(changes.gstudio_cache.newValue);
      }
      if (changes.gstudio_custom_dict) {
        renderCustomDict(changes.gstudio_custom_dict.newValue);
      }
    });
  }

  loadState();
})();
