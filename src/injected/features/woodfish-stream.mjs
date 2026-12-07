const WOODFISH_STREAM_STYLE = 'ccp-woodfish-stream-style';
const WOODFISH_STREAM_HIGHLIGHTS = ['ccp-woodfish-stream-dim', 'ccp-woodfish-stream-soft'];
const WOODFISH_STREAM_CSS = `
::highlight(ccp-woodfish-stream-dim) {
  color: color-mix(in srgb, currentColor 58%, transparent);
}
::highlight(ccp-woodfish-stream-soft) {
  color: color-mix(in srgb, currentColor 82%, transparent);
}
.ccp-woodfish-stream-caret {
  position: fixed;
  inset: 0 auto auto 0;
  z-index: 100;
  pointer-events: none;
  width: 2px;
  border-radius: 2px;
  background: var(--ccp-accent, #71d6cf);
  box-shadow: 0 0 6px color-mix(in srgb, var(--ccp-accent, #71d6cf) 65%, transparent);
}
.ccp-woodfish-stream-trail {
  position: absolute;
  inset-inline-start: -12px;
  top: 44%;
  height: 3px;
  width: 10px;
  border-radius: 3px;
  opacity: 0;
  background: linear-gradient(90deg, transparent, var(--ccp-accent, #71d6cf));
}
@media (prefers-reduced-motion: reduce) {
  .ccp-woodfish-stream-caret { display: none; }
}
`;

export function createWoodfishStreamController({ doc, win, dom }) {
  const stopSelector = 'button[data-testid="stop-button"], button[aria-label="Stop" i], ' +
    'button[aria-label="Stop generating" i], button[aria-label="停止"], button[aria-label="停止生成"]';
  const workingRow = '[data-app-action-sidebar-thread-id][aria-current="page"][data-sidebar-indicator="working"]';
  const latestUserSelector = '[data-local-conversation-user-anchor], [data-user-message-bubble="true"]';
  const motionPreference = win.matchMedia?.('(prefers-reduced-motion: reduce)');
  let reveal = false;
  let caretEnabled = false;
  let embeddedChatgpt = false;
  let structureObserver = null;
  let turnObserver = null;
  let frame = null;
  let fadeTimer = null;
  let clearTimer = null;
  let activeTurn = null;
  let lastText = null;
  let hasStreamed = false;
  let caret = null;
  let trail = null;
  let trailAnimation = null;

  function clearReveal() {
    for (const name of WOODFISH_STREAM_HIGHLIGHTS) win.CSS?.highlights?.delete(name);
    if (fadeTimer !== null) win.clearTimeout(fadeTimer);
    if (clearTimer !== null) win.clearTimeout(clearTimer);
    fadeTimer = clearTimer = null;
  }

  function hideCaret() {
    if (caret) caret.hidden = true;
    trailAnimation?.cancel();
    trailAnimation = null;
  }

  function resetTurn() {
    turnObserver?.disconnect();
    activeTurn?.removeAttribute('data-ccp-woodfish-revealing');
    activeTurn = lastText = null;
    hasStreamed = false;
    clearReveal();
    hideCaret();
  }

  function paintReveal(node, start, end) {
    if (!win.CSS?.highlights || typeof win.Highlight !== 'function' || start >= end) return;
    clearReveal();
    // Keep surrogate pairs intact when trimming to the most recent characters.
    if (start > 0 && /[\uDC00-\uDFFF]/.test(node.data[start])) start--;
    const range = doc.createRange();
    range.setStart(node, start);
    range.setEnd(node, end);
    const [dim, soft] = WOODFISH_STREAM_HIGHLIGHTS;
    const highlight = new win.Highlight(range);
    win.CSS.highlights.set(dim, highlight);
    fadeTimer = win.setTimeout(() => {
      win.CSS.highlights.delete(dim);
      if (node.isConnected) win.CSS.highlights.set(soft, highlight);
    }, 45);
    clearTimer = win.setTimeout(clearReveal, 125);
  }

  function paintCaret(node, offset, timeline, changed) {
    const range = doc.createRange();
    range.setStart(node, offset);
    range.collapse(true);
    const rect = range.getBoundingClientRect();
    const viewport = timeline.getBoundingClientRect();
    if (!rect.height || rect.left < viewport.left || rect.left > viewport.right ||
        rect.bottom < Math.max(0, viewport.top) || rect.top > Math.min(win.innerHeight, viewport.bottom)) {
      hideCaret();
      return;
    }
    if (!caret) {
      trail = dom.el('span', { className: 'ccp-woodfish-stream-trail' });
      caret = dom.el('span', {
        className: 'ccp-woodfish-stream-caret', 'aria-hidden': 'true', dataset: { ccpUi: '1' },
      }, trail);
      doc.body?.appendChild(caret);
    }
    caret.hidden = false;
    caret.style.transform = 'translate(' + (rect.left + 1) + 'px,' + (rect.top + 2) + 'px)';
    caret.style.height = Math.max(9, Math.min(22, rect.height - 4)) + 'px';
    if (changed && !trailAnimation && typeof trail.animate === 'function') {
      trailAnimation = trail.animate([
        { opacity: 0.55, transform: 'translateX(0)' },
        { opacity: 0, transform: 'translateX(-6px)' },
      ], { duration: 180, easing: 'ease-out' });
      trailAnimation.onfinish = () => { trailAnimation = null; };
    }
  }

  function lastAnswer(turn) {
    const user = [...turn.querySelectorAll(latestUserSelector)].at(-1);
    if (!user) return null;
    const replies = turn.querySelectorAll(
      '[data-local-conversation-final-assistant] [data-markdown-text-style="assistant-message"], ' +
      '[data-turn-response] [data-markdown-text-style="assistant-message"]'
    );
    return [...replies].findLast(reply => !reply.closest('[data-turn-activity-window], [hidden], [aria-hidden="true"]') &&
      Boolean(user.compareDocumentPosition(reply) & win.Node.DOCUMENT_POSITION_FOLLOWING));
  }

  function currentStream() {
    const composer = resolveActiveComposer(doc);
    if (!composer) return null;
    if (embeddedChatgpt) {
      const timeline = composer.closest('main') || doc.querySelector('main');
      if (!timeline || !timeline.querySelector(stopSelector)) return null;
      const reply = [...timeline.querySelectorAll(
        '[data-message-author-role="user"], [data-message-author-role="assistant"]'
      )].at(-1);
      if (reply?.getAttribute('data-message-author-role') !== 'assistant') return null;
      return { timeline, turn: reply.closest('[data-testid^="conversation-turn-"]') || reply, reply };
    }
    const timeline = composer.closest('[data-app-action-timeline-scroll]') ||
      resolveActivePage(doc)?.querySelector('[data-app-action-timeline-scroll]');
    if (!timeline || composer.closest('[data-rail-home-surface="home"]') ||
        !(composer.querySelector(stopSelector) || doc.querySelector(workingRow))) return null;
    const transcript = timeline.querySelector('[data-rail-chat-transcript], [data-thread-find-target="conversation"]') || timeline;
    const turns = transcript.querySelectorAll('[data-virtualized-turn]');
    const turn = turns[turns.length - 1];
    return turn ? { timeline, turn, reply: lastAnswer(turn) } : null;
  }

  function answerTail(reply) {
    let node = reply;
    while (node.lastChild) node = node.lastChild;
    while (node !== reply) {
      if (node.nodeType === 3 && node.data.trimEnd().length &&
          !node.parentElement?.closest('[hidden], [aria-hidden="true"], button, [data-ccp-ui="1"]')) {
        if (node.parentElement?.closest('pre, code')) return null;
        return { node, end: node.data.trimEnd().length };
      }
      while (node !== reply && !node.previousSibling) node = node.parentNode;
      if (node === reply) break;
      node = node.previousSibling;
      while (node.lastChild) node = node.lastChild;
    }
    return null;
  }

  function render() {
    if ((!reveal && !caretEnabled) || doc.hidden || motionPreference?.matches) {
      resetTurn();
      return;
    }
    const stream = currentStream();
    if (!stream) {
      resetTurn();
      return;
    }
    const { timeline, turn, reply } = stream;
    const continued = turn === activeTurn;
    if (!continued) {
      resetTurn();
      activeTurn = turn;
      turnObserver?.observe(turn, { subtree: true, characterData: true, childList: true });
    }
    const text = reply && answerTail(reply);
    if (!text) {
      lastText = null;
      clearReveal();
      hideCaret();
      return;
    }
    const { node, end } = text;
    const suffix = node.data.slice(Math.max(0, end - 24), end);
    const previous = lastText;
    lastText = { node, end, suffix };
    // Require a new text change within this turn. A completed reply already in the DOM
    // can remain the last child briefly when starting work or restoring a cached page.
    const changed = continued && (!previous || previous.end !== end || previous.suffix !== suffix);
    if (changed) hasStreamed = true;
    if (!hasStreamed || doc.getSelection()?.isCollapsed === false) {
      clearReveal();
      hideCaret();
      return;
    }
    if (changed && reveal) {
      if (win.CSS?.highlights && typeof win.Highlight === 'function') {
        activeTurn.setAttribute('data-ccp-woodfish-revealing', '');
      }
      const start = previous?.node === node && previous.end < end ? Math.max(previous.end, end - 16) : end - 12;
      paintReveal(node, Math.max(0, start), end);
    }
    if (caretEnabled) paintCaret(node, end, timeline, changed);
  }

  function schedule() {
    if (frame !== null) return;
    frame = win.requestAnimationFrame(() => {
      frame = null;
      render();
    });
  }

  function onVisibilityOrMotionChange() {
    if (doc.hidden || motionPreference?.matches) resetTurn();
    else schedule();
  }

  function start() {
    dom.applyStyleSheet(WOODFISH_STREAM_STYLE, WOODFISH_STREAM_CSS);
    turnObserver = new win.MutationObserver(schedule);
    structureObserver = new win.MutationObserver(records => {
      if (records.some(record => {
        const target = record.target;
        if (target.closest?.('[data-ccp-ui="1"], [data-app-shell-active-page="false"]')) {
          return record.attributeName === 'data-app-shell-active-page';
        }
        return !activeTurn?.contains(target);
      })) schedule();
    });
    structureObserver.observe(doc.documentElement, {
      subtree: true, childList: true, attributes: true,
      attributeFilter: ['data-app-shell-active-page', 'data-sidebar-indicator', 'aria-current', 'aria-label', 'data-testid', 'hidden'],
    });
    doc.addEventListener('visibilitychange', onVisibilityOrMotionChange);
    doc.addEventListener('selectionchange', schedule);
    win.addEventListener('resize', schedule);
    win.addEventListener('scroll', schedule, true);
    motionPreference?.addEventListener('change', onVisibilityOrMotionChange);
  }

  function stop() {
    if (frame !== null) win.cancelAnimationFrame(frame);
    frame = null;
    structureObserver?.disconnect();
    structureObserver = null;
    resetTurn();
    turnObserver = null;
    caret?.remove();
    caret = trail = null;
    doc.getElementById(WOODFISH_STREAM_STYLE)?.remove();
    doc.removeEventListener('visibilitychange', onVisibilityOrMotionChange);
    doc.removeEventListener('selectionchange', schedule);
    win.removeEventListener('resize', schedule);
    win.removeEventListener('scroll', schedule, true);
    motionPreference?.removeEventListener('change', onVisibilityOrMotionChange);
  }

  function apply(settings, surface) {
    const web = surface === 'embedded-chatgpt';
    if (embeddedChatgpt !== web) resetTurn();
    embeddedChatgpt = web;
    const active = settings?.enabled && (surface === 'codex' || web) && win.MutationObserver && win.requestAnimationFrame;
    reveal = Boolean(active && settings.woodfish?.streamReveal);
    caretEnabled = Boolean(active && settings.woodfish?.streamCaret);
    if (!reveal && !caretEnabled) {
      if (structureObserver) stop();
      return;
    }
    if (!reveal) {
      activeTurn?.removeAttribute('data-ccp-woodfish-revealing');
      clearReveal();
    }
    if (!caretEnabled) hideCaret();
    if (!structureObserver) start();
    schedule();
  }

  return {
    apply,
    destroy() {
      reveal = caretEnabled = false;
      if (structureObserver) stop();
    },
  };
}
