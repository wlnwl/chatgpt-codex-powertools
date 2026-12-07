const WALKTHROUGH_VALIDATION_TURN = '[data-virtualized-turn]';
const WALKTHROUGH_VALIDATION_HIDDEN = '[data-app-shell-active-page="false"], [data-ccp-ui="1"], [hidden], [inert], [aria-hidden="true"]';
const WALKTHROUGH_CHECK_COMMAND = /(?:^|[;&|]\s*|\b(?:-command|-c)\s+["']?)(?:(?:npm|pnpm|yarn|bun)(?:\.cmd)?\s+(?:run\s+)?(?:test|build|lint|typecheck|check|verify)\b|(?:cargo|dotnet)\s+(?:test|build|check|clippy)\b|go\s+(?:test|vet|build)\b|node(?:\.exe)?\s+--(?:test|check)\b|python(?:3|\.exe)?\s+-m\s+(?:pytest|unittest|compileall)\b|(?:npx\s+(?:--yes\s+|-y\s+)?)?(?:pytest|vitest|jest|eslint|tsc|ruff|playwright\s+test)\b)/i;
const WALKTHROUGH_CHECK_HEADING = /^(?:验证(?:与测试|结果|情况|步骤)?|测试(?:与验证|结果|情况)?|回归测试|检查结果|构建检查|verification(?: (?:results|checks))?|validation(?: results)?|(?:tests?|checks?)(?: results)?|testing|build checks?)\s*[:：]?\s*$/i;
const WALKTHROUGH_CHECK_REPORT = /^(?:(?:已验证|经验证|经测试|实测|复测|验证通过|测试通过|检查通过)|(?:验证结果|测试结果|检查结果|回归测试|构建验证)\s*[:：]|\b(?:verified|validated|verification results|test results|checks passed)\b|(?=.*(?:通过|失败|跳过|\bpassed\b|\bfailed\b|\bskipped\b))(?:(?:全部|全套|全量|总计)?\s*\d+\s*(?:项|个|条)\s*(?:测试|检查|\bchecks?\b)|(?:npm|pnpm|yarn|bun|cargo|go|dotnet)\s+(?:run\s+)?(?:test|lint|build|check)\b|\d+\s+(?:tests?|checks?)\b))/i;
const WALKTHROUGH_VALIDATION_MAX_ROWS = 4;

function walkthroughValidationText(node) {
  return (node?.textContent || '').replace(/\s+/g, ' ').trim();
}

function walkthroughValidationOutput(text) {
  return text.length > 220 ? text.slice(0, 219) + '…' : text;
}

function walkthroughValidationVisible(node) {
  return node && !node.closest(WALKTHROUGH_VALIDATION_HIDDEN) &&
    (typeof node.checkVisibility !== 'function' || node.checkVisibility({ visibilityProperty: true }));
}

export function collectWalkthroughValidation(scope) {
  if (!scope || scope.closest?.(WALKTHROUGH_VALIDATION_HIDDEN)) return [];
  const activePage = scope.matches?.('[data-app-shell-active-page="true"]') ? scope :
    scope.querySelector('[data-app-shell-active-page="true"]') || scope;
  const timeline = activePage.querySelector('[data-app-action-timeline-scroll]') || activePage;
  const turn = scope.closest?.(WALKTHROUGH_VALIDATION_TURN) ||
    [...timeline.querySelectorAll(WALKTHROUGH_VALIDATION_TURN)].at(-1);
  if (!walkthroughValidationVisible(turn)) return [];

  const rows = [];
  const seen = new Set();
  for (const body of [...turn.querySelectorAll('[data-testid="exec-shell-body"]')].reverse()) {
    if (!walkthroughValidationVisible(body)) continue;
    // The native footer is separate from stdout and contains the process exit state.
    const footer = body.querySelector('div[class~="px-2.5"][class~="pt-0.5"][class~="pb-1"] > span.ms-auto');
    if (!walkthroughValidationVisible(footer)) continue;
    const status = walkthroughValidationText(footer);
    const match = status.match(/^(?:Exit code|退出码|退出代码)\s*[:：]?\s*(-?\d+)$/i);
    const exitCode = /^(?:Success|成功)$/i.test(status) ? 0 : match ? Number(match[1]) : null;
    if (exitCode === null) continue;
    const raw = body.querySelector('[class~="group/command"] > div');
    const header = body.closest('[class*="commandRow-"]')?.querySelector(
      '[class~="group/activity-header"] [data-activity-text-slot], [class~="group/activity-header"] .truncate'
    );
    const commandNode = walkthroughValidationVisible(raw) ? raw : walkthroughValidationVisible(header) ? header : null;
    const command = walkthroughValidationText(commandNode)
      .replace(/^(?:\$\s*|Ran\s+|已运行\s*)/i, '');
    if (!WALKTHROUGH_CHECK_COMMAND.test(command) || seen.has(command)) continue;
    seen.add(command);
    rows.push({ label: '验证命令', value: walkthroughValidationOutput(command) + ' · 退出码 ' + exitCode, tone: exitCode === 0 ? 'success' : 'danger' });
    if (rows.length === WALKTHROUGH_VALIDATION_MAX_ROWS) return rows;
  }

  const reply = [...turn.querySelectorAll(
    ':is([data-final-response], [data-local-conversation-final-assistant], [data-turn-response="answer"]) [data-markdown-text-style="assistant-message"]'
  )].findLast(node => walkthroughValidationVisible(node) && !node.closest('[data-turn-activity-window], [data-history-section]'));
  if (!reply) return rows;
  let checkHeading = 0;
  for (const node of reply.querySelectorAll('h1, h2, h3, h4, h5, h6, p, li')) {
    if (!walkthroughValidationVisible(node) || node.closest('blockquote, pre, [data-turn-activity-window]')) continue;
    const text = walkthroughValidationText(node);
    const level = Number(node.tagName.slice(1));
    if (level) {
      if (WALKTHROUGH_CHECK_HEADING.test(text)) checkHeading = level;
      else if (level <= checkHeading) checkHeading = 0;
      continue;
    }
    if ((node.tagName === 'P' && node.closest('li')) || !text || seen.has(text)) continue;
    if (checkHeading || WALKTHROUGH_CHECK_REPORT.test(text)) {
      seen.add(text);
      rows.push({ label: '回复中的验证', value: walkthroughValidationOutput(text), tone: 'neutral' });
      if (rows.length === WALKTHROUGH_VALIDATION_MAX_ROWS) break;
    }
  }
  return rows;
}
