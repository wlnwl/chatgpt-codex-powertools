const STORAGE_KEY = 'ccp_powertools_settings_v1';

export function bootPowertools({ win = window, doc = document, initialSettings = {}, mode = 'cdp', embeddedChatgpt = false, revision = 'winter', petArtCss = '' } = {}) {
  const dom = createDomUtils(doc);

  // Preserve the editor when upgrading a window that already has Powertools.
  const previous = win.__ccpRuntimeController;
  if (previous?.revision === revision && typeof win.__ccpApplySettings === 'function') {
    win.__ccpApplySettings(initialSettings);
    return previous;
  }
  if (previous) {
    const filter = doc.querySelector('.ccp-sidebar-filter-wrap[data-ccp-ui="1"] .ccp-sidebar-filter');
    if (filter?.value) {
      filter.value = '';
      filter.dispatchEvent(new win.Event('input', { bubbles: true }));
    }
    previous.destroy?.();
  }

  const pendingRpc = new Map();
  let nextReqId = 1;

  win.__ccpOnHostReply = function (reqId, reply) {
    const entry = pendingRpc.get(reqId);
    if (!entry) return;
    pendingRpc.delete(reqId);
    if (reply?.ok) entry.resolve(reply.data);
    else entry.reject(new Error(reply?.error || 'Host RPC error'));
  };

  function callHostRpc(method, params) {
    if (typeof win.__ccpHostRpc !== 'function') return Promise.resolve(null);
    return new Promise((resolve, reject) => {
      const reqId = `ccp-${nextReqId++}`;
      const timer = setTimeout(() => {
        pendingRpc.delete(reqId);
        reject(new Error('Host RPC timeout'));
      }, 4000);
      pendingRpc.set(reqId, {
        resolve: (d) => { clearTimeout(timer); resolve(d); },
        reject: (e) => { clearTimeout(timer); reject(e); },
      });
      try {
        win.__ccpHostRpc(JSON.stringify({ reqId, method, params }));
      } catch (err) {
        clearTimeout(timer);
        pendingRpc.delete(reqId);
        reject(err);
      }
    });
  }

  function mergeDeep(base, patch) {
    if (!patch || typeof patch !== 'object') return { ...base };
    return {
      ...base,
      ...patch,
      wallpaper: patch.wallpaper
        ? { ...(base.wallpaper || {}), ...patch.wallpaper }
        : (base.wallpaper ? { ...base.wallpaper } : undefined),
      woodfish: { ...base.woodfish, ...patch.woodfish },
    };
  }

  function persistLocalFallback(settingsObj) {
    try {
      win.localStorage?.setItem(STORAGE_KEY, JSON.stringify(settingsObj));
    } catch {}
    try {
      if (typeof chrome !== 'undefined' && chrome.storage?.local) {
        chrome.storage.local.set({ [STORAGE_KEY]: settingsObj });
      }
    } catch {}
  }

  function loadLocalFallback() {
    try {
      const raw = win.localStorage?.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch {}
    return null;
  }

  let currentSettings = mergeDeep({}, initialSettings);
  if (mode === 'extension') {
    const localSaved = loadLocalFallback();
    if (localSaved) currentSettings = mergeDeep(currentSettings, localSaved);
  }

  const wallpaperCtrl = createWallpaperController({ doc, win, dom });
  const outlineCtrl = createOutlineController({ doc, win, dom });
  const codeDiffCtrl = createCodeDiffController({ doc, dom });
  const summaryCardCtrl = createSummaryCardController({ doc, dom });
  const woodfishShellCtrl = createWoodfishShellController({ doc, win, dom });
  const woodfishComposerCtrl = createWoodfishComposerController({ doc, win, dom });
  const woodfishStreamCtrl = createWoodfishStreamController({ doc, win, dom });
  const usageCtrl = createComposerUsageController({
    doc, win, dom,
    readUsage: (threadId, visibleStarts) => callHostRpc('getComposerUsage', { threadId, visibleStarts }),
  });
  const settingsPanelCtrl = createSettingsPanelController({
    doc,
    win,
    dom,
    compressWallpaperFile,
    onPreviewSnowDensity: (value) => sidebarComposerCtrl.previewSnowDensity(value),
    onResetCatPositions: () => sidebarComposerCtrl.resetCatPositions(),
    onClearSnowbank: () => sidebarComposerCtrl.clearSnowbank(),
    onUpdate: (patch) => {
      const next = mergeDeep(currentSettings, patch);
      applyAll(next);
      persistLocalFallback(next);
      if (mode === 'cdp') {
        callHostRpc('saveSettings', next).catch(() => {});
      }
    },
    onReset: () => {
      if (mode === 'cdp') {
        callHostRpc('resetSettings', {}).then((fresh) => {
          if (fresh) {
            const hadVideo = currentSettings.wallpaper?.videoId;
            applyAll(fresh);
            persistLocalFallback(fresh);
            if (hadVideo) removeWallpaperVideo(win).catch(() => {});
          }
        }).catch(() => {
          applyAll(initialSettings);
          persistLocalFallback(initialSettings);
        });
      } else {
        applyAll(initialSettings);
        persistLocalFallback(initialSettings);
      }
    },
  });
  const sidebarComposerCtrl = createSidebarComposerController({
    doc, win, dom,
    onOpenSettings: button => settingsPanelCtrl.setModalOpen(true, button),
  });

  function applyRootAttributes(settings) {
    const html = doc.documentElement;
    if (!html) return { surface: 'chatgpt', effTheme: 'dark' };
    const surface = dom.detectSurface(win);
    const palette = Object.hasOwn(WOODFISH_PALETTES, settings.palette) && WOODFISH_PALETTES[settings.palette];
    const effTheme = palette?.mode || dom.resolveEffectiveTheme(win, settings.theme);

    html.setAttribute('data-ccp-enabled', settings.enabled ? '1' : '0');
    html.setAttribute('data-ccp-surface', surface);
    html.setAttribute('data-ccp-embedded-chatgpt', mode === 'cdp' && embeddedChatgpt && surface === 'chatgpt' ? '1' : '0');
    html.setAttribute('data-ccp-theme', effTheme);
    html.setAttribute('data-ccp-palette', settings.palette || 'obsidian');
    html.setAttribute('data-ccp-accent', settings.accent || 'prism');
    html.setAttribute('data-ccp-composer-glow', settings.composerGlow ? '1' : '0');
    html.setAttribute('data-ccp-cjk', settings.fontCjkEnhance ? '1' : '0');
    html.setAttribute('data-ccp-ligatures', settings.codeLigatures ? '1' : '0');
    const woodfishText = settings.enabled && surface === 'codex' && settings.woodfish?.enabled !== false;
    html.setAttribute('data-ccp-woodfish-reply-color', woodfishText && settings.woodfish?.rainbowText ? '1' : '0');
    html.setAttribute('data-ccp-woodfish-code-color', woodfishText && settings.woodfish?.codeGradient ? '1' : '0');

    return { surface, effTheme, palette };
  }

  let styledTheme;
  let woodfishSettings;
  const motionSurface = surface => surface === 'chatgpt' && mode === 'cdp' && embeddedChatgpt ? 'embedded-chatgpt' : surface;
  function applyPrismStyles(effTheme, palette, surface) {
    dom.applyStyleSheet('ccp-obsidian-prism-css',
      buildPrismCss(currentSettings, effTheme, palette, surface) + buildAgentWorkflowCss() + petArtCss);
    styledTheme = effTheme;
  }

  function applyAll(nextSettings) {
    currentSettings = mergeDeep({}, nextSettings);
    const { surface, effTheme, palette } = applyRootAttributes(currentSettings);
    applyPrismStyles(effTheme, palette, surface);

    wallpaperCtrl.apply(currentSettings);
    outlineCtrl.apply(currentSettings);
    codeDiffCtrl.apply(currentSettings);
    summaryCardCtrl.apply(currentSettings, surface);
    sidebarComposerCtrl.apply(currentSettings);
    usageCtrl.apply(currentSettings);
    woodfishSettings = currentSettings.woodfish.enabled === false ? { ...currentSettings, woodfish: {} } : currentSettings;
    woodfishShellCtrl.apply(woodfishSettings, surface);
    woodfishComposerCtrl.apply(woodfishSettings, motionSurface(surface));
    woodfishStreamCtrl.apply(woodfishSettings, motionSurface(surface));
    settingsPanelCtrl.apply(
      currentSettings,
      surface,
      mode === 'cdp' ? '实时写入 ~/.chatgpt-codex-powertools/settings.json' : '保存于浏览器本地存储'
    );
    settingsPanelCtrl.setComposerTriggerAvailable(sidebarComposerCtrl.hasSettingsCat());
  }

  win.__ccpApplySettings = applyAll;

  let rafPending = false;
  let disposed = false;
  function scheduleRefresh() {
    if (rafPending) return;
    rafPending = true;
    const trigger = () => {
      rafPending = false;
      if (disposed) return;
      const { effTheme, surface, palette } = applyRootAttributes(currentSettings);
      if (styledTheme !== effTheme || !doc.getElementById('ccp-obsidian-prism-css')) applyPrismStyles(effTheme, palette, surface);
      if (!currentSettings.enabled) {
        sidebarComposerCtrl.refresh();
        settingsPanelCtrl.setComposerTriggerAvailable(sidebarComposerCtrl.hasSettingsCat());
        return;
      }
      wallpaperCtrl.apply(currentSettings);
      outlineCtrl.refresh();
      codeDiffCtrl.refresh();
      summaryCardCtrl.refresh();
      sidebarComposerCtrl.refresh();
      settingsPanelCtrl.setComposerTriggerAvailable(sidebarComposerCtrl.hasSettingsCat());
      usageCtrl.refresh();
      woodfishComposerCtrl.apply(woodfishSettings, motionSurface(surface));
    };
    if (typeof win.requestAnimationFrame === 'function') {
      win.requestAnimationFrame(trigger);
    } else {
      setTimeout(trigger, 120);
    }
  }

  const observer = typeof MutationObserver === 'function'
    ? new MutationObserver((mutations) => {
        for (let i = 0; i < mutations.length; i++) {
          const m = mutations[i];
          const target = m.target;
          if (target?.closest?.('[data-ccp-ui="1"]')) continue;
          if (m.type === 'attributes' && target === doc.documentElement && m.attributeName?.startsWith('data-ccp-')) {
            continue;
          }
          if ((m.attributeName === 'aria-label' || m.attributeName === 'data-testid') &&
              !target.closest?.('[data-ccp-winter-host="1"]')) continue;
          if ((m.attributeName === 'aria-current' || m.attributeName === 'data-sidebar-indicator') &&
              !target.hasAttribute?.('data-app-action-sidebar-thread-id')) continue;
          // Background task completion must stop the clock even when animation frames are suspended.
          if (doc.hidden) sidebarComposerCtrl.updateWinterActivity();
          scheduleRefresh();
          break;
        }
      })
    : null;

  function onScroll() {
    if (currentSettings.enabled && currentSettings.outlineEnabled) outlineCtrl.updateActive();
  }

  const start = () => {
    applyAll(currentSettings);
    if (observer && doc.documentElement) {
      observer.observe(doc.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: [
          'data-theme', 'data-reduced-motion', 'class', 'aria-label', 'data-testid', 'aria-current', 'data-sidebar-indicator',
          'data-app-shell-active-page', 'hidden', 'inert', 'aria-hidden',
          'data-codex-history-swipe-page', 'data-app-action-sidebar-thread-active',
          'data-codex-composer-root', 'data-composer-surface-variant',
        ],
      });
    }
    if (win.addEventListener) {
      win.addEventListener('scroll', onScroll, { passive: true, capture: true });
    }
  };

  if (doc.readyState === 'loading' && doc.addEventListener) {
    doc.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }

  if (mode === 'extension' && typeof chrome !== 'undefined' && chrome.storage?.local) {
    try {
      chrome.storage.local.get([STORAGE_KEY], (res) => {
        if (res && res[STORAGE_KEY]) {
          applyAll(mergeDeep(currentSettings, res[STORAGE_KEY]));
        }
      });
    } catch {}
  }

  const controller = {
    revision,
    apply: applyAll,
    resetCatPositions: () => sidebarComposerCtrl.resetCatPositions(),
    getSettings: () => currentSettings,
    destroy: () => {
      disposed = true;
      observer?.disconnect?.();
      win.removeEventListener?.('scroll', onScroll, true);
      doc.removeEventListener?.('DOMContentLoaded', start);
      usageCtrl.destroy();
      wallpaperCtrl.destroy();
      outlineCtrl.destroy();
      codeDiffCtrl.destroy();
      summaryCardCtrl.destroy();
      sidebarComposerCtrl.destroy();
      woodfishShellCtrl.destroy();
      woodfishComposerCtrl.destroy();
      woodfishStreamCtrl.destroy();
      settingsPanelCtrl.destroy();
      const styleEl = doc.getElementById('ccp-obsidian-prism-css');
      styleEl?.remove?.();
      const html = doc.documentElement;
      if (html) {
        for (const attr of [...html.getAttributeNames()]) {
          if (attr.startsWith('data-ccp-')) html.removeAttribute(attr);
        }
      }
      delete win.__ccpRuntimeController;
    },
  };

  win.__ccpRuntimeController = controller;
  return controller;
}
