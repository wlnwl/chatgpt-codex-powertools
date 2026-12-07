export function detectCodeLanguage(block) {
  const codeEl = block.querySelector('code') || block;
  const cls = String(codeEl?.className || '');
  const langMatch = cls.match(/\blanguage-([a-zA-Z0-9_+-]+)/);
  if (langMatch) return langMatch[1];
  const dataLang = codeEl?.getAttribute?.('data-language') || block.getAttribute?.('data-language');
  if (dataLang) return dataLang;
  return 'code';
}

export function countCodeLines(block) {
  const codeEl = block.querySelector('pre code') || block.querySelector('pre') || block.querySelector('code') || block;
  const text = String(codeEl?.textContent || '').replace(/\n$/, '');
  if (!text) return 0;
  return text.split('\n').length;
}

export function createCodeDiffController({ doc, dom }) {
  let enabled = false;
  let collapseLines = 18;

  function enhanceCodeBlocks() {
    if (!enabled) return;
    const candidates = doc.querySelectorAll('[data-markdown-copy="code-block"], [class*="CodeBlock--"], pre');

    for (let i = 0; i < candidates.length; i++) {
      const el = candidates[i];
      if (!el || el.closest?.('[data-ccp-ui="1"]')) continue;

      // Avoid double-enhancing a <pre> inside a dedicated CodeBlock wrapper
      if (el.tagName === 'PRE' && el.parentElement?.closest?.('[data-markdown-copy="code-block"], [class*="CodeBlock--"]')) {
        continue;
      }

      const lines = countCodeLines(el);
      if (lines < collapseLines) continue;

      let container = el;
      if (el.tagName === 'PRE') {
        if (el.parentElement?.classList?.contains('ccp-code-wrap')) {
          container = el.parentElement;
        } else if (el.parentElement) {
          const wrap = dom.el('div', { className: 'ccp-code-wrap' });
          el.parentElement.insertBefore(wrap, el);
          wrap.appendChild(el);
          container = wrap;
        }
      }

      let bar = container.querySelector(':scope > .ccp-code-bar');
      if (!bar) {
        const lang = detectCodeLanguage(container);
        const toggleBtn = dom.el('button', {
          type: 'button',
          className: 'ccp-code-toggle',
          onClick: () => {
            const nextCollapsed = !container.classList.contains('ccp-code-collapsed');
            container.classList.toggle('ccp-code-collapsed', nextCollapsed);
            container.dataset.ccpUserToggled = nextCollapsed ? 'collapse' : 'expand';
            toggleBtn.textContent = nextCollapsed ? `展开全文 (${lines} 行)` : '收起代码';
          },
        });
        bar = dom.el('div', { className: 'ccp-code-bar', dataset: { ccpUi: '1' } }, [
          dom.el('div', { className: 'ccp-code-meta' }, [
            dom.el('span', { className: 'ccp-code-badge' }, lang),
            dom.el('span', {}, `${lines} 行`),
          ]),
          toggleBtn,
        ]);
        container.insertBefore(bar, container.firstChild);

        // Collapse long blocks initially unless user already opened it
        if (!container.dataset.ccpUserToggled) {
          container.classList.add('ccp-code-collapsed');
          toggleBtn.textContent = `展开全文 (${lines} 行)`;
        }
      }
    }
  }

  function apply(settings) {
    enabled = Boolean(settings?.enabled && settings?.codeEnhancerEnabled);
    collapseLines = Number(settings?.codeCollapseLines) || 18;
    const html = doc.documentElement;
    if (html) html.setAttribute('data-ccp-code-enh', enabled ? '1' : '0');
    if (!enabled) {
      destroy();
      return;
    }
    enhanceCodeBlocks();
  }

  function refresh() {
    if (enabled) enhanceCodeBlocks();
  }

  function destroy() {
    const html = doc.documentElement;
    if (html) html.removeAttribute('data-ccp-code-enh');
    const bars = doc.querySelectorAll('.ccp-code-bar');
    for (let i = 0; i < bars.length; i++) {
      const parent = bars[i].parentElement;
      if (parent) parent.classList.remove('ccp-code-collapsed');
      bars[i].remove();
    }
  }

  return { apply, refresh, destroy };
}
