const OUTLINE_HIDDEN = '[data-ccp-ui="1"], [data-app-shell-active-page="false"], [hidden], [inert], [aria-hidden="true"]';
const OUTLINE_DIFF_HEADER = '[class~="group/turn-diff-header"]';
const OUTLINE_REPLY = '[data-turn-response], [data-response-update-host], [data-message-author-role="assistant"]';
const OUTLINE_TIMELINE = '[data-app-action-timeline-scroll]';

function outlineText(node) {
  return String(node?.textContent || '').replace(/\s+/g, ' ').trim();
}

export function extractUserTurns(doc, scope = resolveActivePage(doc) || doc) {
  const candidates = scope.querySelectorAll([
    '[data-user-message-bubble="true"]',
    '[data-message-author-role="user"]',
    '[data-markdown-user-message]',
    'article[data-testid^="conversation-turn-"] [data-message-author-role="user"]',
    '[data-testid="user-message"]',
  ].join(','));

  const results = [];
  const seenNodes = new Set();

  for (let i = 0; i < candidates.length; i++) {
    const node = candidates[i];
    if (node.closest(OUTLINE_HIDDEN)) continue;

    // Normalize nested markdown spans inside a single turn bubble to one turn anchor
    const container =
      node.closest?.('[data-user-message-bubble="true"]') ||
      node.closest?.('article[data-testid^="conversation-turn-"]') ||
      node.closest?.('[data-message-author-role="user"]') ||
      node.closest?.('[data-markdown-user-message]') ||
      node;

    if (seenNodes.has(container)) continue;
    let isNested = false;
    for (const prev of seenNodes) {
      if (prev.contains?.(container) || container.contains?.(prev)) {
        isNested = true;
        break;
      }
    }
    if (isNested) continue;

    const rawText = outlineText(container);
    if (!rawText) continue;

    seenNodes.add(container);
    results.push({
      index: results.length + 1,
      node: container,
      text: rawText.slice(0, 120),
    });
  }
  return results;
}

function extractOutlineEntries(doc, scope) {
  const entries = extractUserTurns(doc, scope).map(turn => ({
    ...turn, kind: 'question', label: `#${turn.index}`
  }));
  const timeline = scope.querySelector(OUTLINE_TIMELINE) || scope;
  for (const node of timeline.querySelectorAll(`h1, h2, h3, ${OUTLINE_DIFF_HEADER}`)) {
    if (node.closest(OUTLINE_HIDDEN)) continue;
    const index = entries.length + 1;
    if (node.matches(OUTLINE_DIFF_HEADER)) {
      const filename = node.querySelector('.truncate.font-medium, .truncate');
      const directory = filename?.nextElementSibling;
      const dir = directory?.matches('.truncate') ? outlineText(directory).replace(/[\\/]+$/, '') : '';
      const name = outlineText(filename) || '文件变更';
      entries.push({ node, kind: 'file', index, text: dir ? `${dir}/${name}` : name, displayText: name });
    } else if (node.closest(OUTLINE_REPLY) && !node.closest('[data-turn-activity-window], [data-user-message-bubble="true"]')) {
      const text = outlineText(node);
      const level = Number(node.tagName.slice(1));
      if (text) entries.push({ node, kind: 'heading', index, text, level, label: `H${level}` });
    }
  }
  return entries;
}

export function findScrollContainer(doc, anchorNode) {
  const page = resolveActivePage(doc);
  const scope = page || doc;
  let cur = !page || page.contains(anchorNode) ? anchorNode : null;
  const timeline = cur?.closest?.(OUTLINE_TIMELINE) || scope.querySelector(OUTLINE_TIMELINE);
  if (timeline && !timeline.closest(OUTLINE_HIDDEN)) return timeline;
  while (cur && cur !== doc.body && cur !== doc.documentElement) {
    if (cur.scrollHeight > cur.clientHeight + 24) return cur;
    if (cur === page) break;
    cur = cur.parentElement;
  }
  const scrollHost = [...scope.querySelectorAll(
    '[data-app-action-timeline-scroll], [data-paragen-scroll-root], .thread-scroll-container, main [class*="overflow-y-auto"]'
  )].find(node => !node.closest?.('[data-app-shell-active-page="false"]'));
  return scrollHost ||
    doc.scrollingElement ||
    doc.documentElement;
}

export function createOutlineController({ doc, win, dom }) {
  let hostEl = null;
  let railEl = null;
  let drawerEl = null;
  let drawerButton = null;
  let latestFileButton = null;
  let listEl = null;
  let searchInput = null;
  let enabled = false;
  let drawerOpen = false;
  let entries = [];
  let page = null;
  let filterText = '';
  let activeIndex = 0;

  function scrollBehavior() {
    return win.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ? 'instant' : 'smooth';
  }

  function jumpToEntry(entry) {
    const currentPage = resolveActivePage(doc);
    if (!entry?.node.isConnected || entry.node.closest(OUTLINE_HIDDEN) ||
        (currentPage && !currentPage.contains(entry.node))) return;
    entry.node.scrollIntoView({ behavior: scrollBehavior(), block: 'center', inline: 'nearest' });
    activeIndex = entry.index;
    paintActive();
  }

  function scrollExtreme(toBottom) {
    const scroller = findScrollContainer(doc, entries[0]?.node || doc.body);
    if (!scroller) return;
    const top = toBottom ? scroller.scrollHeight : 0;
    try {
      scroller.scrollTo({ top, behavior: scrollBehavior() });
    } catch {
      scroller.scrollTop = top;
    }
  }

  function paintActive() {
    for (const panel of [railEl, listEl]) {
      for (const item of panel?.querySelectorAll('[data-idx]') || []) {
        const active = Number(item.dataset.idx) === activeIndex;
        item.dataset.active = active ? '1' : '0';
        if (active) item.setAttribute('aria-current', 'location');
        else item.removeAttribute('aria-current');
      }
    }
  }

  function updateActive() {
    if (!enabled || entries.length === 0) return;
    const midY = (win.innerHeight || 800) * 0.42;
    let best = 0;
    let bestDist = Infinity;
    for (const entry of entries) {
      if (!entry.node.isConnected) continue;
      const rect = entry.node.getBoundingClientRect();
      if (rect.height === 0 && rect.width === 0) continue;
      const dist = Math.abs(rect.top - midY);
      if (dist < bestDist) {
        bestDist = dist;
        best = entry.index;
      }
    }
    if (activeIndex !== best) {
      activeIndex = best;
      paintActive();
    }
  }

  function renderDrawerList() {
    if (!listEl) return;
    dom.clearNode(listEl);
    const q = filterText.trim().toLowerCase();
    const visible = q ? entries.filter(entry => entry.text.toLowerCase().includes(q)) : entries;
    if (visible.length === 0) {
      listEl.appendChild(dom.el('div', { className: 'ccp-label-sub', style: { padding: '10px', textAlign: 'center' } }, '暂无匹配项'));
      return;
    }
    for (const [kind, group] of [['question', '提问'], ['heading', '回复章节'], ['file', '已编辑文件']]) {
      const items = visible.filter(entry => entry.kind === kind);
      if (!items.length) continue;
      const section = dom.el('div', { role: 'group', 'aria-label': group }, [
        dom.el('div', { className: 'ccp-outline-section-label', 'aria-hidden': 'true' }, group),
      ]);
      for (const entry of items) section.appendChild(
        dom.el('button', {
          type: 'button',
          className: 'ccp-outline-item',
          dataset: { idx: entry.index, kind, level: entry.level },
          title: entry.text,
          onClick: () => jumpToEntry(entry),
        }, [
          entry.label ? dom.el('span', { className: 'ccp-outline-num' }, entry.label) : null,
          dom.el('span', { className: 'ccp-outline-text' }, entry.displayText || entry.text),
        ])
      );
      listEl.appendChild(section);
    }
    paintActive();
  }

  function toggleDrawer(force) {
    drawerOpen = typeof force === 'boolean' ? force : !drawerOpen;
    if (drawerEl) drawerEl.hidden = !drawerOpen;
    drawerButton?.setAttribute('aria-expanded', String(drawerOpen));
    if (drawerOpen) {
      renderDrawerList();
      updateActive();
      searchInput?.focus?.();
    }
  }

  function ensureMounted() {
    if (hostEl && hostEl.isConnected) return;

    railEl = dom.el('div', { className: 'ccp-outline-rail' });
    drawerButton = dom.el('button', {
      type: 'button', className: 'ccp-icon-btn', title: '展开对话大纲',
      'aria-label': '对话大纲', 'aria-controls': 'ccp-outline-drawer', 'aria-expanded': 'false',
      onClick: () => toggleDrawer(),
    }, '☰');
    latestFileButton = dom.el('button', {
      type: 'button', className: 'ccp-icon-btn', title: '跳到最新文件改动',
      'aria-label': '跳到最新文件改动', hidden: true,
      onClick: () => jumpToEntry(entries.findLast(entry => entry.kind === 'file')),
    }, '▤');
    const actionsEl = dom.el('div', { className: 'ccp-outline-actions' }, [
      drawerButton,
      latestFileButton,
      dom.el('button', { type: 'button', className: 'ccp-icon-btn', title: '滚动到顶部', onClick: () => scrollExtreme(false) }, '↑'),
      dom.el('button', { type: 'button', className: 'ccp-icon-btn', title: '滚动到底部', onClick: () => scrollExtreme(true) }, '↓'),
    ]);
    hostEl = dom.el('div', { className: 'ccp-outline-host', dataset: { ccpUi: '1' } }, [railEl, actionsEl]);

    searchInput = dom.el('input', {
      type: 'search',
      className: 'ccp-outline-search',
      placeholder: '搜索提问、章节或改动文件',
      'aria-label': '搜索对话大纲',
      onInput: (e) => {
        filterText = e.target.value || '';
        renderDrawerList();
      },
    });
    listEl = dom.el('div', { className: 'ccp-outline-list' });
    drawerEl = dom.el('div', {
      id: 'ccp-outline-drawer', className: 'ccp-outline-drawer', dataset: { ccpUi: '1' },
      'aria-label': '对话大纲', role: 'region', hidden: true,
      onKeydown: e => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        toggleDrawer(false);
        drawerButton?.focus?.();
      },
    }, [
      dom.el('div', { className: 'ccp-row' }, [
        dom.el('span', { className: 'ccp-label-main' }, '对话大纲'),
        dom.el('button', {
          type: 'button', className: 'ccp-btn', onClick: () => {
            toggleDrawer(false);
            drawerButton?.focus?.();
          },
        }, '收起'),
      ]),
      searchInput,
      listEl,
    ]);

    const parent = doc.body || doc.documentElement;
    if (parent) {
      parent.appendChild(hostEl);
      parent.appendChild(drawerEl);
    }
  }

  function refresh() {
    if (!enabled) return;
    const currentPage = resolveActivePage(doc);
    const pageChanged = page !== currentPage;
    if (pageChanged) {
      page = currentPage;
      filterText = '';
      if (searchInput) searchInput.value = '';
    }
    const previous = entries;
    entries = extractOutlineEntries(doc, page || doc);
    if (entries.length === 0) {
      if (hostEl) hostEl.style.display = 'none';
      toggleDrawer(false);
      return;
    }
    const mounted = hostEl?.isConnected;
    ensureMounted();
    hostEl.style.display = 'flex';

    if (!mounted || pageChanged || entries.length !== previous.length ||
        entries.some((entry, i) => entry.node !== previous[i].node || entry.text !== previous[i].text)) {
      dom.clearNode(railEl);
      for (const entry of entries) {
        if (entry.kind === 'heading') continue;
        const label = entry.label ? `${entry.label} ${entry.text}` : entry.text;
        railEl.appendChild(
          dom.el('button', {
            type: 'button',
            className: 'ccp-outline-tick',
            dataset: { idx: entry.index, kind: entry.kind },
            title: label,
            'aria-label': label,
            onClick: () => jumpToEntry(entry),
          })
        );
      }
      railEl.hidden = !railEl.firstChild;
      latestFileButton.hidden = !entries.some(entry => entry.kind === 'file');
      if (drawerOpen) renderDrawerList();
      paintActive();
    }
    updateActive();
  }

  function apply(settings) {
    enabled = Boolean(settings?.enabled && settings?.outlineEnabled);
    if (!enabled) {
      destroy();
      return;
    }
    refresh();
  }

  function destroy() {
    enabled = false;
    entries = [];
    page = null;
    filterText = '';
    activeIndex = 0;
    drawerOpen = false;
    if (hostEl?.parentNode) hostEl.parentNode.removeChild(hostEl);
    if (drawerEl?.parentNode) drawerEl.parentNode.removeChild(drawerEl);
    hostEl = null;
    railEl = null;
    drawerEl = null;
    drawerButton = null;
    latestFileButton = null;
    listEl = null;
    searchInput = null;
  }

  return { apply, refresh, updateActive, destroy, toggleDrawer };
}
