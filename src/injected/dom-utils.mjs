export function resolveActivePage(doc) {
  return doc.querySelector('[data-app-shell-active-page="true"]');
}

export function resolveComposerEditor(root) {
  return root?.querySelector('[data-codex-composer][contenteditable="true"], .ProseMirror[contenteditable="true"]') ||
    root?.querySelector('#prompt-textarea, textarea');
}

export function resolveActiveComposer(doc) {
  const scope = resolveActivePage(doc) || doc;
  function isVisibleComposer(root) {
    if (root.closest?.('[data-app-shell-active-page="false"], [hidden], [inert], [aria-hidden="true"]')) return false;
    const surface = root.querySelector('[data-composer-surface-variant]') || resolveComposerEditor(root) || root;
    return typeof surface.checkVisibility !== 'function' || surface.checkVisibility({ visibilityProperty: true });
  }
  return [...scope.querySelectorAll('[data-codex-composer-root]')].find(isVisibleComposer) ||
    [...scope.querySelectorAll('form:has(#prompt-textarea), form:has(.ProseMirror)')].find(isVisibleComposer) ||
    null;
}

export function createDomUtils(doc) {
  function isNode(x) {
    return x && typeof x === 'object' && typeof x.nodeType === 'number';
  }

  function appendChildren(parent, children) {
    if (children === null || children === undefined || children === false) return;
    if (Array.isArray(children)) {
      for (let i = 0; i < children.length; i++) appendChildren(parent, children[i]);
      return;
    }
    if (isNode(children)) {
      parent.appendChild(children);
    } else {
      parent.appendChild(doc.createTextNode(String(children)));
    }
  }

  function el(tag, attrs, children) {
    const node = doc.createElement(tag);
    if (attrs && typeof attrs === 'object') {
      const keys = Object.keys(attrs);
      for (let i = 0; i < keys.length; i++) {
        const key = keys[i];
        const val = attrs[key];
        if (val === null || val === undefined || val === false) continue;
        if (key === 'className') {
          node.className = String(val);
        } else if (key === 'style' && typeof val === 'object') {
          const sKeys = Object.keys(val);
          for (let j = 0; j < sKeys.length; j++) {
            node.style[sKeys[j]] = val[sKeys[j]];
          }
        } else if (key === 'dataset' && typeof val === 'object') {
          const dKeys = Object.keys(val);
          for (let j = 0; j < dKeys.length; j++) {
            if (val[dKeys[j]] !== undefined && val[dKeys[j]] !== null) {
              node.dataset[dKeys[j]] = String(val[dKeys[j]]);
            }
          }
        } else if (key.startsWith('on') && typeof val === 'function') {
          node.addEventListener(key.slice(2).toLowerCase(), val);
        } else if (key === 'checked' || key === 'disabled' || key === 'value' || key === 'type' || key === 'readOnly') {
          node[key] = val;
        } else if (val === true) {
          node.setAttribute(key, '');
        } else {
          node.setAttribute(key, String(val));
        }
      }
    }
    appendChildren(node, children);
    return node;
  }

  function clearNode(node) {
    if (!node) return;
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function applyStyleSheet(id, cssText) {
    let styleEl = doc.getElementById(id);
    if (!styleEl) {
      styleEl = doc.createElement('style');
      styleEl.id = id;
      styleEl.setAttribute('data-ccp-ui', '1');
      (doc.head || doc.documentElement).appendChild(styleEl);
    }
    try {
      if (styleEl.textContent !== cssText) styleEl.textContent = cssText;
      return true;
    } catch {
      try {
        if (typeof CSSStyleSheet === 'function' && Array.isArray(doc.adoptedStyleSheets)) {
          let sheet = doc.__ccpAdoptedSheets?.get(id);
          if (!sheet) {
            sheet = new CSSStyleSheet();
            doc.__ccpAdoptedSheets = doc.__ccpAdoptedSheets || new Map();
            doc.__ccpAdoptedSheets.set(id, sheet);
            doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet];
          }
          sheet.replaceSync(cssText);
          return true;
        }
      } catch {}
      return false;
    }
  }

  function detectSurface(win) {
    const href = String(win?.location?.href || '').toLowerCase();
    const root = doc.documentElement;
    if (href.startsWith('app://') || (root && root.hasAttribute('data-codex-window-type'))) {
      return 'codex';
    }
    return 'chatgpt';
  }

  function resolveEffectiveTheme(win, prefTheme) {
    if (prefTheme === 'dark' || prefTheme === 'light') return prefTheme;
    const root = doc.documentElement;
    if (root) {
      const dt = root.getAttribute('data-theme');
      if (dt === 'dark' || dt === 'light') return dt;
      if (root.classList?.contains('dark')) return 'dark';
      if (root.classList?.contains('light')) return 'light';
    }
    try {
      if (win?.matchMedia?.('(prefers-color-scheme: light)')?.matches) return 'light';
    } catch {}
    return 'dark';
  }

  return { el, clearNode, applyStyleSheet, detectSurface, resolveEffectiveTheme };
}
