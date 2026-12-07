import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import packageMetadata from '../package.json' with { type: 'json' };
import { DEFAULT_SETTINGS } from './config.mjs';
import { assembleInjectedScript } from './injected/assembler.mjs';

export function buildChromeExtension({ outDir, settings = DEFAULT_SETTINGS } = {}) {
  mkdirSync(outDir, { recursive: true });

  const extensionName = 'ChatGPT Powertools (unofficial)';
  const manifest = {
    manifest_version: 3,
    name: extensionName,
    version: packageMetadata.version,
    description: 'Themes, wallpapers, a conversation outline, and coding tools for ChatGPT on the web.',
    permissions: ['storage'],
    host_permissions: [
      'https://chatgpt.com/*',
      'https://*.chatgpt.com/*',
      'https://chat.openai.com/*',
    ],
    action: {
      default_title: extensionName,
      default_popup: 'popup.html',
    },
    content_scripts: [
      {
        matches: [
          'https://chatgpt.com/*',
          'https://*.chatgpt.com/*',
          'https://chat.openai.com/*',
        ],
        js: ['content.js'],
        run_at: 'document_idle',
      },
    ],
  };

  const contentScript = assembleInjectedScript(settings || DEFAULT_SETTINGS, { mode: 'extension' });

  const popupHtml = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>${extensionName}</title>
<style>
  :root { color-scheme: dark; }
  body {
    width: 300px; margin: 0; padding: 14px;
    background: #0B0B0E; color: #F2F2F5;
    font-family: 'Segoe UI Variable', 'PingFang SC', 'Microsoft YaHei UI', system-ui, sans-serif;
    font-size: 13px; line-height: 1.5;
  }
  .card {
    padding: 12px; border-radius: 10px;
    background: linear-gradient(172deg, rgba(255,255,255,0.06), rgba(16,18,26,0.9));
    border: 1px solid rgba(218,228,255,0.14);
  }
  .title { font-weight: 600; font-size: 14px; margin: 0 0 6px; color: #8AB4F8; }
  .hint { color: #A6ADBB; font-size: 12px; margin: 0 0 10px; }
  .row { display: flex; gap: 8px; flex-wrap: wrap; }
  button {
    flex: 1 1 auto; padding: 7px 10px; border-radius: 8px; cursor: pointer;
    border: 1px solid rgba(102,157,246,0.45);
    background: rgba(102,157,246,0.16); color: #F2F2F5; font-size: 12px; font-weight: 500;
  }
  button:hover { background: rgba(102,157,246,0.28); }
</style>
</head>
<body>
  <div class="card">
    <div class="title">${extensionName}</div>
    <p class="hint">在 ChatGPT 网页按 <strong>Alt+P</strong> 或点击设置宠物，即可打开外观与效率设置。</p>
    <div class="row">
      <button id="close-popup" type="button">关闭</button>
    </div>
  </div>
  <script src="popup.js"></script>
</body>
</html>
`;

  const popupJs = `'use strict';
document.getElementById('close-popup')?.addEventListener('click', () => {
  window.close();
});
`;

  writeFileSync(join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  writeFileSync(join(outDir, 'content.js'), contentScript, 'utf8');
  writeFileSync(join(outDir, 'popup.html'), popupHtml, 'utf8');
  writeFileSync(join(outDir, 'popup.js'), popupJs, 'utf8');

  return {
    outDir,
    files: ['manifest.json', 'content.js', 'popup.html', 'popup.js'].map((f) => join(outDir, f)),
  };
}
