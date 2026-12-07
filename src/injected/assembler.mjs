import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPetArtCss } from '../pet-art.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const MODULE_ORDER = [
  'dom-utils.mjs',
  'woodfish-palettes.mjs',
  'prism-css.mjs',
  'pet-selection.mjs',
  'features/wallpaper-video-store.mjs',
  'features/wallpaper.mjs',
  'features/agent-workflow.mjs',
  'features/walkthrough-validation.mjs',
  'features/summary-card.mjs',
  'features/outline.mjs',
  'features/code-diff.mjs',
  'features/sidebar-composer.mjs',
  'features/composer-usage.mjs',
  'features/woodfish-shell.mjs',
  'features/woodfish-composer.mjs',
  'features/woodfish-stream.mjs',
  'features/settings-panel.mjs',
  'runtime.mjs',
];

function stripExports(source) {
  return String(source || '').replace(/^export\s+(?=(?:async\s+)?function|const|let|class)/gm, '');
}

export function assembleInjectedScript(initialSettings = {}, { mode = 'cdp', embeddedChatgpt = false } = {}) {
  const chunks = MODULE_ORDER.map((relPath) => {
    const absPath = join(__dirname, relPath);
    const code = readFileSync(absPath, 'utf8');
    return `// --- ${relPath} ---\n${stripExports(code)}`;
  });

  const payload = {
    initialSettings,
    mode,
    embeddedChatgpt,
    petArtCss: buildPetArtCss(),
  };
  payload.revision = createHash('sha256').update(chunks.join('\n')).update(payload.petArtCss).digest('hex').slice(0, 16);

  return `(() => {
  'use strict';
  ${chunks.join('\n\n')}
  try {
    const cfg = ${JSON.stringify(payload)};
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      bootPowertools({
        win: window,
        doc: document,
        initialSettings: cfg.initialSettings,
        petArtCss: cfg.petArtCss,
        revision: cfg.revision,
        mode: cfg.mode,
        embeddedChatgpt: cfg.embeddedChatgpt,
      });
    }
  } catch (err) {
    if (typeof console !== 'undefined' && console.warn) {
      console.warn('[ccp] boot failed:', err);
    }
  }
})();
`;
}
