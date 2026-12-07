const WOODFISH_COMPOSER_STYLE = 'ccp-woodfish-composer-style';
const WOODFISH_COMPOSER_CSS = `
[data-ccp-woodfish-caret="1"] { caret-color: var(--ccp-accent, #50d8ba) !important; }
[data-ccp-woodfish-rainbow="1"] { caret-color: transparent !important; }
.ccp-woodfish-input-effects {
  position: fixed;
  z-index: 35;
  overflow: hidden;
  pointer-events: none;
  user-select: none;
}
.ccp-woodfish-input-effects[hidden], .ccp-woodfish-caret[hidden] { display: none !important; }
.ccp-woodfish-input-effects canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.ccp-woodfish-caret {
  position: absolute;
  width: 3px;
  border-radius: 2px;
  background: linear-gradient(#f89ac6, #ba9bfe 41%, #6dcef9 70%, #58e9b0);
  box-shadow: 0 0 5px #78cef782;
  animation: ccp-woodfish-blink 1150ms steps(1) infinite;
}
@keyframes ccp-woodfish-blink { 0%, 50% { opacity: 1; } 59%, 100% { opacity: 0; } }
@media (forced-colors: active), (prefers-reduced-motion: reduce) {
  [data-ccp-woodfish-rainbow="1"] { caret-color: auto !important; }
  .ccp-woodfish-input-effects { display: none !important; }
}
`;
const WOODFISH_PARTICLE_COLORS = ['#f6a2cb', '#ac9cf4', '#75c8ff', '#6be3b8', '#f3c57f'];

export function createWoodfishComposerController({ doc, win, dom }) {
  let options = {};
  let editor;
  let layer;
  let caret;
  let canvas;
  let ctx;
  let view;
  let previousCaret;
  let frame = null;
  let geometryPending = false;
  let burstPending = false;
  let composing = false;
  let focused = true;
  let compositionEndedAt = -Infinity;
  let lastBurstAt = -Infinity;
  let trails = [];
  let particles = [];
  const reduced = win.matchMedia?.('(prefers-reduced-motion: reduce)');
  const forced = win.matchMedia?.('(forced-colors: active)');

  function requestFrame() {
    if (frame === null && editor && win.requestAnimationFrame) frame = win.requestAnimationFrame(drawFrame);
  }

  function nativeCaret() {
    editor?.removeAttribute('data-ccp-woodfish-rainbow');
    if (caret) caret.hidden = true;
  }

  function clearEffects() {
    if (frame !== null) win.cancelAnimationFrame?.(frame);
    frame = null;
    geometryPending = burstPending = false;
    trails = [];
    particles = [];
    previousCaret = view = null;
    nativeCaret();
    if (layer) layer.hidden = true;
  }

  function onSelection() {
    geometryPending = true;
    requestFrame();
  }

  function onInput(event) {
    if (options.typingParticles && !composing && !event.isComposing &&
        event.timeStamp - compositionEndedAt > 70 &&
        ['insertText', 'insertLineBreak', 'insertParagraph'].includes(event.inputType)) {
      burstPending = true;
    }
    onSelection();
  }

  function onCompositionStart() {
    composing = true;
    clearEffects();
  }

  function onCompositionEnd(event) {
    composing = false;
    compositionEndedAt = event.timeStamp;
    onSelection();
  }

  function onViewportChange() {
    if (!editor) return;
    clearEffects();
    onSelection();
  }

  function onWindowBlur() {
    focused = false;
    clearEffects();
  }

  function onWindowFocus() {
    focused = true;
    onSelection();
  }

  function selectionRect() {
    const selection = doc.getSelection?.() || win.getSelection?.();
    if (!selection?.isCollapsed || !selection.rangeCount || !editor.contains(selection.anchorNode)) return null;
    const range = selection.getRangeAt(0);
    const rect = range.getClientRects()[0] || range.getBoundingClientRect();
    return rect?.height > 0 && rect.width <= 3 ? rect : null;
  }

  function clippedView() {
    const { left, top, right, bottom } = editor.getBoundingClientRect();
    const bounds = {
      left: Math.max(0, left), top: Math.max(0, top),
      right: Math.min(win.innerWidth, right), bottom: Math.min(win.innerHeight, bottom),
    };
    const clips = /auto|scroll|hidden|clip/;
    for (let node = editor.parentElement; node && node !== doc.body; node = node.parentElement) {
      const style = win.getComputedStyle(node);
      if (!clips.test(style.overflowX) && !clips.test(style.overflowY)) continue;
      const rect = node.getBoundingClientRect();
      if (clips.test(style.overflowX)) {
        bounds.left = Math.max(bounds.left, rect.left + node.clientLeft);
        bounds.right = Math.min(bounds.right, rect.left + node.clientLeft + node.clientWidth);
      }
      if (clips.test(style.overflowY)) {
        bounds.top = Math.max(bounds.top, rect.top + node.clientTop);
        bounds.bottom = Math.min(bounds.bottom, rect.top + node.clientTop + node.clientHeight);
      }
    }
    const width = Math.floor(bounds.right - bounds.left);
    const height = Math.floor(bounds.bottom - bounds.top);
    return width > 1 && height > 1 ? { left: bounds.left, top: bounds.top, width, height } : null;
  }

  function ensureLayer() {
    if (layer?.isConnected) return;
    caret = dom.el('span', { className: 'ccp-woodfish-caret' });
    canvas = dom.el('canvas');
    layer = dom.el('div', {
      className: 'ccp-woodfish-input-effects',
      'aria-hidden': 'true', dataset: { ccpUi: '1' },
    }, [canvas, caret]);
    layer.hidden = true;
    caret.hidden = true;
    doc.body?.appendChild(layer);
    ctx = canvas.getContext?.('2d');
  }

  function setView(next) {
    if (view && Object.keys(next).every(key => next[key] === view[key])) return;
    ensureLayer();
    view = next;
    trails = [];
    particles = [];
    previousCaret = null;
    layer.style.left = next.left + 'px';
    layer.style.top = next.top + 'px';
    layer.style.width = next.width + 'px';
    layer.style.height = next.height + 'px';
    const ratio = Math.min(win.devicePixelRatio || 1, 2);
    canvas.width = Math.ceil(next.width * ratio);
    canvas.height = Math.ceil(next.height * ratio);
    ctx?.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  function addParticles(point, now) {
    const density = Number.isFinite(options.particleDensity) ? Math.max(0, Math.min(100, options.particleDensity)) : 45;
    if (!density || now - lastBurstAt < 38) return;
    lastBurstAt = now;
    const count = 1 + Math.round(density / 16);
    for (let i = 0; i < count && particles.length < 75; i++) {
      particles.push({
        x: point.x + 2, y: point.y + point.height * 0.52, at: now,
        dx: (Math.random() - 0.36) * 52, dy: -12 - Math.random() * 35,
        radius: 1 + Math.random() * 1.8, life: 280 + Math.random() * 270,
        color: WOODFISH_PARTICLE_COLORS[i % WOODFISH_PARTICLE_COLORS.length],
      });
    }
  }

  function readCaret(now) {
    const rect = selectionRect();
    const clip = rect && clippedView();
    if (!clip || rect.left < clip.left - 1 || rect.left > clip.left + clip.width + 1 ||
        rect.bottom <= clip.top || rect.top >= clip.top + clip.height) {
      clearEffects();
      return;
    }
    setView(clip);
    const point = { x: rect.left - clip.left, y: rect.top - clip.top, height: rect.height };
    if (options.caret && layer.isConnected) {
      caret.style.left = point.x + 'px';
      caret.style.top = point.y + 'px';
      caret.style.height = point.height + 'px';
      if (previousCaret?.x !== point.x || previousCaret?.y !== point.y) {
        caret.getAnimations?.().forEach(animation => { animation.currentTime = 0; });
      }
      caret.hidden = false;
      editor.setAttribute('data-ccp-woodfish-rainbow', '1');
    } else {
      nativeCaret();
    }
    if (ctx && options.caretTrail && previousCaret &&
        Math.hypot(point.x - previousCaret.x, point.y - previousCaret.y) >= 5) {
      trails = [...trails.slice(-6), { from: previousCaret, to: point, at: now }];
    }
    if (ctx && options.typingParticles && burstPending) addParticles(point, now);
    burstPending = false;
    previousCaret = point;
  }

  function drawFrame(now) {
    frame = null;
    if (!editor?.isConnected || !focused || doc.hidden || composing || reduced?.matches || forced?.matches ||
        !editor.contains(doc.activeElement) || doc.querySelector('.ccp-modal[open]')) {
      clearEffects();
      return;
    }
    if (geometryPending) {
      geometryPending = false;
      readCaret(now);
    }
    if (!view || !layer) return;
    if (ctx) {
      ctx.clearRect(0, 0, view.width, view.height);
      trails = trails.filter(trail => now - trail.at < 240);
      particles = particles.filter(particle => now - particle.at < particle.life);
      for (const { from, to, at } of trails) {
        const age = (now - at) / 240;
        const x = from.x + (to.x - from.x) * age;
        const y = from.y + (to.y - from.y) * age;
        ctx.globalAlpha = (1 - age) * 0.58;
        ctx.fillStyle = '#8bdcfa';
        ctx.beginPath();
        ctx.moveTo(x, y + from.height * 0.44);
        ctx.lineTo(to.x, to.y + to.height * 0.18);
        ctx.lineTo(to.x, to.y + to.height * 0.83);
        ctx.lineTo(x, y + from.height * 0.55);
        ctx.fill();
      }
      for (const particle of particles) {
        const age = (now - particle.at) / particle.life;
        ctx.globalAlpha = (1 - age) * 0.86;
        ctx.fillStyle = particle.color;
        ctx.beginPath();
        ctx.arc(particle.x + particle.dx * age, particle.y + particle.dy * age + 20 * age * age,
          particle.radius * (1 - age * 0.52), 0, 2 * Math.PI);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    layer.hidden = caret.hidden && !trails.length && !particles.length;
    if (trails.length || particles.length) requestFrame();
  }

  const editorEvents = [
    ['input', onInput], ['compositionstart', onCompositionStart], ['compositionend', onCompositionEnd],
  ];
  const documentEvents = [
    ['selectionchange', onSelection], ['focusin', onSelection], ['focusout', onSelection],
    ['visibilitychange', onViewportChange],
  ];
  const windowEvents = [
    ['scroll', onViewportChange], ['resize', onViewportChange], ['blur', onWindowBlur], ['focus', onWindowFocus],
  ];

  function listen(add) {
    const method = add ? 'addEventListener' : 'removeEventListener';
    for (const [type, fn] of editorEvents) editor?.[method]?.(type, fn);
    for (const [type, fn] of documentEvents) doc[method]?.(type, fn);
    for (const [type, fn] of windowEvents) win[method]?.(type, fn, true);
    reduced?.[method]?.('change', onViewportChange);
    forced?.[method]?.('change', onViewportChange);
  }

  function detach() {
    if (editor) listen(false);
    clearEffects();
    editor?.removeAttribute('data-ccp-woodfish-caret');
    editor = null;
    composing = false;
    compositionEndedAt = lastBurstAt = -Infinity;
    layer?.remove();
    layer = canvas = caret = ctx = null;
  }

  function apply(settings, surface) {
    const next = settings?.woodfish || {};
    const enabled = settings?.enabled && (surface === 'codex' || surface === 'embedded-chatgpt') &&
      (next.caret || next.caretTrail || next.typingParticles);
    const active = enabled && resolveComposerEditor(resolveActiveComposer(doc));
    if (editor !== active) {
      detach();
      if (active) {
        editor = active;
        focused = doc.hasFocus?.() ?? true;
        listen(true);
      }
    }
    if (!editor) {
      doc.getElementById(WOODFISH_COMPOSER_STYLE)?.remove();
      return;
    }
    if (!doc.getElementById(WOODFISH_COMPOSER_STYLE)) {
      dom.applyStyleSheet(WOODFISH_COMPOSER_STYLE, WOODFISH_COMPOSER_CSS);
    }
    if (options.caret !== next.caret || options.caretTrail !== next.caretTrail ||
        options.typingParticles !== next.typingParticles || options.particleDensity !== next.particleDensity) clearEffects();
    options = next;
    if (next.caret) editor.setAttribute('data-ccp-woodfish-caret', '1');
    else editor.removeAttribute('data-ccp-woodfish-caret');
    onSelection();
  }

  function destroy() {
    detach();
    doc.getElementById(WOODFISH_COMPOSER_STYLE)?.remove();
  }

  return { apply, destroy };
}
