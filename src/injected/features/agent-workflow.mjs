export function buildAgentWorkflowCss() {
  const timeline = 'html[data-ccp-enabled="1"][data-ccp-surface="codex"] [data-app-shell-active-page="true"] [data-app-action-timeline-scroll]';
  const activity = `${timeline} [data-turn-activity-window][data-open="true"]`;
  const progressText = `${activity} [data-history-message-id] [data-markdown-text-style="assistant-message"]`;
  const command = `${timeline} [data-turn-transcript] [class*="commandRow-"]`;
  const diff = `${timeline} [class~="group/turn-diff-header"]`;
  const markdown = `${timeline} [data-markdown-text-style]`;
  return `
${timeline} [data-turn-disclosure-button] {
  padding-inline: 7px;
  border-radius: 7px;
  box-shadow: inset 0 0 0 1px transparent;
}
${timeline} [data-turn-disclosure-button]:hover,
${timeline} [data-turn-disclosure-button][aria-expanded="true"] {
  background: var(--ccp-pill-bg);
  box-shadow: inset 0 0 0 1px var(--ccp-border);
}
${progressText} {
  box-sizing: border-box;
  inline-size: fit-content;
  max-inline-size: 100%;
  align-self: flex-start;
  padding: 5px 10px;
  border-radius: 10px;
  background: color-mix(in oklab, var(--ccp-panel-bg) 48%, transparent);
  box-shadow: inset 0 0 0 1px var(--ccp-border);
  overflow-wrap: anywhere;
}
${progressText} > :first-child { margin-block-start: 0; }
${progressText} > :last-child { margin-block-end: 0; }
${activity} > [data-history-section][data-open="true"] {
  padding-inline: 9px;
}
${command} [class~="group/activity-header"] {
  padding: 3px 7px;
  border-radius: 7px;
  background: var(--ccp-pill-bg);
  box-shadow: inset 0 0 0 1px var(--ccp-border);
}
${command} [class~="group/activity-header"]:is(:hover, :focus-within) {
  box-shadow: inset 0 0 0 1px var(--ccp-border-strong);
}
${command} pre {
  max-inline-size: 100%;
  overflow-x: auto;
  padding: 8px 10px;
  border-radius: 7px;
  background: var(--ccp-panel-bg);
  box-shadow: inset 0 0 0 1px var(--ccp-border);
  scrollbar-width: thin;
}
${diff} {
  background: color-mix(in srgb, var(--ccp-pill-bg) 76%, transparent);
}
${diff}:is(:hover, :focus-within),
${timeline} [data-state="open"] > * > [class~="group/turn-diff-header"] {
  background: var(--ccp-accent-soft);
}
${timeline} :where(div):has(> [class~="group/turn-diff-header"]) {
  box-shadow: inset 0 0 0 1px var(--ccp-border);
}
${diff} [data-thread-find-skip] {
  font-variant-numeric: tabular-nums;
}
${markdown} :where(div):has(> table:only-child),
${markdown} > table {
  max-inline-size: 100%;
  overflow-x: auto;
  overscroll-behavior-inline: contain;
  border-radius: 8px;
  scrollbar-width: thin;
  scrollbar-color: var(--ccp-border-strong) transparent;
}
${markdown} :where(div):has(> table:only-child) {
  box-shadow: inset 0 0 0 1px var(--ccp-border);
}
${markdown} > table {
  display: block;
}

.ccp-outline-actions .ccp-icon-btn[hidden],
.ccp-outline-rail[hidden] { display: none; }
.ccp-outline-section-label {
  color: var(--ccp-fg-muted);
  padding: 5px 8px 0;
  font-size: 11px;
  font-weight: 600;
}
.ccp-outline-item[data-level="2"] { padding-inline-start: 15px; }
.ccp-outline-item[data-level="3"] { padding-inline-start: 22px; }
.ccp-outline-item[data-kind="file"] .ccp-outline-text {
  font-family: var(--ccp-mono);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ccp-outline-tick[data-kind="file"] { background: var(--ccp-accent); }
.ccp-outline-item:focus-visible,
.ccp-outline-tick:focus-visible,
.ccp-outline-actions .ccp-icon-btn:focus-visible,
.ccp-outline-drawer .ccp-outline-search:focus-visible {
  outline: 2px solid var(--ccp-accent);
  outline-offset: 2px;
}
`;
}
