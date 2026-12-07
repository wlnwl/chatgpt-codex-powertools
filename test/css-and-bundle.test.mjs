import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import packageMetadata from '../package.json' with { type: 'json' };
import { DEFAULT_SETTINGS, saveSettings } from '../src/config.mjs';
import { buildChromeExtension } from '../src/extension-builder.mjs';
import { assembleInjectedScript } from '../src/injected/assembler.mjs';
import { buildPrismCss } from '../src/injected/prism-css.mjs';

function checkBalancedBraces(css) {
  let depth = 0;
  let inComment = false;
  for (let i = 0; i < css.length; i++) {
    if (!inComment && css[i] === '/' && css[i + 1] === '*') {
      inComment = true; i++; continue;
    }
    if (inComment && css[i] === '*' && css[i + 1] === '/') {
      inComment = false; i++; continue;
    }
    if (inComment) continue;
    if (css[i] === '{') depth++;
    else if (css[i] === '}') {
      depth--;
      assert.ok(depth >= 0, `Unexpected closing brace at index ${i}`);
    }
  }
  assert.equal(depth, 0, 'CSS braces must balance to zero');
}

test('buildPrismCss outputs balanced CSS across themes, accents, and wallpaper states', () => {
  for (const effTheme of ['dark', 'light']) {
    for (const accent of ['prism', 'cobalt', 'iris', 'amber', 'mono']) {
      const css = buildPrismCss({
        ...DEFAULT_SETTINGS,
        accent,
        wallpaper: { enabled: true, dataUrl: 'data:image/png;base64,AA==', blur: 12, opacity: 0.3, dim: 0.4, fit: 'cover' },
      }, effTheme);
      assert.match(css, /--app-color-background-surface/);
      assert.match(css, /--main-surface-primary/);
      assert.match(css, /--thread-content-max-width/);
      assert.match(css, /#ccp-wallpaper-root/);
      checkBalancedBraces(css);
    }
  }
});

test('assembleInjectedScript produces syntactically valid JS without innerHTML sinks', () => {
  const script = assembleInjectedScript(DEFAULT_SETTINGS, { mode: 'cdp' });
  assert.ok(script.length > 5000);
  // Syntax check via Function constructor (parses without executing)
  assert.doesNotThrow(() => new Function(script));
  assert.equal(/\.innerHTML\s*=/.test(script), false);
  assert.equal(/\.outerHTML\s*=/.test(script), false);
  assert.equal(/document\.write\s*\(/.test(script), false);
});

test('buildChromeExtension emits valid MV3 manifest and content script', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ccp-ext-'));
  try {
    const settings = { ...DEFAULT_SETTINGS, snowDensity: 68 };
    const res = buildChromeExtension({ outDir: dir, settings });
    assert.ok(existsSync(join(dir, 'manifest.json')));
    assert.ok(existsSync(join(dir, 'content.js')));
    assert.ok(existsSync(join(dir, 'popup.html')));
    const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
    assert.equal(manifest.manifest_version, 3);
    assert.equal(manifest.version, packageMetadata.version);
    assert.ok(manifest.host_permissions.includes('https://chatgpt.com/*'));
    const content = readFileSync(join(dir, 'content.js'), 'utf8');
    assert.doesNotThrow(() => new Function(content));
    assert.equal(content, assembleInjectedScript(settings, { mode: 'extension' }));
    assert.equal(res.files.length, 4);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('buildChromeExtension does not embed the machine profile by default', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'ccp-ext-defaults-'));
  const originalHome = process.env.CCP_HOME;
  process.env.CCP_HOME = join(dir, 'profile');
  t.after(() => {
    if (originalHome === undefined) delete process.env.CCP_HOME;
    else process.env.CCP_HOME = originalHome;
    rmSync(dir, { recursive: true, force: true });
  });
  saveSettings({
    wallpaper: {
      enabled: true,
      name: 'ccp-test-local-wallpaper.png',
      dataUrl: 'data:image/png;base64,Y2NwLXRlc3Qtb25seQ==',
    },
    quickPrompts: [{ id: 'local-test', label: 'Local test', text: 'ccp-test-local-prompt' }],
  });

  const outDir = join(dir, 'extension');
  buildChromeExtension({ outDir });
  const content = readFileSync(join(outDir, 'content.js'), 'utf8');
  assert.equal(content, assembleInjectedScript(DEFAULT_SETTINGS, { mode: 'extension' }));
});
