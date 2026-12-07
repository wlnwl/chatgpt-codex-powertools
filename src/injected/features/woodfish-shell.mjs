const WOODFISH_SHELL_STYLE = 'ccp-woodfish-shell';

function woodfishShellCss() {
  const codex = 'html[data-ccp-enabled="1"][data-ccp-surface="codex"]';
  const row = '[data-app-action-sidebar-thread-row]';
  const current = row + ':is([aria-current="page"], [data-app-action-sidebar-thread-active="true"])';
  const working = row + ':is([data-sidebar-indicator="working"], :not([data-sidebar-indicator]):has([data-loading-indicator].motion-safe\\:animate-spin))';
  const ring = codex + '[data-ccp-woodfish-ring] :is(' + current + ', ' + working + ')';
  const ringWorking = codex + '[data-ccp-woodfish-ring] ' + working + ':not(' + current + ')';
  // In the two-layer popover, the outer element is a zero-size positioner.
  const nativeMenu = '[popover][data-native-menu-surface][data-anchor-positioning="native"][data-placement]:popover-open';
  const anchoredCard = '[data-anchor-positioning="native"][data-placement]';
  const popover = '[popover][role="dialog"]:popover-open';
  const nativeFloating = `:is(${nativeMenu}, ${popover} > ${anchoredCard}, ${popover}${anchoredCard}:not(:has(> ${anchoredCard})))`;
  const radixFloating = '[data-radix-popper-content-wrapper] > :is([role="menu"], [role="listbox"], [role="dialog"])[data-state="open"][data-side]';
  const nativeDialog = 'dialog:modal:not([data-ccp-ui])';
  const floating = ':is(' + nativeFloating + ', ' + radixFloating + ', ' + nativeDialog + ')';
  const glass = codex + '[data-ccp-woodfish-glass] ' + floating;
  const rounded = codex + '[data-ccp-woodfish-corners]';
  const rail = codex + ' [data-app-navigation-rail]';
  const railCurrent = rail + ' [data-sidebar-destination]:is([aria-current="page"], [data-selected]:not([data-selected="false"]))';
  const menuFrame = codex + ' [data-app-shell-frame] > :has(> [role="menubar"])';
  const menu = codex + ' [data-app-shell-frame] [role="menubar"] > [role="menuitem"]';
  const tab = codex + ' [data-app-shell-tab-row] [data-app-shell-tab-controller] [role="tab"][aria-selected="true"]';
  const toolbar = codex + ' [data-browser-sidebar-toolbar]';
  const address = toolbar + ' [class~="group/address-bar"]:has([data-browser-sidebar-address-input])';
  const filterPanel = codex + ' .ccp-shell-filter-panel';
  return `
@property --ccp-woodfish-ring-angle {
  syntax: "<angle>";
  inherits: false;
  initial-value: 0deg;
}
@keyframes ccp-woodfish-ring-sweep {
  to { --ccp-woodfish-ring-angle: 360deg; }
}
@keyframes ccp-woodfish-float-in {
  from { opacity: 0; }
}
${codex}[data-ccp-woodfish-ring] {
  --ccp-woodfish-ring-colors: #f0828d, #e4bb72, #68d7aa, #6bcce1, var(--ccp-accent, #85a5fd), #b990ef, #f0828d;
}
${codex}[data-ccp-woodfish-ring][data-ccp-theme="light"] {
  --ccp-woodfish-ring-colors: #b33e64, #98701d, #1e805c, #167993, var(--ccp-accent, #4a62cb), #7a48c6, #b33e64;
}
${ring}::after {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: inherit;
  corner-shape: inherit;
  pointer-events: none;
  box-shadow: inset 0 0 0 1px var(--ccp-accent, Highlight);
  opacity: 0.9;
}
${ringWorking}::after {
  opacity: 0.36;
}
@supports (mask-composite: exclude) {
  ${ring}::after {
    box-sizing: border-box;
    padding: 1.5px;
    background: conic-gradient(from var(--ccp-woodfish-ring-angle), var(--ccp-woodfish-ring-colors));
    mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
    mask-composite: exclude;
    box-shadow: none;
  }
  @media (prefers-reduced-motion: no-preference) and (forced-colors: none) {
    ${ring}::after { animation: ccp-woodfish-ring-sweep 3.2s linear infinite; }
    ${ringWorking}::after { animation-duration: 5.6s; }
    ${codex}[data-ccp-woodfish-ring][data-ccp-woodfish-paused] :is(${current}, ${working})::after {
      animation-play-state: paused;
    }
  }
}
${codex}[data-ccp-woodfish-ring][data-reduced-motion="true"] :is(${current}, ${working})::after {
  animation: none;
}
@media (forced-colors: active) {
  ${ring}::after {
    background: none;
    mask: none;
    box-shadow: none;
    outline: 1px solid Highlight;
    outline-offset: -2px;
    opacity: 1;
  }
  ${ringWorking}::after { outline: 1px dashed GrayText; }
}

@supports (corner-shape: squircle) {
  ${rounded} ${row} {
    border-radius: 14px;
    corner-shape: squircle;
  }
  ${rounded} ${floating} {
    border-radius: 20px;
    corner-shape: squircle;
  }
  ${rounded} [data-ccp-winter-host="1"] {
    border-radius: 24px !important;
    corner-shape: squircle;
  }
  ${rounded} [data-ccp-winter-host="1"]::after { corner-shape: inherit; }
}

${glass} {
  --ccp-woodfish-popup-tint: var(--ccp-bg, #171a24);
  background-color: var(--ccp-woodfish-popup-tint) !important;
  border-color: var(--ccp-border-strong) !important;
  box-shadow: 0 0 0 1px var(--ccp-border), 0 16px 36px -18px rgb(0 0 0 / 56%) !important;
}
${codex}[data-ccp-woodfish-glass] ${nativeDialog}::backdrop {
  overscroll-behavior: contain;
  overflow: hidden;
}
${codex}[data-ccp-woodfish-glass] ${nativeDialog} {
  overscroll-behavior: contain;
}
@supports ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  @media (forced-colors: none) {
    ${glass} {
      background-color: color-mix(in srgb, var(--ccp-woodfish-popup-tint) 84%, transparent) !important;
      -webkit-backdrop-filter: blur(var(--ccp-blur, 16px)) saturate(133%);
      backdrop-filter: blur(var(--ccp-blur, 16px)) saturate(133%);
    }
  }
}
@media (prefers-reduced-transparency: reduce) {
  ${glass} {
    background-color: var(--ccp-woodfish-popup-tint) !important;
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}
@media (prefers-reduced-motion: no-preference) and (forced-colors: none) {
  ${codex}[data-ccp-woodfish-glass]:not([data-reduced-motion="true"]) ${nativeFloating} {
    animation: ccp-woodfish-float-in 180ms cubic-bezier(0.22, 1, 0.36, 1) backwards;
  }
}
@media (forced-colors: active) {
  ${glass} {
    background-color: Canvas !important;
    border-color: CanvasText !important;
    box-shadow: none !important;
  }
}

/* Apply paint to native surfaces without creating positioning or hit-test layers. */
${codex} {
  --ccp-shell-hairline: color-mix(in oklab, var(--ccp-fg, currentColor) 13%, transparent);
  --ccp-shell-accent: var(--ccp-accent, Highlight);
  --ccp-shell-prism: color-mix(in oklab, var(--ccp-shell-accent) 57%, #67dce4);
  --ccp-shell-sheen: linear-gradient(180deg, var(--ccp-shell-hairline), transparent 46%),
    linear-gradient(90deg, color-mix(in oklab, var(--ccp-shell-accent) 9%, transparent), transparent 50%);
}
${rail} {
  background-image: linear-gradient(180deg,
    color-mix(in oklab, var(--ccp-shell-accent) 12%, transparent),
    transparent 73%);
  box-shadow: inset -1px 0 var(--ccp-shell-hairline);
}
${rail}:dir(rtl) { box-shadow: inset 1px 0 var(--ccp-shell-hairline); }
${railCurrent} {
  background-image: linear-gradient(180deg, var(--ccp-shell-prism), var(--ccp-shell-accent)),
    linear-gradient(145deg, color-mix(in oklab, var(--ccp-shell-accent) 22%, transparent),
    color-mix(in oklab, var(--ccp-shell-prism) 12%, transparent));
  background-repeat: no-repeat;
  background-size: 2px 48%, 100% 100%;
  background-position: left 2px center, center;
}
${railCurrent}:dir(rtl) { background-position: right 2px center, center; }
${railCurrent}:not(:focus-visible) { outline: 1px solid var(--ccp-shell-hairline); outline-offset: -1px; }
${codex} [data-app-action-sidebar-scroll] [data-app-action-sidebar-section-heading] {
  background-image: linear-gradient(90deg, transparent, var(--ccp-shell-hairline) 18%,
    var(--ccp-shell-hairline) 82%, transparent);
  background-repeat: no-repeat;
  background-position: center top;
  background-size: calc(100% - 12px) 1px;
}
${codex} [data-app-shell-titlebar], ${menuFrame} {
  background-image: var(--ccp-shell-sheen);
  box-shadow: inset 0 -1px var(--ccp-shell-hairline);
}
${menu}:is(:hover, [data-state="open"], :focus-visible) {
  background-image: linear-gradient(135deg, color-mix(in oklab, var(--ccp-shell-accent) 19%, transparent), transparent);
}
${tab} {
  background-image: linear-gradient(90deg, transparent, var(--ccp-shell-accent) 22%,
    var(--ccp-shell-prism) 73%, transparent);
  background-size: 82% 2px;
  background-position: center bottom;
  background-repeat: no-repeat;
}
${toolbar} {
  background-image: var(--ccp-shell-sheen);
  box-shadow: inset 0 -1px var(--ccp-shell-hairline);
}
${address} {
  background-color: color-mix(in oklab, var(--ccp-card-bg, Canvas) 82%, transparent);
  background-image: linear-gradient(180deg, var(--ccp-shell-hairline), transparent 52%),
    linear-gradient(115deg, color-mix(in oklab, var(--ccp-shell-accent) 15%, transparent), transparent 45%);
  outline: 1px solid var(--ccp-shell-hairline);
  outline-offset: -1px;
}
${address}:focus-within {
  outline-color: color-mix(in oklab, var(--ccp-shell-accent) 64%, var(--ccp-shell-hairline));
}
@media (prefers-reduced-transparency: reduce) {
  ${address} { background-color: var(--ccp-bg, Canvas); }
}
@media (forced-colors: active) {
  ${railCurrent}, ${tab}, ${address} { background-image: none; }
  ${railCurrent}:not(:focus-visible), ${tab}:not(:focus-visible) {
    outline: 1px solid Highlight;
    outline-offset: -2px;
  }
  ${address}:focus-within { outline-color: Highlight; }
}

${rail} .ccp-shell-filter-button {
  position: relative;
  inline-size: 36px;
  block-size: 36px;
  flex: none;
  display: grid;
  place-items: center;
  padding: 0;
  border-radius: 9px;
  color: var(--ccp-fg-secondary, currentColor);
  background: transparent;
  cursor: pointer;
  -webkit-app-region: no-drag;
  anchor-name: --ccp-shell-filter-anchor;
}
${rail} .ccp-shell-filter-button::before {
  content: "";
  box-sizing: border-box;
  inline-size: 12px;
  block-size: 12px;
  border: 1.5px solid currentColor;
  border-radius: 100%;
  transform: translate(-2px, -2px);
}
${rail} .ccp-shell-filter-button::after {
  content: "";
  position: absolute;
  inline-size: 6px;
  block-size: 1.5px;
  border-radius: 2px;
  background: currentColor;
  transform: translate(5px, 5px) rotate(45deg);
}
${rail} .ccp-shell-filter-button:is(:hover, [aria-expanded="true"]) {
  background: var(--ccp-accent-soft, transparent);
  color: var(--ccp-fg, currentColor);
}
${filterPanel} {
  box-sizing: border-box;
  inset: auto;
  margin: 0;
  position: fixed;
  inset-inline-start: 58px;
  inset-block-start: 58px;
  inline-size: min(320px, calc(100vi - 66px));
  max-block-size: min(356px, calc(100dvh - 66px));
  overflow: auto;
  overscroll-behavior: contain;
  padding: 10px;
  border: 1px solid var(--ccp-border-strong, CanvasText);
  border-radius: 15px;
  background: var(--ccp-bg, Canvas);
  color: var(--ccp-fg, CanvasText);
  font-family: var(--font-sans, system-ui, sans-serif);
  box-shadow: var(--ccp-shadow);
  -webkit-app-region: no-drag;
}
@supports (inset-block-start: anchor(top)) {
  ${filterPanel} {
    position-anchor: --ccp-shell-filter-anchor;
    inset-inline-start: calc(anchor(end) + 8px);
    inset-block-start: clamp(8px, anchor(top), max(8px, calc(100dvh - 364px)));
  }
}
${filterPanel} input {
  box-sizing: border-box;
  width: 100%;
  min-height: 32px;
  border: 1px solid var(--ccp-border-strong, CanvasText);
  border-radius: 8px;
  background: var(--ccp-card-bg, Canvas);
  padding: 4px 8px;
  font: inherit;
}
${filterPanel} [role="status"] {
  padding: 6px 2px 2px;
  color: var(--ccp-fg-muted, currentColor);
  font-size: 11px;
}
${filterPanel} [role="status"]:empty { display: none; }
${filterPanel} .ccp-shell-filter-result {
  display: block;
  width: 100%;
  min-height: 30px;
  padding: 3px 6px;
  border-radius: 7px;
  text-align: start;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  background: transparent;
  font: inherit;
  cursor: pointer;
}
${filterPanel} .ccp-shell-filter-result:hover { background: var(--ccp-accent-soft, transparent); }
${filterPanel} :is(button, input):focus-visible, ${rail} .ccp-shell-filter-button:focus-visible {
  outline: 2px solid var(--ccp-shell-accent, Highlight);
  outline-offset: -2px;
}
`;
}

export function createWoodfishShellController({ doc, win, dom }) {
  let listening = false;
  let filterEnabled = false;
  let filterObserver = null;
  let filterButton = null;
  let filterPanel = null;

  function mountFilter() {
    if (!filterEnabled || filterButton?.isConnected) return;
    const rail = doc.querySelector('[data-app-navigation-rail]');
    if (!rail || !doc.body) return;
    filterButton?.remove();
    filterPanel?.remove();
    const panelId = 'ccp-shell-conversation-filter';
    const results = dom.el('div');
    const status = dom.el('div', { role: 'status' });
    const search = dom.el('input', {
      type: 'search',
      placeholder: '按标题筛选',
      'aria-label': '会话标题',
      onInput: renderMatches,
      onKeyDown(event) {
        if (event.isComposing || event.key !== 'ArrowDown' || !results.firstChild) return;
        event.preventDefault();
        results.firstChild.focus();
      },
    });
    const panel = dom.el('section', {
      id: panelId,
      className: 'ccp-shell-filter-panel',
      role: 'search',
      popover: 'auto',
      'aria-label': '筛选会话',
      dataset: { ccpUi: '1' },
      onToggle() {
        const open = panel.matches(':popover-open');
        button.setAttribute('aria-expanded', String(open));
        search.value = '';
        renderMatches();
        if (open) search.focus({ preventScroll: true });
      },
    }, [search, status, results]);
    const button = dom.el('button', {
      type: 'button',
      className: 'ccp-shell-filter-button',
      title: '筛选会话',
      'aria-label': '筛选会话',
      'aria-expanded': 'false',
      'aria-controls': panelId,
      popovertarget: panelId,
      dataset: { ccpUi: '1' },
    });

    function renderMatches() {
      dom.clearNode(results);
      const query = search.value.trim().toLocaleLowerCase();
      if (!query) {
        status.textContent = '输入侧栏中显示的会话标题。';
        return;
      }
      const rows = doc.querySelectorAll(
        '[data-sidebar-navigation-root] [data-app-action-sidebar-thread-row][data-app-action-sidebar-thread-title]'
      );
      let matches = 0;
      const seen = new Set();
      for (const row of rows) {
        const id = row.getAttribute('data-app-action-sidebar-thread-id');
        const title = row.getAttribute('data-app-action-sidebar-thread-title').trim();
        const native = row.querySelector('button[data-interactive-row-button]:not([disabled])');
        if (!native || seen.has(id) || !title.toLocaleLowerCase().includes(query)) continue;
        if (id) seen.add(id);
        results.appendChild(dom.el('button', {
          type: 'button',
          className: 'ccp-shell-filter-result',
          title,
          onClick() {
            if (!native.isConnected || native.disabled) return;
            panel.hidePopover();
            native.click();
          },
        }, title));
        if (++matches >= 20) break;
      }
      status.textContent = matches === 0
        ? (rows.length ? '没有匹配的会话。' : '展开侧栏后可筛选会话。')
        : (matches === 20 ? '显示前 20 项，可继续缩小范围。' : '');
    }

    filterButton = button;
    filterPanel = panel;
    doc.body.appendChild(panel);
    (rail.querySelector(':scope > [data-appearance]') || rail).appendChild(button);
  }

  function setFilterEnabled(enabled) {
    if (filterEnabled === enabled) return;
    filterEnabled = enabled;
    if (enabled) {
      mountFilter();
      if (typeof win.MutationObserver === 'function' && doc.body) {
        filterObserver = new win.MutationObserver(mountFilter);
        filterObserver.observe(doc.body, { childList: true, subtree: true });
      }
    } else {
      filterObserver?.disconnect();
      filterObserver = null;
      filterPanel?.remove();
      filterButton?.remove();
      filterPanel = filterButton = null;
    }
  }

  function syncMotionState() {
    setShellFlag('paused', listening && (doc.hidden || doc.hasFocus?.() === false));
  }

  function setShellFlag(flag, value) {
    const root = doc.documentElement;
    if (!root) return;
    const name = 'data-ccp-woodfish-' + flag;
    if (value) {
      if (!root.hasAttribute(name)) root.setAttribute(name, '');
    } else if (root.hasAttribute(name)) {
      root.removeAttribute(name);
    }
  }

  function listenForWindowState(active) {
    if (listening === active) return;
    listening = active;
    const method = active ? 'addEventListener' : 'removeEventListener';
    doc[method]?.('visibilitychange', syncMotionState);
    win[method]?.('focus', syncMotionState);
    win[method]?.('blur', syncMotionState);
    syncMotionState();
  }

  function apply(settings, surface) {
    const enabled = Boolean(settings?.enabled && surface === 'codex');
    const options = (enabled && settings.woodfish) || {};
    setShellFlag('ring', options.threadRing);
    setShellFlag('glass', options.glass);
    setShellFlag('corners', options.smoothCorners);
    listenForWindowState(Boolean(options.threadRing));
    setFilterEnabled(enabled && settings.sidebarFilterEnabled === true);
    if (enabled) {
      dom.applyStyleSheet(WOODFISH_SHELL_STYLE, woodfishShellCss());
    } else {
      doc.getElementById(WOODFISH_SHELL_STYLE)?.remove();
    }
  }

  function destroy() {
    apply(null, null);
  }

  return { apply, destroy };
}
