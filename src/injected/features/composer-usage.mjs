const TOKEN_DETAIL_STYLE_ID = 'ccp-composer-token-detail-css';
const TOKEN_DETAIL_CSS = `
.ccp-metric-detail-trigger {
  display: inherit;
  align-items: inherit;
  gap: inherit;
  border: 0;
  padding: 2px;
  margin: -2px;
  border-radius: 5px;
  color: inherit;
  background: transparent;
  font: inherit;
  font-variant-numeric: inherit;
  white-space: inherit;
  -webkit-app-region: no-drag;
}
.ccp-metric-detail-trigger:focus-visible { outline: 2px solid var(--ccp-accent, Highlight); }
.ccp-token-detail {
  position: fixed;
  inset: auto;
  margin: 0;
  box-sizing: border-box;
  width: min(294px, calc(100vw - 16px));
  overflow: auto;
  z-index: 1001;
  padding: 12px;
  border: 1px solid var(--ccp-border-strong, rgba(128,128,128,.45));
  border-radius: 12px;
  color: var(--ccp-fg, CanvasText);
  background: var(--ccp-popover-bg, Canvas);
  box-shadow: 0 10px 32px rgba(0,0,0,.24);
  font: 500 12px/1.4 var(--ccp-sans, system-ui);
  white-space: normal;
  -webkit-app-region: no-drag;
}
.ccp-token-detail[hidden] { display: none; }
.ccp-token-detail h2 { margin: 0 0 8px; font: 650 13px/1.4 var(--ccp-sans, system-ui); }
.ccp-token-detail dl { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 5px 12px; margin: 0; }
.ccp-token-detail dt { min-width: 0; color: var(--ccp-fg-secondary, CanvasText); }
.ccp-token-detail dd { min-width: 0; max-width: 155px; margin: 0; text-align: end; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.ccp-token-detail p { color: var(--ccp-fg-secondary, CanvasText); margin: 8px 0 0; }
`;

export function createComposerUsageController({ doc, win, dom, readUsage }) {
  const intervalMs = 3000;
  const uuid = '[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}';
  const threadIdPattern = new RegExp('^(?:local:)?(' + uuid + ')$', 'i');
  const routePattern = new RegExp('/(?:local|threads?|conversation)/(' + uuid + ')(?:[/?#]|$)', 'i');
  let enabled = false;
  let destroyed = false;
  let timer = null;
  let selectionObserver = null;
  let firstOutputObserver = null;
  let watchedItem = null;
  const visibleStarts = new Map();
  let observedHost = null;
  let resizeObserver = null;
  let threadId = null;
  let generation = 0;
  let pending = false;
  let nextRead = 0;
  let data = null;
  let panel = null;
  let contextValue = null;
  let speedValue = null;
  let detailTrigger = null;
  let detailCard = null;
  let detailValues = null;
  let detailPinned = false;
  let detailCloseTimer = null;
  const countFormat = new Intl.NumberFormat('zh-CN');
  const detailFields = [
    ['inputTokens', '输入 Token'],
    ['outputTokens', '输出 Token'],
    ['cachedInputTokens', '缓存输入 Token'],
    ['reasoningTokens', '推理 Token'],
    ['modelContextWindow', '上下文窗口'],
    ['model', '模型'],
  ];

  function conversationComposer() {
    const root = resolveActiveComposer(doc);
    // Codex also uses this attribute for cached and active conversation pages.
    const surface = root?.closest('[data-rail-home-surface]')?.getAttribute('data-rail-home-surface');
    return surface === 'home' ? null : root;
  }

  function activeThread(root) {
    const scope = root.closest('[data-thread-id], [data-conversation-id]');
    const id = scope?.getAttribute('data-thread-id') || scope?.getAttribute('data-conversation-id');
    const direct = threadIdPattern.exec(id || '') || routePattern.exec(win.location.href);
    if (direct) return direct[1].toLowerCase();
    // Codex Desktop uses an in-memory router; the sidebar can render duplicate rows for a pinned thread.
    const current = doc.querySelectorAll('[aria-current="page"][data-app-action-sidebar-thread-id]');
    const rows = current.length ? current : doc.querySelectorAll(
      '[data-app-action-sidebar-thread-active="true"][data-app-action-sidebar-thread-id]',
    );
    const localIds = new Set();
    for (const row of rows) {
      const match = threadIdPattern.exec(row.getAttribute('data-app-action-sidebar-thread-id') || '');
      if (match) localIds.add(match[1].toLowerCase());
    }
    return localIds.size === 1 ? localIds.values().next().value : null;
  }

  function changeThread(id) {
    if (id === threadId) return;
    closeDetail();
    stopWatchingFirstOutput();
    visibleStarts.clear();
    generation++;
    threadId = id;
    pending = false;
    nextRead = 0;
    data = null;
  }

  function stopWatchingFirstOutput() {
    firstOutputObserver?.disconnect();
    firstOutputObserver = null;
    watchedItem = null;
  }

  function onNativeOutput(event) {
    const envelope = event.data;
    if (event.source !== win || envelope?.type !== 'mcp-notification' || envelope.hostId !== 'local') return;
    const { method, params } = envelope;
    if (typeof params?.threadId !== 'string' || params.threadId.toLowerCase() !== threadId) return;
    if (method === 'turn/completed') {
      stopWatchingFirstOutput();
      nextRead = 0;
      refresh();
      return;
    }
    const item = params?.item;
    if (item?.type !== 'agentMessage' || typeof item.id !== 'string') return;
    if (method === 'item/completed') {
      if (watchedItem === item.id) stopWatchingFirstOutput();
      nextRead = 0;
      refresh();
      return;
    }
    if (method !== 'item/started' || doc.hidden || !win.MutationObserver || !win.CSS?.escape ||
        typeof params.turnId !== 'string' || visibleStarts.has(item.id) || watchedItem === item.id) return;
    const composer = conversationComposer();
    if (!composer || activeThread(composer) !== threadId) return;
    const timeline = composer.closest('[data-app-action-timeline-scroll]') ||
      resolveActivePage(doc)?.querySelector('[data-app-action-timeline-scroll]');
    if (!timeline) return;
    const escape = win.CSS.escape;
    const host = '[data-response-update-host="local"][data-response-update-thread="' + escape(params.threadId) +
      '"][data-response-update-turn="' + escape(params.turnId) + '"][data-response-update-item="' + escape(item.id) + '"]';
    const messageSelector = host + ' [data-markdown-text-style="assistant-message"]';
    stopWatchingFirstOutput();
    if (timeline.querySelector(messageSelector)?.textContent.trim()) return;
    watchedItem = item.id;
    const sample = () => {
      if (doc.hidden || !timeline.isConnected || activeThread(composer) !== threadId) {
        stopWatchingFirstOutput();
        return;
      }
      const message = timeline.querySelector(messageSelector);
      if (!message || !message.textContent.trim() ||
          (typeof message.checkVisibility === 'function' && !message.checkVisibility({ visibilityProperty: true }))) return;
      visibleStarts.set(item.id, Date.now());
      if (visibleStarts.size > 8) visibleStarts.delete(visibleStarts.keys().next().value);
      stopWatchingFirstOutput();
    };
    firstOutputObserver = new win.MutationObserver(sample);
    firstOutputObserver.observe(timeline, { childList: true, characterData: true, subtree: true });
  }

  function metric(key, label) {
    const value = dom.el('span', { className: 'ccp-metric-value' }, '—');
    const node = dom.el('span', { dataset: { metric: key } }, [
      dom.el('span', { className: 'ccp-metric-label' }, label), value,
    ]);
    return { value, node };
  }

  function render() {
    const context = data?.contextPercent;
    const speed = data?.outputTokensPerSecond;
    const percent = Number.isFinite(context) && context >= 0 && context <= 100 ? Math.round(context) + '%' : '—';
    const throughput = Number.isFinite(speed) && speed >= 0 ? Number(speed.toFixed(1)) + ' tok/s' : '—';
    if (contextValue && contextValue.textContent !== percent) contextValue.textContent = percent;
    if (speedValue && speedValue.textContent !== throughput) speedValue.textContent = throughput;
    if (!detailValues) return;
    const details = data?.details;
    for (const [key] of detailFields) {
      const value = details?.[key];
      const formatted = key === 'model' && typeof value === 'string' && value.trim()
        ? value.trim() : Number.isSafeInteger(value) && value >= 0 ? countFormat.format(value) : '—';
      if (detailValues[key].textContent !== formatted) detailValues[key].textContent = formatted;
    }
    const count = details?.visibleOutputTokens;
    const duration = details?.visibleDurationMs;
    const sample = Number.isSafeInteger(count) && count > 0 && Number.isFinite(duration) && duration > 0
      ? `速度样本 ${countFormat.format(count)} Token / ${Number((duration / 1000).toFixed(2))} 秒` : '';
    if (detailValues.sample.textContent !== sample) detailValues.sample.textContent = sample;
    detailValues.sample.hidden = !sample;
  }

  function cancelDetailClose() {
    if (detailCloseTimer !== null) win.clearTimeout(detailCloseTimer);
    detailCloseTimer = null;
  }

  function closeDetail() {
    cancelDetailClose();
    detailPinned = false;
    if (!detailCard) return;
    detailCard.remove();
    detailCard = detailValues = null;
    detailTrigger?.setAttribute('aria-expanded', 'false');
    win.removeEventListener('resize', positionDetail);
    win.removeEventListener('scroll', positionDetail, true);
    win.removeEventListener('pointerdown', onDetailOutside, true);
    win.removeEventListener('keydown', onDetailEscape, true);
  }

  function positionDetail() {
    if (!detailCard || !detailTrigger) return;
    const rect = detailTrigger.getBoundingClientRect();
    const above = rect.top - 8;
    const below = win.innerHeight - rect.bottom - 8;
    const placeAbove = above >= 240 || above >= below;
    detailCard.style.maxHeight = Math.max(0, (placeAbove ? above : below) - 8) + 'px';
    detailCard.style.left = Math.max(8, Math.min(rect.left, win.innerWidth - detailCard.offsetWidth - 8)) + 'px';
    detailCard.style.top = placeAbove ? 'auto' : rect.bottom + 8 + 'px';
    detailCard.style.bottom = placeAbove ? win.innerHeight - rect.top + 8 + 'px' : 'auto';
  }

  function scheduleDetailClose() {
    cancelDetailClose();
    if (detailPinned || !detailCard) return;
    detailCloseTimer = win.setTimeout(() => {
      detailCloseTimer = null;
      if (doc.activeElement !== detailTrigger && !detailTrigger?.matches(':hover') && !detailCard?.matches(':hover')) closeDetail();
    }, 140);
  }

  function onDetailOutside(event) {
    if (!detailTrigger?.contains(event.target) && !detailCard?.contains(event.target)) closeDetail();
  }

  function onDetailEscape(event) {
    if (event.key !== 'Escape' || event.isComposing || (!detailPinned && doc.activeElement !== detailTrigger)) return;
    if (doc.activeElement === detailTrigger) {
      event.preventDefault();
      event.stopPropagation();
    }
    closeDetail();
  }

  function showDetail() {
    cancelDetailClose();
    if (detailCard || !detailTrigger?.isConnected || doc.querySelector('.ccp-modal[open]')) return;
    dom.applyStyleSheet(TOKEN_DETAIL_STYLE_ID, TOKEN_DETAIL_CSS);
    detailValues = {};
    const list = dom.el('dl', {}, detailFields.flatMap(([key, label]) => {
      const value = dom.el('dd', {}, '—');
      detailValues[key] = value;
      return [dom.el('dt', {}, label), value];
    }));
    detailValues.sample = dom.el('p');
    detailCard = dom.el('div', {
      id: 'ccp-composer-token-detail',
      className: 'ccp-token-detail',
      dataset: { ccpUi: '1' },
      role: 'region',
      'aria-labelledby': 'ccp-composer-token-detail-title',
      onPointerEnter: cancelDetailClose,
      onPointerLeave: scheduleDetailClose,
    }, [dom.el('h2', { id: 'ccp-composer-token-detail-title' }, '最近用量'), list, detailValues.sample]);
    if (typeof detailCard.showPopover === 'function') detailCard.setAttribute('popover', 'manual');
    panel.appendChild(detailCard);
    if (typeof detailCard.showPopover === 'function') detailCard.showPopover();
    detailTrigger.setAttribute('aria-expanded', 'true');
    win.addEventListener('resize', positionDetail);
    win.addEventListener('scroll', positionDetail, true);
    win.addEventListener('pointerdown', onDetailOutside, true);
    win.addEventListener('keydown', onDetailEscape, true);
    render();
    positionDetail();
  }

  function clearPanel() {
    closeDetail();
    resizeObserver?.disconnect();
    resizeObserver = null;
    observedHost = null;
    panel?.remove();
    panel = contextValue = speedValue = detailTrigger = null;
  }

  function mount(root) {
    const host = root.querySelector('[data-composer-surface-variant]') || root;
    const leading = host.querySelector('[data-composer-leading-controls]');
    const candidate = leading?.parentElement || host.querySelector('[data-composer-footer-responsive], [role="toolbar"]');
    // A narrow composer also occurs beside the IDE pane in a full-width window.
    const width = candidate?.getBoundingClientRect().width;
    const toolbar = width > 0 && width < 450 ? null : candidate;
    const parent = toolbar || host;
    if (observedHost !== host && win.ResizeObserver) {
      resizeObserver?.disconnect();
      observedHost = host;
      resizeObserver = new win.ResizeObserver(refresh);
      resizeObserver.observe(host);
    }
    if (!panel) {
      const context = metric('context', '上下文');
      const speed = metric('speed', '速度');
      detailTrigger = dom.el('button', {
        type: 'button',
        className: 'ccp-metric-detail-trigger',
        'aria-description': '查看 Token 用量明细',
        'aria-controls': 'ccp-composer-token-detail',
        'aria-expanded': 'false',
        onPointerEnter: (event) => { if (event.pointerType !== 'touch') showDetail(); },
        onPointerLeave: scheduleDetailClose,
        onFocus: showDetail,
        onBlur: scheduleDetailClose,
        onClick: () => {
          if (detailPinned) closeDetail();
          else {
            showDetail();
            detailPinned = Boolean(detailCard);
          }
        },
      }, [context.node, speed.node]);
      panel = dom.el('div', { className: 'ccp-composer-usage', dataset: { ccpUi: '1' } }, [detailTrigger]);
      contextValue = context.value;
      speedValue = speed.value;
    }
    if (!doc.getElementById(TOKEN_DETAIL_STYLE_ID)) dom.applyStyleSheet(TOKEN_DETAIL_STYLE_ID, TOKEN_DETAIL_CSS);
    const placement = toolbar ? 'toolbar' : 'footer';
    if (panel.dataset.placement === placement && panel.parentElement === parent) return;
    closeDetail();
    panel.dataset.placement = placement;
    parent.insertBefore(panel, toolbar ? leading?.nextSibling || null : null);
  }

  function refresh() {
    if (!enabled || destroyed) return;
    const root = conversationComposer();
    changeThread(root ? activeThread(root) : null);
    if (!root) {
      clearPanel();
      return;
    }
    mount(root);
    render();
    if (!threadId || pending || Date.now() < nextRead || typeof readUsage !== 'function') return;
    pending = true;
    nextRead = Date.now() + intervalMs;
    const request = generation;
    const id = threadId;
    const settle = (result) => {
      if (request !== generation || !enabled || destroyed) return;
      pending = false;
      const currentRoot = conversationComposer();
      if (!currentRoot || activeThread(currentRoot) !== id) {
        refresh();
        return;
      }
      data = result;
      render();
    };
    const starts = [...visibleStarts].map(([itemId, at]) => ({ itemId, at }));
    Promise.resolve().then(() => readUsage(id, starts)).then(settle, () => settle(null));
  }

  function stop() {
    enabled = false;
    if (timer !== null) win.clearInterval(timer);
    timer = null;
    selectionObserver?.disconnect();
    selectionObserver = null;
    win.removeEventListener?.('message', onNativeOutput);
    changeThread(null);
    clearPanel();
    doc.getElementById(TOKEN_DETAIL_STYLE_ID)?.remove();
  }
  function apply(settings) {
    if (destroyed) return;
    if (!settings?.enabled || settings.composerUsage === false || dom.detectSurface(win) !== 'codex') {
      stop();
      return;
    }
    if (!enabled) win.addEventListener?.('message', onNativeOutput);
    enabled = true;
    refresh();
    if (timer === null && win.setInterval) timer = win.setInterval(refresh, intervalMs);
    if (!selectionObserver && win.MutationObserver) {
      selectionObserver = new win.MutationObserver(refresh);
      selectionObserver.observe(doc.documentElement, {
        subtree: true, attributes: true,
        attributeFilter: [
          'aria-current', 'data-app-action-sidebar-thread-active', 'data-app-action-sidebar-thread-id',
          'data-thread-id', 'data-conversation-id', 'data-rail-home-surface',
        ],
      });
    }
  }
  function destroy() {
    destroyed = true;
    stop();
  }
  return { apply, refresh, destroy };
}
