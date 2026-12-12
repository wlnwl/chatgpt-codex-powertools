import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { DEFAULT_SETTINGS } from '../src/config.mjs';
import { assembleInjectedScript } from '../src/injected/assembler.mjs';

function createMockDom(url = 'app://-/index.html') {
  class MockClassList {
    constructor(el) { this.el = el; this.set = new Set(); }
    add(...names) { names.forEach((n) => this.set.add(n)); this._sync(); }
    remove(...names) { names.forEach((n) => this.set.delete(n)); this._sync(); }
    toggle(n, force) {
      const next = typeof force === 'boolean' ? force : !this.set.has(n);
      if (next) this.set.add(n); else this.set.delete(n);
      this._sync();
      return next;
    }
    contains(n) { return this.set.has(n); }
    _sync() { this.el._attrs.set('class', [...this.set].join(' ')); }
  }

  class MockElement {
    constructor(tagName, ownerDocument) {
      this.tagName = String(tagName).toUpperCase();
      this.nodeType = 1;
      this.ownerDocument = ownerDocument;
      this.children = [];
      this.parentNode = null;
      this.parentElement = null;
      this._attrs = new Map();
      this._listeners = new Map();
      this._text = '';
      this.hidden = false;
      this.value = '';
      this.checked = false;
      this.classList = new MockClassList(this);
      this.style = {
        _props: new Map(),
        setProperty(k, v) { this._props.set(k, String(v)); },
        getPropertyValue(k) { return this._props.get(k) || ''; },
      };
      this.dataset = new Proxy({}, {
        set: (t, prop, val) => {
          const kebab = String(prop).replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
          this._attrs.set(`data-${kebab}`, String(val));
          t[prop] = String(val);
          return true;
        },
        get: (t, prop) => t[prop],
      });
    }
    get id() { return this._attrs.get('id') || ''; }
    set id(v) { this._attrs.set('id', String(v)); }
    get className() { return this._attrs.get('class') || ''; }
    set className(v) {
      const parts = String(v).split(/\s+/).filter(Boolean);
      this.classList.set = new Set(parts);
      this._attrs.set('class', parts.join(' '));
    }
    get isConnected() {
      let cur = this;
      while (cur) {
        if (cur === this.ownerDocument.documentElement) return true;
        cur = cur.parentNode;
      }
      return false;
    }
    get firstChild() { return this.children[0] || null; }
    get textContent() {
      if (this.children.length === 0) return this._text;
      return this.children.map((c) => c.textContent).join('');
    }
    set textContent(v) {
      this.children = [];
      this._text = String(v);
    }
    setAttribute(k, v) { this._attrs.set(k, String(v)); }
    getAttribute(k) { return this._attrs.has(k) ? this._attrs.get(k) : null; }
    hasAttribute(k) { return this._attrs.has(k); }
    removeAttribute(k) { this._attrs.delete(k); }
    getAttributeNames() { return [...this._attrs.keys()]; }
    appendChild(child) { return this.insertBefore(child, null); }
    insertBefore(child, ref) {
      if (child.parentNode) child.parentNode.removeChild(child);
      child.parentNode = this;
      child.parentElement = this;
      if (ref && this.children.includes(ref)) {
        this.children.splice(this.children.indexOf(ref), 0, child);
      } else {
        this.children.push(child);
      }
      return child;
    }
    removeChild(child) {
      const idx = this.children.indexOf(child);
      if (idx !== -1) this.children.splice(idx, 1);
      child.parentNode = null;
      child.parentElement = null;
      return child;
    }
    remove() { if (this.parentNode) this.parentNode.removeChild(this); }
    addEventListener(type, fn) {
      if (!this._listeners.has(type)) this._listeners.set(type, []);
      this._listeners.get(type).push(fn);
    }
    removeEventListener(type, fn) {
      const arr = this._listeners.get(type);
      if (arr) this._listeners.set(type, arr.filter((x) => x !== fn));
    }
    click() {
      for (const fn of this._listeners.get('click') || []) {
        fn({ target: this, preventDefault() {}, stopPropagation() {} });
      }
    }
    contains(other) {
      if (other === this) return true;
      return this.children.some((c) => c.contains?.(other));
    }
    _matchesSingle(sel) {
      sel = sel.trim();
      if (!sel) return false;
      if (sel.startsWith(':scope > ')) sel = sel.slice(':scope > '.length);
      if (sel.startsWith('#')) return this.id === sel.slice(1);
      if (sel.startsWith('.')) return this.classList.contains(sel.slice(1));
      if (sel === 'pre') return this.tagName === 'PRE';
      if (sel.startsWith('[') && sel.endsWith(']')) {
        const inner = sel.slice(1, -1);
        const eqIdx = inner.indexOf('=');
        if (eqIdx === -1) return this.hasAttribute(inner);
        const op = inner[eqIdx - 1];
        const attrName = (op === '^' || op === '*' ? inner.slice(0, eqIdx - 1) : inner.slice(0, eqIdx)).trim();
        const attrVal = inner.slice(eqIdx + 1).replace(/^["']|["']$/g, '');
        const actual = this.getAttribute(attrName);
        if (actual === null) return false;
        if (op === '^') return actual.startsWith(attrVal);
        if (op === '*') return actual.includes(attrVal);
        return actual === attrVal;
      }
      if (sel.includes('[')) {
        const bracketIdx = sel.indexOf('[');
        const tagPart = sel.slice(0, bracketIdx);
        const attrPart = sel.slice(bracketIdx);
        return (!tagPart || this.tagName === tagPart.toUpperCase()) && this._matchesSingle(attrPart);
      }
      return this.tagName === sel.toUpperCase();
    }
    matches(selector) {
      return selector.split(',').some((s) => this._matchesSingle(s));
    }
    closest(selector) {
      let cur = this;
      while (cur && cur.nodeType === 1) {
        if (cur.matches(selector)) return cur;
        cur = cur.parentElement;
      }
      return null;
    }
    querySelectorAll(selector) {
      const out = [];
      const sels = selector.split(',').map((s) => s.trim()).filter(Boolean);
      const walk = (node, directOnlyFor) => {
        for (const ch of node.children) {
          if (ch.nodeType !== 1) continue;
          const matched = sels.some((s) => {
            if (s.startsWith(':scope > ')) {
              return node === directOnlyFor && ch._matchesSingle(s.slice(':scope > '.length));
            }
            if (s.includes(' ')) {
              const parts = s.split(/\s+/);
              return ch._matchesSingle(parts[parts.length - 1]);
            }
            return ch._matchesSingle(s);
          });
          if (matched) out.push(ch);
          walk(ch, directOnlyFor);
        }
      };
      walk(this, this);
      return out;
    }
    querySelector(selector) {
      return this.querySelectorAll(selector)[0] || null;
    }
    getBoundingClientRect() { return { top: 100, height: 40 }; }
    scrollIntoView() {}
  }

  class MockDialog extends MockElement {
    get open() { return this.hasAttribute('open'); }
    showModal() { this.setAttribute('open', ''); }
    close() { this.removeAttribute('open'); }
  }

  const doc = {
    readyState: 'complete',
    createElement(tag) { return tag === 'dialog' ? new MockDialog(tag, doc) : new MockElement(tag, doc); },
    createTextNode(text) { return { nodeType: 3, textContent: String(text), parentNode: null }; },
    getElementById(id) { return this.documentElement.querySelector(`#${id}`); },
    querySelectorAll(sel) { return this.documentElement.querySelectorAll(sel); },
    querySelector(sel) { return this.documentElement.querySelector(sel); },
    addEventListener() {},
  };
  doc.documentElement = new MockElement('html', doc);
  doc.head = new MockElement('head', doc);
  doc.body = new MockElement('body', doc);
  doc.documentElement.appendChild(doc.head);
  doc.documentElement.appendChild(doc.body);

  const win = {
    location: { href: url },
    innerHeight: 900,
    addEventListener() {},
    removeEventListener() {},
    document: doc,
    matchMedia: () => ({ matches: false }),
    localStorage: {
      _m: new Map(),
      setItem(k, v) { this._m.set(k, v); },
      getItem(k) { return this._m.get(k) || null; },
    },
  };

  return { win, doc };
}

test('assembled script boots, mounts Obsidian Prism UI, features, updates, and destroys cleanly', () => {
  const { win, doc } = createMockDom('app://-/index.html');
  doc.documentElement.setAttribute('data-theme', 'dark');
  doc.documentElement.setAttribute('data-codex-window-type', 'electron');

  // Seed mock Codex DOM: sidebar, two user turns, one long pre block, one composer
  const nav = doc.createElement('nav');
  nav.setAttribute('aria-label', 'History');
  const link = doc.createElement('a');
  link.setAttribute('href', '/c/thread-1');
  link.textContent = 'Refactor parser pipeline';
  nav.appendChild(link);
  const codexCycleItem = doc.createElement('div');
  codexCycleItem.setAttribute('data-sidebar-cycle-item', '1');
  codexCycleItem.textContent = 'Fix Windows CDP attach';
  nav.appendChild(codexCycleItem);
  doc.body.appendChild(nav);

  const turn1 = doc.createElement('div');
  turn1.setAttribute('data-markdown-user-message', '');
  turn1.textContent = '请重构这段 TypeScript 解析代码';
  doc.body.appendChild(turn1);

  const turn2 = doc.createElement('div');
  turn2.setAttribute('data-markdown-user-message', '');
  turn2.textContent = '补充单元测试覆盖率';
  doc.body.appendChild(turn2);

  const pre = doc.createElement('pre');
  const code = doc.createElement('code');
  code.className = 'language-ts';
  code.textContent = Array.from({ length: 24 }, (_, i) => `const line${i} = ${i};`).join('\n');
  pre.appendChild(code);
  doc.body.appendChild(pre);

  const composer = doc.createElement('div');
  composer.setAttribute('data-codex-composer-root', '');
  const editor = doc.createElement('div');
  editor.className = 'ProseMirror';
  editor.setAttribute('contenteditable', 'true');
  composer.appendChild(editor);
  doc.body.appendChild(composer);

  const script = assembleInjectedScript({
    ...DEFAULT_SETTINGS,
    quickPromptsEnabled: true,
    wallpaper: {
      enabled: true,
      name: 'test.png',
      dataUrl: 'data:image/png;base64,AA==',
      opacity: 0.35,
      blur: 14,
      dim: 0.4,
      fit: 'cover',
    },
  }, { mode: 'cdp' });

  const sandbox = {
    window: win,
    document: doc,
    Event: class MockEvent { constructor(type) { this.type = type; } },
    setTimeout,
    clearTimeout,
    console,
  };
  vm.runInNewContext(script, sandbox);

  assert.equal(doc.documentElement.getAttribute('data-ccp-enabled'), '1');
  assert.equal(doc.documentElement.getAttribute('data-ccp-surface'), 'codex');
  assert.equal(doc.documentElement.getAttribute('data-ccp-theme'), 'dark');
  assert.equal(doc.documentElement.getAttribute('data-ccp-wallpaper'), 'on');

  assert.ok(doc.getElementById('ccp-obsidian-prism-css'), 'Prism CSS style tag mounted');
  assert.ok(doc.getElementById('ccp-wallpaper-root'), 'Wallpaper backdrop mounted');
  const prismCat = composer.querySelector('[data-cat="prism"]');
  assert.ok(prismCat, 'Prism settings cat mounted in the composer');
  assert.equal(prismCat.dataset.pet, 'robot');
  assert.equal(doc.querySelector('.ccp-prism-fallback'), null, 'Only one settings entry is shown');
  prismCat.click();
  assert.equal(doc.getElementById('ccp-settings-dialog').open, true, 'Cat opens Prism settings');
  assert.equal(doc.querySelectorAll('.ccp-outline-tick').length, 2, 'Two prompt turns mapped on outline rail');
  assert.ok(doc.querySelector('.ccp-code-bar'), 'Long code block collapsible bar attached');
  assert.ok(doc.querySelector('.ccp-code-collapsed'), 'Long code block starts collapsed');
  assert.equal(doc.querySelector('.ccp-prompts-bar'), null, 'Desktop prompts no longer add an above-composer row');
  assert.equal(doc.querySelector('.ccp-sidebar-filter'), null, 'Codex keeps the native sidebar without a top filter');
  assert.equal(doc.documentElement.getAttribute('data-ccp-sidebar-compact'), '1');
  const idleFlakes = composer.querySelectorAll('.ccp-snowflake');
  assert.equal(idleFlakes.length, 15, 'Idle composer has snowfall');
  assert.equal(composer.querySelector('.ccp-winter-scene').getAttribute('data-ccp-snow-present'), '1', 'Fresh composer has a thin snowbank');
  const stopButton = doc.createElement('button');
  stopButton.setAttribute('data-testid', 'stop-button');
  composer.appendChild(stopButton);
  win.__ccpApplySettings(win.__ccpRuntimeController.getSettings());
  assert.equal(composer.querySelectorAll('.ccp-snowflake').length, 15);
  assert.equal(composer.getAttribute('data-ccp-working'), '1');
  assert.equal(composer.querySelector('.ccp-snowflake'), idleFlakes[0], 'Task start preserves existing flakes');
  stopButton.remove();
  win.__ccpApplySettings(win.__ccpRuntimeController.getSettings());
  assert.equal(composer.hasAttribute('data-ccp-working'), false);
  assert.equal(composer.querySelector('.ccp-snowflake'), idleFlakes[0], 'Task completion preserves existing flakes');

  // Test toggling code collapse bar
  doc.querySelector('.ccp-code-toggle').click();
  assert.equal(doc.querySelector('.ccp-code-collapsed'), null);

  // Test live hot update to light + disabled wallpaper
  win.__ccpApplySettings({ ...DEFAULT_SETTINGS, theme: 'light', snowDensity: 0, wallpaper: { ...DEFAULT_SETTINGS.wallpaper, enabled: false } });
  assert.equal(doc.documentElement.getAttribute('data-ccp-theme'), 'light');
  assert.equal(doc.documentElement.getAttribute('data-ccp-wallpaper'), 'off');
  assert.equal(composer.querySelector('.ccp-winter-snowfall'), null);
  assert.equal(composer.getAttribute('data-ccp-winter-host'), '1');
  win.__ccpApplySettings({ ...DEFAULT_SETTINGS, petSkins: { prism: 'duck' } });
  assert.equal(composer.querySelector('[data-cat="prism"]'), prismCat, 'Changing artwork preserves the pet and its position');
  assert.equal(prismCat.dataset.pet, 'duck');
  win.__ccpApplySettings({ ...DEFAULT_SETTINGS, enabled: false, composerGlow: false });
  assert.equal(composer.querySelector('[data-cat="prism"]'), prismCat, 'Settings cat stays on the composer');
  assert.equal(composer.hasAttribute('data-ccp-winter-host'), false);
  composer.remove();
  win.__ccpApplySettings({ ...DEFAULT_SETTINGS, enabled: false });
  assert.ok(doc.querySelector('.ccp-prism-fallback'), 'Fallback is available without a composer');

  // The Codex shell keeps the previous page mounted when it switches tabs.
  const oldPage = doc.createElement('div');
  oldPage.setAttribute('data-app-shell-active-page', 'true');
  oldPage.setAttribute('data-rail-home-surface', 'local-thread');
  oldPage.setAttribute('data-thread-id', 'snow-thread-a');
  oldPage.appendChild(composer);
  const nextPage = doc.createElement('div');
  nextPage.setAttribute('data-app-shell-active-page', 'false');
  nextPage.setAttribute('data-rail-home-surface', 'local-thread');
  nextPage.setAttribute('data-thread-id', 'snow-thread-b');
  const nextComposer = doc.createElement('div');
  nextComposer.setAttribute('data-codex-composer-root', '');
  nextPage.appendChild(nextComposer);
  doc.body.appendChild(oldPage);
  doc.body.appendChild(nextPage);
  win.__ccpApplySettings(DEFAULT_SETTINGS);
  const snowProfile = root => root.querySelector('.ccp-winter-scene').style.getPropertyValue('--ccp-snow-profile');
  const firstSnow = snowProfile(composer);
  assert.ok(composer.querySelector('[data-cat="prism"]'));
  assert.ok(composer.querySelector('.ccp-composer-usage'), 'A local-thread page still displays usage');
  assert.equal(nextComposer.querySelector('[data-cat="prism"]'), null);
  oldPage.setAttribute('data-app-shell-active-page', 'false');
  nextPage.setAttribute('data-app-shell-active-page', 'true');
  win.__ccpApplySettings({ ...DEFAULT_SETTINGS, quickPromptsEnabled: true });
  assert.equal(composer.querySelector('[data-cat="prism"]'), null);
  assert.ok(nextComposer.querySelector('[data-cat="prism"]'), 'Prism follows the active tab');
  assert.notEqual(snowProfile(nextComposer), firstSnow, 'Different chats get different snow profiles');
  assert.equal(oldPage.querySelector('.ccp-prompts-bar'), null);
  assert.equal(nextPage.querySelector('.ccp-prompts-bar'), null, 'The legacy prompt row does not return in another chat');
  assert.equal(composer.querySelector('.ccp-composer-usage'), null);
  assert.ok(nextComposer.querySelector('.ccp-composer-usage'), 'Usage follows the active thread');
  nextPage.setAttribute('data-rail-home-surface', 'home');
  win.__ccpApplySettings(DEFAULT_SETTINGS);
  assert.equal(nextComposer.querySelector('.ccp-composer-usage'), null, 'Actual home has no thread usage');
  nextPage.setAttribute('data-app-shell-active-page', 'false');
  oldPage.setAttribute('data-app-shell-active-page', 'true');
  win.__ccpApplySettings(DEFAULT_SETTINGS);
  assert.equal(snowProfile(composer), firstSnow, 'Returning to a chat preserves its original snow profile');

  // Test clean teardown
  win.__ccpRuntimeController.destroy();
  assert.equal(doc.getElementById('ccp-obsidian-prism-css'), null);
  assert.equal(doc.getElementById('ccp-wallpaper-root'), null);
  assert.equal(doc.querySelector('.ccp-prism-fallback'), null);
  assert.equal(doc.documentElement.getAttribute('data-ccp-enabled'), null);
});

test('prism wallpaper batches pointer input, respects motion preferences and releases listeners', () => {
  const { win, doc } = createMockDom();
  const media = new EventTarget();
  win.matchMedia = () => media;
  win.innerWidth = 1600;
  for (const target of [win, doc]) {
    const events = new EventTarget();
    target.addEventListener = events.addEventListener.bind(events);
    target.removeEventListener = events.removeEventListener.bind(events);
    target.dispatchEvent = events.dispatchEvent.bind(events);
  }
  const settings = {
    ...DEFAULT_SETTINGS, woodfish: { enabled: false }, snowDensity: 0,
    wallpaper: { enabled: true, dataUrl: 'data:image/png;base64,AA==' },
  };
  vm.runInNewContext(assembleInjectedScript(settings), { window: win, document: doc, setTimeout, clearTimeout, console });
  const root = doc.getElementById('ccp-wallpaper-root');
  const frame = root.querySelector('.ccp-wp-frame');
  const scene = root.querySelector('.ccp-wp-scene');
  assert.equal(root.dataset.prism, 'on');
  assert.ok(frame.querySelectorAll('.ccp-wp-star').length);
  assert.ok(scene.querySelector('.ccp-wp-image'));
  const frames = new Map();
  let id = 0;
  win.requestAnimationFrame = fn => { frames.set(++id, fn); return id; };
  win.cancelAnimationFrame = key => frames.delete(key);
  function move(clientX, pointerType = 'mouse') {
    win.dispatchEvent(Object.assign(new Event('pointermove'), { pointerType, clientX, clientY: 450 }));
  }
  move(100, 'touch');
  assert.equal(frames.size, 0);
  for (let i = 1; i <= 80; i++) move(20 * i);
  assert.equal(frames.size, 1);
  const [draw] = frames.values();
  frames.clear();
  draw();
  assert.equal(frames.size, 0, 'No continuous animation loop');
  assert.match(scene.style.transform, /translate3d\(-6\.00px/);
  assert.match(frame.style.transform, /perspective.*rotateX.*rotateY/);
  doc.dispatchEvent(new Event('pointerleave'));
  assert.equal(scene.style.transform, '');
  move(800);
  doc.hidden = true;
  doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(frames.size, 0);
  doc.hidden = false;
  doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(root.dataset.motion, 'on');
  media.matches = true;
  media.dispatchEvent(new Event('change'));
  assert.equal(root.dataset.motion, 'off');
  media.matches = false;
  media.dispatchEvent(new Event('change'));
  for (const appearanceMotion of ['quiet', 'static']) {
    win.__ccpApplySettings({ ...settings, appearanceMotion });
    assert.equal(root.dataset.motion, 'off');
    assert.equal(root.dataset.prism, 'on');
  }
  win.__ccpApplySettings({ ...settings, wallpaper: { ...settings.wallpaper, prismFrame: false } });
  assert.equal(root.dataset.prism, 'off');
  assert.equal(doc.documentElement.getAttribute('data-ccp-wallpaper'), 'on');
  move(100);
  assert.equal(frames.size, 0);
  win.__ccpApplySettings(settings);
  move(100);
  assert.equal(frames.size, 1);
  win.__ccpRuntimeController.destroy();
  move(400);
  assert.equal(frames.size, 0);
  assert.equal(doc.getElementById('ccp-wallpaper-root'), null);
});
