export function insertTextIntoComposer(doc, text, root = resolveActiveComposer(doc)) {
  const editor = resolveComposerEditor(root);

  if (!editor) return false;
  editor.focus?.();

  if (editor.tagName === 'TEXTAREA' || editor.tagName === 'INPUT') {
    const start = editor.selectionStart ?? editor.value.length;
    const end = editor.selectionEnd ?? editor.value.length;
    const nextVal = editor.value.slice(0, start) + text + editor.value.slice(end);
    const proto = editor.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (setter) setter.call(editor, nextVal);
    else editor.value = nextVal;
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  }

  // ContentEditable / ProseMirror
  let inserted = false;
  try {
    inserted = Boolean(doc.execCommand && doc.execCommand('insertText', false, text));
  } catch {}
  if (!inserted) {
    const p = editor.querySelector('p');
    if (p) {
      p.textContent = (p.textContent ? `${p.textContent}\n` : '') + text;
    } else {
      editor.textContent = (editor.textContent ? `${editor.textContent}\n` : '') + text;
    }
    editor.dispatchEvent(new Event('input', { bubbles: true }));
  }
  return true;
}

const QUICK_PROMPT_STYLE_ID = 'ccp-quick-prompt-palette-css';
const QUICK_PROMPT_PALETTE_CSS = `
.ccp-quick-prompt-palette {
  position: fixed;
  inset: auto;
  margin: 0;
  box-sizing: border-box;
  width: min(320px, calc(100vw - 16px));
  overflow: auto;
  overscroll-behavior: contain;
  z-index: 1000;
  padding: 5px;
  border: 1px solid var(--ccp-border-strong, rgba(128,128,128,.45));
  border-radius: 12px;
  color: var(--ccp-fg, CanvasText);
  background: var(--ccp-popover-bg, Canvas);
  box-shadow: 0 10px 32px rgba(0,0,0,.24);
  font: 500 13px/1.4 var(--ccp-sans, system-ui);
  -webkit-app-region: no-drag;
}
.ccp-quick-prompt-palette[hidden] { display: none; }
.ccp-quick-prompt-palette button {
  display: block;
  width: 100%;
  min-height: 32px;
  border: 0;
  padding: 6px 9px;
  border-radius: 7px;
  color: inherit;
  background: transparent;
  text-align: start;
  overflow-wrap: anywhere;
}
.ccp-quick-prompt-palette button:is(:hover, [data-selected="1"]) {
  background: color-mix(in srgb, var(--ccp-accent, Highlight) 18%, transparent);
}
.ccp-quick-prompt-palette button:focus-visible {
  outline: 2px solid var(--ccp-accent, Highlight);
  outline-offset: -2px;
}
.ccp-quick-prompt-empty { padding: 6px 9px; color: var(--ccp-fg-secondary, CanvasText); }
.ccp-quick-prompt-announcement {
  position: absolute;
  width: 1px;
  height: 1px;
  clip-path: inset(50%);
  overflow: hidden;
  white-space: nowrap;
}
`;

export function createSidebarComposerController({ doc, win, dom, onOpenSettings }) {
  let settings = {};
  let keyHookAttached = false;
  let lastPromptsSig = '';
  let promptBar = null;
  let promptEditor = null;
  let promptPalette = null;
  let promptAnnouncement = null;
  let promptButtons = [];
  let promptOptions = [];
  let promptIndex = 0;
  let promptQuery = null;
  let promptComposing = false;
  let winterComposer = null;
  let winterHost = null;
  let winterScene = null;
  const snowDepthLimits = [0, ...Array.from({ length: 39 }, (_, i) =>
    12 + 1.5 * (1 + Math.sin((i + 1) * 0.4)) + ((i * 7) % 11) * 0.1), 0];
  const bareSnow = snowDepthLimits.map(() => 0);
  const snowEdgeSubdivisions = 4;
  const snowEdgePoints = (snowDepthLimits.length - 1) * snowEdgeSubdivisions + 1;
  const maxSnowDepth = Math.max(...snowDepthLimits);
  const snowGrowthDuration = 60 * 60 * 1000;
  const snowImpactWeights = [0.04, 0.16, 0.60, 0.16, 0.04];
  const maxSnowImpact = 1.4;
  const snowLandingCount = snowDepthLimits.length - 2;
  const snowNow = () => win.performance?.now() ?? Date.now();
  const snowClocks = new Map();
  let snowChat = null;
  let snowGrowthTimer = null;
  let snowMeltTimer = null;
  let snowSurface = bareSnow;
  let snowFrame = null;
  let winterResize = null;
  let setWinterSceneEnabled = null;
  let resetWinterCatLayout = null;
  let disposeWinterCats = null;
  let prismButton = null;
  let destroyed = false;

  const catPositions = { orange: 0.76, lilac: 0.87, prism: 0.98 };
  const hasCustomPosition = { orange: false, lilac: false, prism: false };
  const catStorageKey = (cat) => 'ccp_winter_cat_position_v1_' + cat;
  const frontCatStorageKey = 'ccp_winter_cat_front_v1';
  let frontCat = 'prism';
  try {
    const savedFront = win.localStorage?.getItem(frontCatStorageKey);
    if (Object.hasOwn(catPositions, savedFront)) frontCat = savedFront;
  } catch {}

  for (const cat of Object.keys(catPositions)) {
    try {
      const saved = win.localStorage?.getItem(catStorageKey(cat));
      if (saved != null && saved.trim() !== '' && Number.isFinite(Number(saved))) {
        catPositions[cat] = Math.max(0, Math.min(1, Number(saved)));
        hasCustomPosition[cat] = true;
      }
    } catch {}
  }

  const SIDEBAR_ITEM_SEL = 'a[href*="/c/"], a[href*="/g/"], [data-testid*="thread"], [data-sidebar-cycle-item], [role="listitem"]';

  function filterSidebarItems(container, query) {
    const q = String(query || '').trim().toLowerCase();
    const links = container.querySelectorAll(SIDEBAR_ITEM_SEL);
    for (let i = 0; i < links.length; i++) {
      const item = links[i];
      if (item.closest?.('[data-ccp-ui="1"]')) continue;
      if (!q) {
        item.style.display = '';
        continue;
      }
      const txt = String(item.textContent || '').trim().toLowerCase();
      item.style.display = txt.includes(q) ? '' : 'none';
    }
  }

  function resolveSidebarContainer() {
    const nav = doc.querySelector('nav[aria-label], aside[aria-label], aside');
    if (nav && !nav.closest?.('[data-ccp-ui="1"]')) {
      const links = nav.querySelectorAll(SIDEBAR_ITEM_SEL);
      if (links.length > 0) return { container: nav, links };
    }
    const cycleItems = doc.querySelectorAll('[data-sidebar-cycle-item]');
    if (cycleItems.length > 0) {
      const container = cycleItems[0].closest?.('[class*="overflow-y-auto"], aside, nav') || cycleItems[0].parentElement;
      if (container && !container.closest?.('[data-ccp-ui="1"]')) {
        return { container, links: cycleItems };
      }
    }
    return null;
  }

  function removeSidebarFilters() {
    for (const wrapper of doc.querySelectorAll('.ccp-sidebar-filter-wrap')) {
      const input = wrapper.querySelector('.ccp-sidebar-filter');
      if (input?.value && wrapper.parentElement) filterSidebarItems(wrapper.parentElement, '');
      wrapper.remove();
    }
  }

  function ensureSidebarFilter() {
    if (!settings.enabled || !settings.sidebarCompactEnabled || dom.detectSurface(win) === 'codex') {
      removeSidebarFilters();
      return;
    }

    const found = resolveSidebarContainer();
    if (!found) return;
    const { container, links } = found;

    if (!container.querySelector(':scope > .ccp-sidebar-filter-wrap')) {
      const input = dom.el('input', {
        type: 'search',
        className: 'ccp-sidebar-filter',
        placeholder: '筛选历史会话...',
        onInput: (e) => filterSidebarItems(container, e.target.value),
      });
      const wrap = dom.el('div', { className: 'ccp-sidebar-filter-wrap', dataset: { ccpUi: '1' } }, [input]);
      const firstList = links[0].parentElement;
      if (firstList && firstList.parentElement === container) {
        container.insertBefore(wrap, firstList);
      } else {
        container.insertBefore(wrap, container.firstChild);
      }
    }
  }

  function ensureQuickPrompts() {
    const hasPrompts = settings.enabled && settings.quickPrompts?.length > 0;
    const codex = dom.detectSurface(win) === 'codex';
    const editor = codex && hasPrompts && settings.quickPromptPaletteEnabled !== false
      ? resolveComposerEditor(resolveActiveComposer(doc)) : null;
    if (editor !== promptEditor) {
      closePromptPalette();
      promptEditor = editor;
      promptComposing = false;
    }
    if (!editor) doc.getElementById(QUICK_PROMPT_STYLE_ID)?.remove();
    if (promptPalette) {
      const current = readPromptQuery();
      if (current === null) closePromptPalette();
      else if (current !== promptQuery || lastPromptsSig !== JSON.stringify(settings.quickPrompts)) showPromptPalette(current);
      else positionPromptPalette();
    }

    const show = !codex && hasPrompts && settings.quickPromptsEnabled;
    const composer = show ? resolveActiveComposer(doc) : null;
    const parent = composer?.parentElement;
    if (!parent) {
      promptBar?.remove();
      return;
    }

    if (!promptBar) {
      promptBar = dom.el('div', { className: 'ccp-prompts-bar', dataset: { ccpUi: '1' } });
    }
    if (promptBar.parentElement !== parent || promptBar.nextSibling !== composer) {
      parent.insertBefore(promptBar, composer);
    }

    const sig = JSON.stringify(settings.quickPrompts);
    if (sig === lastPromptsSig) return;
    lastPromptsSig = sig;
    dom.clearNode(promptBar);

    for (let i = 0; i < settings.quickPrompts.length; i++) {
      const item = settings.quickPrompts[i];
      promptBar.appendChild(
        dom.el('button', {
          type: 'button',
          className: 'ccp-prompt-pill',
          title: item.text,
          onClick: (e) => {
            e.preventDefault();
            insertTextIntoComposer(doc, item.text);
          },
        }, item.label)
      );
    }
  }

  function readPromptQuery() {
    if (!promptEditor || promptComposing || doc.querySelector('.ccp-modal[open]')) return null;
    const focused = doc.activeElement;
    if (!promptEditor.contains(focused) && !promptPalette?.contains(focused)) return null;
    // Native menus keep ownership of the editor while an item is selected.
    const nativeOption = doc.getElementById(promptEditor.getAttribute('aria-activedescendant') || '');
    if (nativeOption && (typeof nativeOption.checkVisibility !== 'function' || nativeOption.checkVisibility())) return null;
    const isTextArea = typeof promptEditor.value === 'string';
    const value = isTextArea ? promptEditor.value : promptEditor.innerText;
    const command = /^\/prism(?:[ \t]+([^\r\n]{0,64}))?$/i.exec(value);
    if (!command) return null;
    if (isTextArea) {
      if (promptEditor.selectionStart !== value.length || promptEditor.selectionEnd !== value.length) return null;
    } else {
      const selection = doc.getSelection();
      if (!selection?.isCollapsed || !promptEditor.contains(selection.anchorNode)) return null;
      const tail = doc.createRange();
      tail.setStart(selection.anchorNode, selection.anchorOffset);
      tail.setEnd(promptEditor, promptEditor.childNodes.length);
      if (tail.toString()) return null;
    }
    return (command[1] || '').trim().toLocaleLowerCase();
  }

  function closePromptPalette() {
    promptPalette?.remove();
    promptPalette = promptAnnouncement = null;
    promptOptions = [];
    promptButtons = [];
    promptQuery = null;
  }

  function positionPromptPalette() {
    if (!promptPalette || !promptEditor) return;
    const rect = promptEditor.getBoundingClientRect();
    const above = rect.top - 8;
    const below = win.innerHeight - rect.bottom - 8;
    const placeAbove = above >= 160 || above >= below;
    promptPalette.style.maxHeight = Math.max(0, Math.min(280, (placeAbove ? above : below) - 8)) + 'px';
    promptPalette.style.left = Math.max(8, Math.min(rect.left, win.innerWidth - promptPalette.offsetWidth - 8)) + 'px';
    promptPalette.style.top = placeAbove ? 'auto' : rect.bottom + 8 + 'px';
    promptPalette.style.bottom = placeAbove ? win.innerHeight - rect.top + 8 + 'px' : 'auto';
  }

  function selectPrompt(index, scroll = false) {
    if (!promptButtons.length) return;
    promptIndex = (index + promptButtons.length) % promptButtons.length;
    for (let i = 0; i < promptButtons.length; i++) {
      promptButtons[i].dataset.selected = i === promptIndex ? '1' : '0';
      promptButtons[i].tabIndex = i === promptIndex ? 0 : -1;
    }
    promptAnnouncement.textContent = promptOptions[promptIndex].label;
    if (scroll) promptButtons[promptIndex].scrollIntoView({ block: 'nearest' });
  }

  function usePrompt(index) {
    const item = promptOptions[index];
    const editor = promptEditor;
    const root = resolveActiveComposer(doc);
    if (!item || editor !== resolveComposerEditor(root)) return closePromptPalette();
    if (readPromptQuery() !== promptQuery) return closePromptPalette();
    closePromptPalette();
    editor.focus();
    if (typeof editor.value === 'string') {
      editor.select();
      if (insertTextIntoComposer(doc, item.text, root)) editor.setSelectionRange(editor.value.length, editor.value.length);
      return;
    }
    const range = doc.createRange();
    range.selectNodeContents(editor);
    const selection = doc.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    // Preserve the editor's native undo / ProseMirror transaction.
    if (!doc.execCommand('insertText', false, item.text)) selection.collapseToEnd();
  }

  function showPromptPalette(query) {
    const prompts = settings.quickPrompts.filter((item) =>
      item.label.toLocaleLowerCase().includes(query) || item.text.toLocaleLowerCase().includes(query));
    promptQuery = query;
    lastPromptsSig = JSON.stringify(settings.quickPrompts);
    promptOptions = prompts;
    if (!promptPalette) {
      dom.applyStyleSheet(QUICK_PROMPT_STYLE_ID, QUICK_PROMPT_PALETTE_CSS);
      promptPalette = dom.el('div', {
        className: 'ccp-quick-prompt-palette',
        dataset: { ccpUi: '1' },
        role: 'group',
        'aria-label': 'Prism 提示词',
      });
      if (typeof promptPalette.showPopover === 'function') promptPalette.setAttribute('popover', 'manual');
      promptEditor.parentElement.appendChild(promptPalette);
      if (typeof promptPalette.showPopover === 'function') promptPalette.showPopover();
    }
    promptAnnouncement = dom.el('div', { className: 'ccp-quick-prompt-announcement', role: 'status' });
    promptButtons = prompts.map((item, index) => dom.el('button', {
      type: 'button',
      title: item.text,
      onPointerDown: (event) => event.preventDefault(),
      onClick: () => usePrompt(index),
    }, item.label));
    promptPalette.replaceChildren(promptAnnouncement, ...promptButtons);
    if (!prompts.length) promptPalette.appendChild(dom.el('div', { className: 'ccp-quick-prompt-empty', role: 'status' }, '没有匹配的提示词'));
    selectPrompt(0);
    positionPromptPalette();
  }

  function onPromptInput(event) {
    const editor = promptEditor;
    if (!editor?.contains(event.target) || event.isComposing) return;
    // Give Codex and ProseMirror the input before checking the editor and its native menu.
    queueMicrotask(() => {
      if (editor !== promptEditor) return;
      const query = readPromptQuery();
      if (query === null) closePromptPalette();
      else if (query !== promptQuery) showPromptPalette(query);
    });
  }

  function onComposerInput(event) {
    if (winterScene?.hasAttribute('data-winter-enabled') && event.inputType?.startsWith('insert') &&
        resolveComposerEditor(winterComposer)?.contains(event.target) && elapsedSnowfall() > 0) {
      const scene = winterScene;
      scene.setAttribute('data-ccp-snow-melting', '1');
      resetSnowGrowth();
      if (snowMeltTimer !== null) win.clearTimeout?.(snowMeltTimer);
      snowMeltTimer = win.setTimeout?.(() => {
        snowMeltTimer = null;
        scene.removeAttribute('data-ccp-snow-melting');
      }, 550) ?? null;
    }
    onPromptInput(event);
  }

  function onPromptComposition(event) {
    if (!promptEditor?.contains(event.target)) return;
    promptComposing = event.type === 'compositionstart';
    if (promptComposing) closePromptPalette();
    else onPromptInput(event);
  }

  function onPromptOutside(event) {
    if (promptPalette && !promptPalette.contains(event.target) && !promptEditor.contains(event.target)) closePromptPalette();
  }

  function createWinterCat(scene, cat, updateStack, onActivate) {
    const button = dom.el('button', {
      type: 'button', className: 'ccp-winter-cat',
      'aria-haspopup': onActivate ? 'dialog' : undefined,
      'aria-keyshortcuts': 'Enter Space ArrowLeft ArrowRight', dataset: { cat },
    }, dom.el('span', { className: 'ccp-pet-reaction', 'aria-hidden': 'true' }));
    let pointer = null;
    let pointerStart = null;
    let moved = false;
    let held = false;
    let suppressClick = false;
    let grabOffset = 0;
    let dragStart = 0;
    let grabY = 0;
    let lift = 0;
    let fallAnimation = null;
    let throwFrame = null;
    let wallImpact = null;
    let lastMove = null;
    let velocityX = 0;
    let velocityY = 0;
    let holdTimer = null;
    let faceTimer = null;
    let blinkTimer = null;

    function setAppearance(pet) {
      if (button.dataset.pet === pet) return;
      const name = PET_OPTIONS[pet];
      button.dataset.pet = pet;
      button.setAttribute('aria-label', onActivate ? '打开 Prism 设置' : name + '，点击互动');
      button.title = name + (onActivate ? '，点击打开 Prism 设置' : '，点击互动') + '，长按出现爱心，可拖动或叠放';
      const expression = button.getAttribute('data-expression');
      if (throwFrame !== null && (expression === 'flight' || expression === 'startled')) {
        setExpression(flightExpression());
      }
    }

    function flightExpression() {
      const pet = button.dataset.pet;
      return pet === 'powertools-cat' || pet === 'powertools-clawd' ? 'flight' : 'startled';
    }

    function clearHoldTimer() {
      if (holdTimer !== null) win.clearTimeout?.(holdTimer);
      holdTimer = null;
    }
    function setExpression(expression, duration) {
      if (faceTimer !== null) win.clearTimeout?.(faceTimer);
      faceTimer = null;
      if (!expression) {
        button.removeAttribute('data-expression');
        return;
      }
      button.dataset.expression = expression;
      if (duration) faceTimer = win.setTimeout?.(() => setExpression(null), duration) ?? null;
    }
    function syncExpressions() {
      if (!scene.isConnected || button.hidden) {
        clearHoldTimer();
        setExpression(null);
        if (blinkTimer !== null) win.clearTimeout?.(blinkTimer);
        blinkTimer = null;
        return;
      }
      if (blinkTimer !== null || !win.setTimeout) return;
      blinkTimer = win.setTimeout(() => {
        blinkTimer = null;
        if (!doc.hidden && scene.isConnected && !button.hidden && pointer === null && throwFrame === null &&
            !button.hasAttribute('data-expression') && !win.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) {
          setExpression('blink', 120);
        }
        syncExpressions();
      }, 4200 + Math.random() * 3800);
    }
    function activate() {
      setExpression('happy', 760);
      onActivate?.(button);
    }

    function place(value) {
      catPositions[cat] = Math.min(1, Math.max(0, value));
      const percent = catPositions[cat] * 100;
      // Subtract the same fraction of the cat's width to keep both edges on the ledge.
      button.style.left = percent + '%';
      button.style.translate = -percent + '% ' + lift + 'px';
      scheduleSnowbank();
    }
    function save() {
      hasCustomPosition[cat] = true;
      frontCat = cat;
      try {
        win.localStorage?.setItem(catStorageKey(cat), String(catPositions[cat]));
        win.localStorage?.setItem(frontCatStorageKey, cat);
      } catch {}
      updateStack();
    }
    function trackVelocity(event) {
      const x = event.clientX - lastMove.x;
      const y = event.clientY - lastMove.y;
      if (x === 0 && y === 0) return;
      const elapsed = Math.max(8, event.timeStamp - lastMove.at);
      const memory = elapsed <= 65 ? 0.35 : 0;
      velocityX = velocityX * memory + Math.max(-1, Math.min(1, x / elapsed)) * (1 - memory);
      velocityY = velocityY * memory + Math.max(-1, Math.min(1, y / elapsed)) * (1 - memory);
      lastMove = { x: event.clientX, y: event.clientY, at: event.timeStamp };
    }
    function clearWallImpact() {
      if (!wallImpact) return;
      wallImpact = null;
      button.style.removeProperty('--ccp-wall-scale-x');
      button.style.removeProperty('--ccp-wall-scale-y');
      button.style.removeProperty('--ccp-wall-origin');
    }
    function drawWallImpact(now) {
      if (!wallImpact) return;
      const remaining = 1 - (now - wallImpact.at) / 160;
      if (remaining <= 0) {
        clearWallImpact();
        return;
      }
      // Only the sprite squashes. The button keeps its normal collision bounds.
      const squish = wallImpact.strength * remaining * remaining;
      button.style.setProperty('--ccp-wall-scale-x', (1 - squish).toFixed(3));
      button.style.setProperty('--ccp-wall-scale-y', (1 + squish * 0.3).toFixed(3));
    }
    function stopThrow() {
      if (throwFrame === null) return false;
      win.cancelAnimationFrame?.(throwFrame);
      throwFrame = null;
      button.removeAttribute('data-throwing');
      clearWallImpact();
      const expression = button.getAttribute('data-expression');
      if (expression === 'flight' || expression === 'startled') setExpression(null);
      return true;
    }
    function startThrow(event) {
      if (!moved || event.timeStamp - lastMove.at > 65 || !win.requestAnimationFrame ||
          win.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return false;
      let vx = Math.max(-0.75, Math.min(0.75, velocityX));
      let vy = Math.max(-0.6, Math.min(0.6, velocityY));
      if (Math.hypot(vx, vy) < 0.19) return false;
      if (lift === 0) vy = Math.min(vy, -0.2);
      let previous;
      let started;
      let bounced = false;
      button.dataset.throwing = '1';
      setExpression(flightExpression());
      function tick(now) {
        if (!scene.isConnected || button.hidden) {
          stopThrow();
          lift = 0;
          place(catPositions[cat]);
          updateStack();
          return;
        }
        started ??= now;
        const dt = Math.min(28, now - (previous ?? now - 16));
        previous = now;
        const travel = Math.max(0, scene.getBoundingClientRect().width - button.getBoundingClientRect().width);
        let position = catPositions[cat] * travel + vx * dt;
        if (position < 0 || position > travel) {
          const speed = Math.abs(vx);
          if (travel > 0 && speed >= 0.08) {
            const wallSide = position < 0 ? 'left' : 'right';
            wallImpact = { at: now, strength: Math.min(0.45, 0.15 + speed * 0.4) };
            button.style.setProperty('--ccp-wall-origin', wallSide + ' bottom');
            setExpression('dizzy', 700);
          }
          position = Math.max(0, Math.min(travel, position));
          vx *= -0.45;
        }
        drawWallImpact(now);
        vy += 0.0048 * dt;
        lift += vy * dt;
        if (lift < -180) {
          lift = -180;
          vy = Math.abs(vy) * 0.45;
        } else if (lift >= 0) {
          lift = 0;
          vy = !bounced && vy > 0.32 ? -vy * 0.3 : 0;
          bounced = true;
        }
        vx *= Math.exp(-dt / (lift < 0 ? 180 : 80));
        place(travel > 0 ? position / travel : 0);
        if (now - started < 750 && (wallImpact || lift < 0 || vy < 0 || Math.abs(vx) > 0.025)) {
          throwFrame = win.requestAnimationFrame(tick);
          return;
        }
        stopThrow();
        lift = 0;
        place(catPositions[cat]);
        save();
        if (!button.hasAttribute('data-expression')) {
          if (button.hasAttribute('data-stack-top')) setExpression('happy', 580);
          else setExpression('landing', 250);
        }
      }
      throwFrame = win.requestAnimationFrame(tick);
      save();
      return true;
    }
    function moveToPointer(event) {
      trackVelocity(event);
      if (!moved) {
        moved = Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) > 4;
        if (!moved) return;
        clearHoldTimer();
        setExpression('startled');
      }
      const bounds = scene.getBoundingClientRect();
      const travel = bounds.width - button.getBoundingClientRect().width;
      lift = Math.min(0, Math.max(-180, (event.clientY ?? grabY) - grabY));
      place(travel > 0 ? (event.clientX - bounds.left - grabOffset) / travel : catPositions[cat]);
    }
    button.addEventListener('pointerdown', (event) => {
      if (pointer !== null || event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      button.setPointerCapture(event.pointerId);
      pointer = event.pointerId;
      pointerStart = { x: event.clientX, y: event.clientY };
      lastMove = { ...pointerStart, at: event.timeStamp };
      velocityX = velocityY = 0;
      moved = false;
      held = false;
      suppressClick = false;
      grabOffset = event.clientX - button.getBoundingClientRect().left;
      const caught = stopThrow();
      setExpression(null);
      button.removeAttribute('data-pet-look');
      clearHoldTimer();
      holdTimer = win.setTimeout?.(() => {
        holdTimer = null;
        if (pointer === null || moved || !scene.isConnected || button.hidden) return;
        held = true;
        setExpression('love', 1100);
      }, 360) ?? null;
      if (fallAnimation?.playState === 'running') {
        const restingBottom = button.offsetTop + button.offsetHeight + scene.getBoundingClientRect().top;
        lift = Math.min(0, button.getBoundingClientRect().bottom - restingBottom);
      }
      fallAnimation?.cancel();
      fallAnimation = null;
      grabY = (event.clientY ?? 0) - lift;
      place(catPositions[cat]);
      dragStart = catPositions[cat];
      button.dataset.dragging = '1';
      if (caught) save();
    });
    button.addEventListener('pointermove', (event) => {
      if (event.pointerId !== pointer) return;
      event.stopPropagation();
      moveToPointer(event);
    });
    function endDrag(event) {
      if (event.pointerId !== pointer) return;
      event.stopPropagation();
      clearHoldTimer();
      pointer = null;
      button.removeAttribute('data-dragging');
      const released = event.type === 'pointerup';
      if (released) moveToPointer(event);
      suppressClick = moved || held || !released;
      if (released && (!onActivate || moved)) {
        if (!startThrow(event)) {
          const releasedBottom = button.getBoundingClientRect().bottom;
          lift = 0;
          place(catPositions[cat]);
          save();
          if (moved) {
            if (button.hasAttribute('data-stack-top')) setExpression('happy', 580);
            else setExpression(null);
          }
          // A newly stacked cat lands on a higher perch.
          const drop = button.getBoundingClientRect().bottom - releasedBottom;
          if (drop > 1 && button.animate && !win.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) {
            fallAnimation = button.animate(
              [{ translate: -catPositions[cat] * 100 + '% ' + -drop + 'px' },
               { translate: button.style.translate }],
              { duration: Math.min(360, 100 + drop * 1.4), easing: 'cubic-bezier(.4,0,1,1)' }
            );
          }
        }
      } else {
        lift = 0;
        place(dragStart);
        updateStack();
        if (!released) setExpression(null);
      }
      if (button.hasPointerCapture(event.pointerId)) button.releasePointerCapture(event.pointerId);
    }
    button.addEventListener('pointerup', endDrag);
    button.addEventListener('pointercancel', endDrag);
    button.addEventListener('lostpointercapture', endDrag);
    button.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat && pointer === null) activate();
        return;
      }
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      event.stopPropagation();
      const travel = scene.getBoundingClientRect().width - button.getBoundingClientRect().width;
      if (travel <= 0 || pointer !== null) return;
      stopThrow();
      fallAnimation?.cancel();
      lift = 0;
      place(catPositions[cat] + (event.key === 'ArrowLeft' ? -8 : 8) / travel);
      save();
    });
    button.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const keyboardClick = !event.pointerType && event.detail === 0;
      if (keyboardClick || !suppressClick) activate();
      suppressClick = false;
    });
    place(catPositions[cat]);
    function reset() {
      const oldPointer = pointer;
      pointer = null;
      if (oldPointer !== null && button.hasPointerCapture(oldPointer)) button.releasePointerCapture(oldPointer);
      button.removeAttribute('data-dragging');
      button.removeAttribute('data-pet-look');
      stopThrow();
      fallAnimation?.cancel();
      clearHoldTimer();
      setExpression(null);
      if (blinkTimer !== null) win.clearTimeout?.(blinkTimer);
      blinkTimer = null;
      lift = 0;
    }
    return { button, place, reset, syncExpressions, setAppearance, isMoving: () => pointer !== null || throwFrame !== null };
  }

  function updateWinterActivity() {
    const row = '[data-app-action-sidebar-thread-id]';
    const threadKey = (id) => id?.replace(/^local:/, '');
    const workingRows = doc.querySelectorAll(row +
      ':is([data-sidebar-indicator="working"], :not([data-sidebar-indicator]):has([data-loading-indicator].motion-safe\\:animate-spin))');
    const workingChats = new Set([...workingRows].map(node => threadKey(node.getAttribute('data-app-action-sidebar-thread-id'))).filter(Boolean));
    const composer = winterComposer?.isConnected &&
      !winterComposer.closest('[data-app-shell-active-page="false"], [hidden], [inert], [aria-hidden="true"]') ? winterComposer : null;
    const inConversation = composer?.closest('[data-thread-find-composer]') &&
      !composer.closest('[data-rail-home-surface="home"]') && composer.getAttribute('data-composer-placement') !== 'home';
    const selectedRow = inConversation && (doc.querySelector(row + '[aria-current="page"]') ||
      doc.querySelector(row + '[data-app-action-sidebar-thread-active="true"]'));
    const scope = composer?.closest('[data-thread-id], [data-conversation-id]');
    const chat = composer ? threadKey(scope?.getAttribute('data-thread-id') || scope?.getAttribute('data-conversation-id') ||
      (selectedRow ? selectedRow.getAttribute('data-app-action-sidebar-thread-id') : null)) || win.location.pathname || 'composer' : null;
    const stopButton = composer?.querySelector(
      'button[data-testid="stop-button"], button[aria-label="Stop" i], ' +
      'button[aria-label="Stop generating" i], button[aria-label="停止"], button[aria-label="停止生成"]'
    );
    const working = Boolean(chat && (stopButton || workingChats.has(chat)));
    const glowing = Boolean(working && winterHost?.hasAttribute('data-ccp-winter-host'));
    if (winterHost && glowing !== winterHost.hasAttribute('data-ccp-working')) {
      if (glowing) winterHost.setAttribute('data-ccp-working', '1');
      else winterHost.removeAttribute('data-ccp-working');
    }

    if (working) workingChats.add(chat);
    if (!settings.enabled || !settings.composerGlow || snowDensity() === 0) workingChats.clear();
    const now = snowNow();
    const previousChat = snowChat;
    const previousStart = snowClocks.get(previousChat)?.startedAt;
    for (const [key, clock] of snowClocks) {
      if (clock.startedAt !== null && !workingChats.has(key)) {
        clock.elapsed = elapsedSnowfall(clock, now);
        clock.startedAt = null;
      }
    }
    for (const key of workingChats) {
      const clock = snowClocks.get(key);
      if (clock) clock.startedAt ??= now;
      else snowClocks.set(key, { elapsed: 0, startedAt: now });
    }
    snowChat = chat;
    if (chat !== null && !snowClocks.has(chat)) snowClocks.set(chat, { elapsed: 0, startedAt: null });
    if (chat !== previousChat || previousStart !== snowClocks.get(chat)?.startedAt) {
      stopSnowGrowth();
      const clock = snowClocks.get(chat);
      const elapsed = elapsedSnowfall(clock);
      if (clock && (chat !== previousChat || elapsed === snowGrowthDuration)) replaySnowLandings(clock, elapsed);
      if (winterScene) renderSnowbank(winterScene);
    }
    scheduleSnowGrowth();
  }

  function clearWinterScene() {
    if (snowFrame !== null) win.cancelAnimationFrame?.(snowFrame);
    snowFrame = null;
    if (snowMeltTimer !== null) win.clearTimeout?.(snowMeltTimer);
    snowMeltTimer = null;
    winterResize?.disconnect();
    winterResize = null;
    disposeWinterCats?.();
    disposeWinterCats = null;
    winterScene?.remove();
    winterHost?.removeAttribute('data-ccp-cat-anchor');
    winterHost?.removeAttribute('data-ccp-winter-host');
    winterHost?.removeAttribute('data-ccp-working');
    winterScene = null;
    winterHost = null;
    winterComposer = null;
    setWinterSceneEnabled = null;
    resetWinterCatLayout = null;
    prismButton = null;
  }

  function resetCatPositions() {
    frontCat = 'prism';
    for (const name of Object.keys(catPositions)) {
      hasCustomPosition[name] = false;
      try { win.localStorage?.removeItem(catStorageKey(name)); } catch {}
    }
    try { win.localStorage?.removeItem(frontCatStorageKey); } catch {}
    resetWinterCatLayout?.();
  }

  function ensureWinterScene() {
    const winterEnabled = Boolean(settings.enabled && settings.composerGlow);
    const hasSettingsAction = typeof onOpenSettings === 'function';
    if (!winterEnabled && !hasSettingsAction) {
      clearWinterScene();
      return;
    }
    const root = resolveActiveComposer(doc);
    const editor = resolveComposerEditor(root);
    const surface = root?.querySelector('[data-composer-surface-variant]') ||
      editor?.parentElement?.closest('[data-composer-surface], [data-type="composer"], [data-testid="composer"], [class*="bg-token-composer"]');
    const host = surface && root.contains(surface) ? surface : root;
    if (host && host === winterHost && winterScene?.parentElement === host) {
      winterComposer = root;
      setWinterSceneEnabled(winterEnabled);
      return;
    }
    clearWinterScene();
    if (!host) return;
    winterComposer = root;
    winterHost = host;
    winterScene = dom.el('div', { className: 'ccp-winter-scene', dataset: { ccpUi: '1' } });
    winterHost.setAttribute('data-ccp-cat-anchor', '1');
    const scene = winterScene;
    renderSnowbank(scene);
    const orange = createWinterCat(scene, 'orange', updateStack);
    const lilac = createWinterCat(scene, 'lilac', updateStack);
    const cats = [orange, lilac];
    if (hasSettingsAction) {
      const prism = createWinterCat(scene, 'prism', updateStack, onOpenSettings);
      prismButton = prism.button;
      cats.push(prism);
    }
    for (const { button } of cats) scene.appendChild(button);
    winterHost.appendChild(scene);

    let gazeFrame = null;
    let gazePoint = null;
    const reducedMotion = win.matchMedia?.('(prefers-reduced-motion: reduce)');

    function clearGaze() {
      if (gazeFrame !== null) win.cancelAnimationFrame?.(gazeFrame);
      gazeFrame = null;
      gazePoint = null;
      for (const { button } of cats) button.removeAttribute('data-pet-look');
    }

    function updateGaze() {
      gazeFrame = null;
      const settingsOpen = Boolean(doc.querySelector('.ccp-modal[open]'));
      if (!gazePoint || !scene.isConnected || settingsOpen || doc.hidden || reducedMotion?.matches) {
        clearGaze();
        return;
      }
      for (const cat of cats) {
        const { button } = cat;
        let direction = null;
        if (!button.hidden && !cat.isMoving()) {
          const bounds = button.getBoundingClientRect();
          const dx = gazePoint.x - (bounds.left + bounds.width / 2);
          const dy = gazePoint.y - (bounds.top + bounds.height / 2);
          if (bounds.width > 0 && Math.abs(dx) >= 6 && Math.hypot(dx, dy) <= 105) {
            direction = dx < 0 ? 'left' : 'right';
          }
        }
        if (direction === button.getAttribute('data-pet-look')) continue;
        if (direction) button.setAttribute('data-pet-look', direction);
        else button.removeAttribute('data-pet-look');
      }
    }

    function onGazePointerMove(event) {
      if ((event.pointerType !== 'mouse' && event.pointerType !== 'pen') || event.buttons || reducedMotion?.matches) {
        clearGaze();
        return;
      }
      gazePoint = { x: event.clientX, y: event.clientY };
      if (gazeFrame !== null) return;
      if (win.requestAnimationFrame) gazeFrame = win.requestAnimationFrame(updateGaze);
      else updateGaze();
    }

    function onGazeFocus(event) {
      if (event.target?.closest?.('.ccp-modal')) clearGaze();
    }

    doc.addEventListener('pointermove', onGazePointerMove, { passive: true });
    doc.documentElement?.addEventListener?.('pointerleave', clearGaze, { passive: true });
    doc.addEventListener('focusin', onGazeFocus);
    doc.addEventListener('visibilitychange', clearGaze);
    win.addEventListener?.('blur', clearGaze);
    reducedMotion?.addEventListener?.('change', clearGaze);

    function updateStack() {
      if (!scene.isConnected || cats.some(cat => cat.isMoving())) return;
      const sceneWidth = scene.getBoundingClientRect().width;
      if (!(sceneWidth > 0)) return;
      const visible = cats.filter(({ button }) => !button.hidden).map(cat => {
        const { width, height } = cat.button.getBoundingClientRect();
        return { ...cat, width, height, name: cat.button.dataset.cat };
      });
      if (visible.length === 0) return;
      const catWidth = visible.reduce((sum, cat) => sum + cat.width, 0);
      const gap = Math.min(8, Math.max(0, (sceneWidth - catWidth) / visible.length));
      let right = sceneWidth - gap;
      for (const cat of [...visible].reverse()) {
        const travel = Math.max(0, sceneWidth - cat.width);
        const left = Math.max(0, right - cat.width);
        if (!hasCustomPosition[cat.name]) cat.place(travel > 0 ? left / travel : 0);
        right = left - gap;
        cat.left = catPositions[cat.name] * travel;
        cat.right = cat.left + cat.width;
      }

      const settled = [];
      visible.sort((a, b) => Number(a.name === frontCat) - Number(b.name === frontCat));
      for (const { button, name, left, right, height } of visible) {
        const front = name === frontCat;
        if (front) button.dataset.front = '1';
        else button.removeAttribute('data-front');
        let lift = 0;
        for (const other of settled) {
          if (left < other.right && right > other.left) {
            lift = Math.max(lift, other.lift + other.height + 1);
          }
        }
        settled.push({ left, right, height, lift });
        button.style.setProperty('--ccp-cat-stack-lift', lift + 'px');
        if (lift > 0) button.dataset.stackTop = '1';
        else button.removeAttribute('data-stack-top');
      }
      scheduleSnowbank();
    }

    setWinterSceneEnabled = (enabled) => {
      const skins = resolvePetSkins(settings.petSkins);
      for (const cat of cats) cat.setAppearance(skins[cat.button.dataset.cat]);
      if (enabled === scene.hasAttribute('data-winter-enabled') && orange.button.hidden === !enabled) return;
      clearGaze();
      orange.button.hidden = lilac.button.hidden = !enabled;
      if (enabled) {
        scene.setAttribute('data-winter-enabled', '1');
        host.setAttribute('data-ccp-winter-host', '1');
      } else {
        scene.removeAttribute('data-winter-enabled');
        host.removeAttribute('data-ccp-winter-host');
        host.removeAttribute('data-ccp-working');
      }
      for (const cat of cats) cat.syncExpressions();
      updateStack();
    };
    function resetCats() {
      clearGaze();
      for (const cat of cats) cat.reset();
    }
    disposeWinterCats = () => {
      resetCats();
      doc.removeEventListener?.('pointermove', onGazePointerMove);
      doc.documentElement?.removeEventListener?.('pointerleave', clearGaze);
      doc.removeEventListener?.('focusin', onGazeFocus);
      doc.removeEventListener?.('visibilitychange', clearGaze);
      win.removeEventListener?.('blur', clearGaze);
      reducedMotion?.removeEventListener?.('change', clearGaze);
    };
    resetWinterCatLayout = () => {
      resetCats();
      for (const cat of cats) cat.syncExpressions();
      updateStack();
    };
    setWinterSceneEnabled(winterEnabled);
    if (win.ResizeObserver) {
      winterResize = new win.ResizeObserver(updateStack);
      winterResize.observe(scene);
    }
  }

  function elapsedSnowfall(clock = snowClocks.get(snowChat), now = snowNow()) {
    if (!clock) return 0;
    return Math.min(snowGrowthDuration, clock.elapsed + (clock.startedAt === null ? 0 : now - clock.startedAt));
  }

  function scheduleSnowGrowth(elapsed = elapsedSnowfall()) {
    if (snowClocks.get(snowChat)?.startedAt == null || snowGrowthTimer !== null) return;
    const remaining = snowGrowthDuration - elapsed;
    if (remaining <= 0) return;
    snowGrowthTimer = win.setTimeout?.(() => {
      snowGrowthTimer = null;
      const clock = snowClocks.get(snowChat);
      const elapsed = elapsedSnowfall(clock);
      // A hidden or reduced-motion renderer may have no animation events to spend the snow budget.
      if (clock && (elapsed === snowGrowthDuration || elapsed - (clock.snow?.lastLanding ?? 0) > 10_000)) {
        replaySnowLandings(clock, elapsed);
        if (winterScene) renderSnowbank(winterScene);
      }
      scheduleSnowGrowth(elapsed);
    }, Math.min(30_000, Math.ceil(remaining))) ?? null;
  }

  function stopSnowGrowth() {
    if (snowGrowthTimer !== null) win.clearTimeout?.(snowGrowthTimer);
    snowGrowthTimer = null;
  }

  function createThinSnow() {
    const heights = [0, ...Array.from({ length: 9 }, () => 0.35 + Math.random() * 1.75), 0];
    return snowDepthLimits.map((_, i) => {
      const position = i * (heights.length - 1) / (snowDepthLimits.length - 1);
      const left = Math.floor(position);
      const right = Math.min(left + 1, heights.length - 1);
      return heights[left] + (heights[right] - heights[left]) * (position - left);
    });
  }

  function createSnowEdge() {
    const edge = [0];
    while (edge.length < snowEdgePoints - 1) {
      const width = 2 + Math.floor(Math.random() * 3);
      const valley = 0.35 + Math.random() * 0.95;
      const crest = 0.3 + Math.random() * 0.95;
      for (let point = 1; point <= width && edge.length < snowEdgePoints - 1; point++) {
        edge.push(Math.sin(Math.PI * point / width) * (crest + valley) - valley);
      }
    }
    return [...edge, 0];
  }

  function snowpack(clock) {
    const base = clock.base ??= createThinSnow();
    return clock.snow ??= {
      depths: base.slice(),
      capacity: snowDepthLimits.reduce((total, limit, i) => total + limit - base[i], 0),
      deposited: 0,
      lastLanding: 0,
      nextLanding: Math.floor(Math.random() * snowLandingCount),
      drifts: Array.from({ length: 8 }, (_, i) => 1 + Math.floor((i + Math.random()) * snowLandingCount / 8)),
    };
  }

  function nextSnowLanding(bank, preferred) {
    for (let distance = 0; distance < snowLandingCount; distance++) {
      const left = preferred - distance;
      const right = preferred + distance;
      if (left >= 1 && snowDepthLimits[left] - bank.depths[left] > 0.0001) return left;
      if (right <= snowLandingCount && snowDepthLimits[right] - bank.depths[right] > 0.0001) return right;
    }
    return preferred;
  }

  function snowLandingIndex(left, drift, width) {
    const index = Math.round((left + drift / (width || 1)) * (snowDepthLimits.length - 1));
    return Math.max(1, Math.min(snowLandingCount, index));
  }

  function depositSnow(bank, landing, amount) {
    let deposited = 0;
    for (let offset = -2; offset <= 2; offset++) {
      const index = landing + offset;
      if (index < 1 || index >= snowDepthLimits.length - 1) continue;
      const depth = Math.min(amount * snowImpactWeights[offset + 2], snowDepthLimits[index] - bank.depths[index]);
      bank.depths[index] += depth;
      deposited += depth;
    }
    bank.deposited += deposited;
    return deposited;
  }

  function replaySnowLandings(clock, elapsed) {
    if (elapsed <= 0) return;
    const bank = snowpack(clock);
    if (elapsed === snowGrowthDuration) {
      bank.depths = snowDepthLimits.slice();
      bank.deposited = bank.capacity;
      return;
    }
    const budget = bank.capacity * elapsed / snowGrowthDuration;
    while (budget - bank.deposited > 0.0001) {
      const landing = nextSnowLanding(bank, 1 + bank.nextLanding);
      bank.nextLanding = (bank.nextLanding + 17) % snowLandingCount;
      const added = depositSnow(bank, landing, Math.min(maxSnowImpact, budget - bank.deposited));
      if (added === 0) break;
    }
  }

  function renderSnowbank(scene) {
    const ledge = scene.getBoundingClientRect();
    const snowLine = ledge.bottom - 6;
    const restingPaw = ledge.bottom + 2;
    const pets = ledge.width > 0 ? [...scene.querySelectorAll('.ccp-winter-cat:not([hidden])')].map(pet => {
      const bounds = pet.getBoundingClientRect();
      return {
        center: bounds.left + bounds.width / 2 - ledge.left,
        halfWidth: bounds.width / 2,
        contact: Math.max(0, Math.min(1, (bounds.bottom - snowLine) / (restingPaw - snowLine))),
      };
    }).filter(pet => pet.halfWidth > 0 && pet.contact > 0) : [];
    const clock = snowClocks.get(snowChat);
    const depths = clock ? snowpack(clock).depths : bareSnow;
    const base = clock?.base ?? bareSnow;
    const edge = clock ? (clock.edge ??= createSnowEdge()) : null;
    snowSurface = Array.from({ length: snowEdgePoints }, (_, i) => {
      const sample = i / snowEdgeSubdivisions;
      const left = Math.floor(sample);
      const right = Math.min(left + 1, depths.length - 1);
      const fraction = sample - left;
      const baseline = base[left] + (base[right] - base[left]) * fraction;
      const depth = depths[left] + (depths[right] - depths[left]) * fraction;
      const buildup = depth - baseline;
      const relief = (edge?.[i] ?? 0) * Math.min(1, buildup / 2.5);
      const point = i / (snowEdgePoints - 1) * ledge.width;
      let pressure = 0;
      for (const { center, halfWidth, contact } of pets) {
        const distance = Math.max(0, Math.abs(point - center) - halfWidth / 2);
        pressure = Math.max(pressure, contact * (1 - distance / (halfWidth / 2 + 6)));
      }
      return Math.min(maxSnowDepth, depth + relief) * (1 - 0.74 * pressure);
    });
    const crossSection = snowSurface.map((depth, i) =>
      `${i / (snowSurface.length - 1) * 100}% calc(100% - ${depth.toFixed(4)}px)`);
    const profile = `polygon(${crossSection.join(', ')})`;
    if (scene.style.getPropertyValue('--ccp-snow-profile') !== profile) {
      scene.style.setProperty('--ccp-snow-profile', profile);
    }
    if (Math.max(...snowSurface) >= 0.25) {
      if (!scene.hasAttribute('data-ccp-snow-present')) scene.setAttribute('data-ccp-snow-present', '1');
    } else if (scene.hasAttribute('data-ccp-snow-present')) {
      scene.removeAttribute('data-ccp-snow-present');
    }
  }

  function scheduleSnowbank() {
    const scene = winterScene;
    if (snowFrame !== null || !scene?.isConnected || !scene.hasAttribute('data-winter-enabled')) return;
    if (!win.requestAnimationFrame) {
      renderSnowbank(scene);
      return;
    }
    snowFrame = win.requestAnimationFrame(() => {
      snowFrame = null;
      renderSnowbank(scene);
    });
  }

  function resetSnowGrowth() {
    const clock = snowClocks.get(snowChat);
    if (clock) {
      clock.elapsed = 0;
      if (clock.startedAt !== null) clock.startedAt = snowNow();
      clock.snow = null;
    }
    stopSnowGrowth();
    scheduleSnowGrowth();
    if (!winterScene) return;
    renderSnowbank(winterScene);
    for (const flake of winterScene.querySelectorAll('.ccp-snowflake')) {
      flake.style.setProperty('--ccp-flake-depth', '0px');
    }
  }

  function clearSnowbank() {
    const clock = snowClocks.get(snowChat);
    if (clock) clock.base = bareSnow;
    resetSnowGrowth();
  }

  function snowDensity() {
    return Math.min(100, Math.max(0, Number(settings.snowDensity ?? 50)));
  }

  function updateSnowfall() {
    const scene = winterScene;
    if (!scene) return;
    const flakeCount = scene.hasAttribute('data-winter-enabled') ? Math.ceil(snowDensity() * 0.3) : 0;
    let layer = scene.querySelector('.ccp-winter-snowfall');
    if (!flakeCount) {
      layer?.remove();
      return;
    }
    if (!layer) {
      layer = dom.el('span', { className: 'ccp-winter-snowfall', 'aria-hidden': 'true' });
      scene.insertBefore(layer, scene.firstChild);
    }
    while (layer.children.length > flakeCount) layer.lastElementChild.remove();
    for (let i = layer.children.length; i < flakeCount; i++) {
      const duration = 4.6 + ((i * 7) % 17) * 0.24;
      const drift = ((i * 11) % 37) - 18;
      let position = (i * 0.38197 + 0.11) % 1;
      let flightLeft;
      let flightDrift;
      const flake = dom.el('span', { className: 'ccp-snowflake' });
      flake.style.animationDuration = duration + 's';
      flake.style.animationDelay = (-duration * ((i * 0.618 + 0.23) % 1)).toFixed(2) + 's';
      flake.style.setProperty('--ccp-flake-size', (1.2 + (i % 5) * 0.36) + 'px');
      flake.style.setProperty('--ccp-flake-rest', (8 + (i * 17) % 50) + 'px');

      function aimFlake() {
        let left = 0.04 + position * 0.92;
        const width = layer.clientWidth || 0;
        let travel = Math.max(-left * width, Math.min((1 - left) * width, drift));
        let landingIndex = snowLandingIndex(left, travel, width);
        const clock = snowClocks.get(snowChat);
        if (width > 0 && clock?.startedAt != null && elapsedSnowfall(clock) < snowGrowthDuration) {
          const bank = snowpack(clock);
          const preferred = Math.random() < 0.5 ? bank.drifts[Math.floor(position * bank.drifts.length)] : landingIndex;
          const landing = nextSnowLanding(bank, preferred);
          if (landing !== landingIndex) {
            landingIndex = landing;
            const endpoint = landing / (snowDepthLimits.length - 1) * width;
            const start = Math.max(0, Math.min(width, endpoint - drift));
            travel = endpoint - start;
            left = start / width;
          }
        }
        flightLeft = left;
        flightDrift = travel;
        flake.style.left = (left * 100).toFixed(2) + '%';
        flake.style.setProperty('--ccp-flake-drift', travel.toFixed(2) + 'px');
        const endpoint = Math.max(0, Math.min(1, left + travel / (width || 1)));
        const surfaceIndex = Math.round(endpoint * (snowSurface.length - 1));
        flake.style.setProperty('--ccp-flake-depth', snowSurface[surfaceIndex].toFixed(2) + 'px');
      }

      flake.addEventListener('animationiteration', () => {
        const clock = snowClocks.get(snowChat);
        if (scene === winterScene && !doc.hidden && clock?.startedAt != null) {
          const bank = snowpack(clock);
          const elapsed = elapsedSnowfall(clock);
          const budget = bank.capacity * elapsed / snowGrowthDuration - bank.deposited;
          bank.lastLanding = elapsed;
          const landing = snowLandingIndex(flightLeft, flightDrift, layer.clientWidth);
          if (budget > 0.0001 && depositSnow(bank, landing, Math.min(maxSnowImpact, budget)) > 0) {
            scheduleSnowbank();
          }
        }
        position = Math.random();
        aimFlake();
      });
      aimFlake();
      layer.appendChild(flake);
    }
  }

  function previewSnowDensity(value) {
    settings = { ...settings, snowDensity: value };
    updateWinterActivity();
    updateSnowfall();
  }

  function onComposerKeyDown(e) {
    if (!settings?.enabled || e.isComposing || e.keyCode === 229) return;
    if (promptPalette && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey &&
        (promptEditor.contains(e.target) || promptPalette.contains(e.target))) {
      const onOption = promptPalette.contains(e.target);
      if (readPromptQuery() === null) {
        closePromptPalette();
      } else if (e.key === 'Escape' || e.key === 'Enter' || e.key === 'ArrowDown' || e.key === 'ArrowUp' ||
                 (e.key === 'Tab' && !onOption && promptButtons.length)) {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === 'Escape') {
          closePromptPalette();
          if (onOption) promptEditor.focus();
        } else if (e.key === 'Enter') {
          usePrompt(promptIndex);
        } else if (e.key === 'Tab') {
          promptButtons[promptIndex].focus();
        } else {
          selectPrompt(promptIndex + (e.key === 'ArrowDown' ? 1 : -1), true);
          if (onOption) promptButtons[promptIndex]?.focus();
        }
        return;
      }
    }
    if (settings.sendShortcutMode !== 'ctrl-enter' || e.key !== 'Enter') return;

    const target = e.target;
    const root = resolveActiveComposer(doc);
    if (!root?.contains(target)) return;
    const isEditor = Boolean(
      target?.closest?.('[data-codex-composer-root] .ProseMirror, #prompt-textarea, form .ProseMirror')
    );
    if (!isEditor) return;

    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      e.stopPropagation();
      const submitBtn =
        root?.querySelector('button[data-testid="send-button"]') ||
        root?.querySelector('button[type="submit"]:not([disabled])') ||
        root?.querySelector('button[aria-label*="Send"], button[aria-label*="发送"]');
      submitBtn?.click?.();
      return;
    }

    if (!e.shiftKey && !e.altKey) {
      e.preventDefault();
      e.stopPropagation();
      insertTextIntoComposer(doc, '\n', root);
    }
  }

  function apply(nextSettings) {
    if (destroyed) return;
    settings = nextSettings || {};
    const html = doc.documentElement;
    if (html) {
      html.setAttribute('data-ccp-sidebar-compact', settings.enabled && settings.sidebarCompactEnabled ? '1' : '0');
    }
    if (!keyHookAttached && win?.addEventListener) {
      win.addEventListener('keydown', onComposerKeyDown, true);
      win.addEventListener('input', onComposerInput, true);
      win.addEventListener('compositionstart', onPromptComposition, true);
      win.addEventListener('compositionend', onPromptComposition, true);
      win.addEventListener('focusin', onPromptOutside);
      win.addEventListener('pointerdown', onPromptOutside, true);
      win.addEventListener('scroll', positionPromptPalette, true);
      win.addEventListener('resize', positionPromptPalette);
      keyHookAttached = true;
    }
    refresh();
  }

  function refresh() {
    if (destroyed) return;
    ensureSidebarFilter();
    ensureQuickPrompts();
    ensureWinterScene();
    updateWinterActivity();
    updateSnowfall();
  }

  function destroy() {
    destroyed = true;
    clearWinterScene();
    stopSnowGrowth();
    if (keyHookAttached && win?.removeEventListener) {
      win.removeEventListener('keydown', onComposerKeyDown, true);
      win.removeEventListener('input', onComposerInput, true);
      win.removeEventListener('compositionstart', onPromptComposition, true);
      win.removeEventListener('compositionend', onPromptComposition, true);
      win.removeEventListener('focusin', onPromptOutside);
      win.removeEventListener('pointerdown', onPromptOutside, true);
      win.removeEventListener('scroll', positionPromptPalette, true);
      win.removeEventListener('resize', positionPromptPalette);
      keyHookAttached = false;
    }
    closePromptPalette();
    promptEditor = null;
    doc.getElementById(QUICK_PROMPT_STYLE_ID)?.remove();
    removeSidebarFilters();
    promptBar?.remove();
    promptBar = null;
    doc.documentElement?.removeAttribute?.('data-ccp-sidebar-compact');
  }

  return {
    apply, refresh, destroy, resetCatPositions, previewSnowDensity, clearSnowbank, updateWinterActivity,
    hasSettingsCat: () => Boolean(prismButton?.isConnected),
  };
}
