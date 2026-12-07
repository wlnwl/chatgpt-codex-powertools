export function createSummaryCardController({ doc, dom }) {
  const cardSelector = '[data-summary-panel-variant="summary"]';
  const toggleSelector = 'button[data-thread-summary-panel-toggle]';
  const headingSelector = '.ccp-summary-heading[data-ccp-ui="1"]';
  const labelSelector = '.ccp-summary-label[data-ccp-ui="1"]';
  const verificationSelector = '.ccp-summary-validation[data-ccp-ui="1"]';
  const renderedVerification = new WeakMap();
  let enabled = false;

  function renderVerification(section, rows) {
    const signature = JSON.stringify(rows);
    if (renderedVerification.get(section) === signature) return;
    renderedVerification.set(section, signature);
    dom.clearNode(section);
    section.appendChild(dom.el('h3', {}, '验证结果'));
    if (!rows.length) {
      section.appendChild(dom.el('p', { className: 'ccp-summary-validation-empty' }, '当前回复未记录验证结果。'));
      return;
    }
    section.appendChild(dom.el('ul', {}, rows.map(({ label, value, tone }) =>
      dom.el('li', { dataset: { tone } }, [dom.el('span', {}, label), dom.el('p', {}, value)])
    )));
  }

  function refresh() {
    if (!enabled) return;

    for (const button of doc.querySelectorAll(toggleSelector)) {
      if (button.querySelector(':scope > ' + labelSelector)) continue;
      button.appendChild(dom.el('span', {
        className: 'ccp-summary-label', dataset: { ccpUi: '1' }, 'aria-hidden': 'true',
      }, '任务总结'));
    }

    const scope = resolveActivePage(doc) || resolveActiveComposer(doc)?.closest('[data-app-action-timeline-scroll]');
    let rows;
    for (const card of doc.querySelectorAll(cardSelector)) {
      const content = card.querySelector('section[role="presentation"]')?.parentElement;
      let verification = card.querySelector(verificationSelector);
      if (!content || card.closest('[hidden], [inert], [aria-hidden="true"], [data-app-shell-active-page="false"]') ||
          (typeof card.checkVisibility === 'function' && !card.checkVisibility({ visibilityProperty: true }))) {
        verification?.remove();
        continue;
      }
      if (!card.querySelector(':scope > ' + headingSelector)) {
        const heading = dom.el('h2', {
          className: 'ccp-summary-heading', dataset: { ccpUi: '1' },
        }, '任务总结');
        card.insertBefore(heading, card.firstChild);
      }
      if (!verification) {
        verification = dom.el('section', {
          className: 'ccp-summary-validation', dataset: { ccpUi: '1' }, 'aria-label': '验证结果',
        });
        content.appendChild(verification);
      }
      rows ??= scope ? collectWalkthroughValidation(scope) : [];
      renderVerification(verification, rows);
    }
  }

  function destroy() {
    enabled = false;
    for (const element of doc.querySelectorAll([headingSelector, labelSelector, verificationSelector].join(', '))) {
      element.remove();
    }
  }

  function apply(settings, surface) {
    if (settings?.enabled && surface === 'codex') {
      enabled = true;
      refresh();
    } else if (enabled) destroy();
  }

  return { apply, refresh, destroy };
}
