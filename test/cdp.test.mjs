import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyTargetKind,
  isEmbeddedChatgptTarget,
  isTargetSupported,
  parseDevToolsActivePort,
} from '../src/cdp.mjs';
import { hasDebugFlag } from '../src/launcher.mjs';

test('isTargetSupported accepts Codex desktop and ChatGPT targets only', () => {
  assert.equal(
    isTargetSupported({ type: 'page', url: 'app://-/index.html', webSocketDebuggerUrl: 'ws://127.0.0.1:9222/x' }),
    true
  );
  assert.equal(
    isTargetSupported({ type: 'webview', url: 'https://chatgpt.com/c/abc', webSocketDebuggerUrl: 'ws://127.0.0.1:9222/y' }),
    true
  );
  assert.equal(
    isTargetSupported({ type: 'page', url: 'https://chat.openai.com/', webSocketDebuggerUrl: 'ws://127.0.0.1:9222/z' }),
    true
  );

  assert.equal(
    isTargetSupported({ type: 'page', url: 'devtools://devtools/bundled/inspector.html', webSocketDebuggerUrl: 'ws://1' }),
    false
  );
  assert.equal(
    isTargetSupported({ type: 'page', url: 'chrome-extension://abcdef/popup.html', webSocketDebuggerUrl: 'ws://1' }),
    false
  );
  assert.equal(
    isTargetSupported({ type: 'page', url: 'https://example.com', webSocketDebuggerUrl: 'ws://1' }),
    false
  );
  assert.equal(
    isTargetSupported({ type: 'service_worker', url: 'https://chatgpt.com/sw.js', webSocketDebuggerUrl: 'ws://1' }),
    false
  );
});

test('classifyTargetKind identifies codex vs chatgpt cleanly', () => {
  assert.equal(classifyTargetKind('app://-/index.html'), 'codex');
  assert.equal(classifyTargetKind('https://chatgpt.com/'), 'chatgpt');
});

test('embedded motion is scoped to the official ChatGPT webview', () => {
  assert.equal(isEmbeddedChatgptTarget({ type: 'webview', url: 'https://chatgpt.com/c/example' }), true);
  assert.equal(isEmbeddedChatgptTarget({ type: 'page', url: 'https://chatgpt.com/c/example' }), false);
  assert.equal(isEmbeddedChatgptTarget({ type: 'webview', url: 'https://chatgpt.com:@chatgpt.site/' }), false);
  assert.equal(isEmbeddedChatgptTarget({ type: 'webview', url: 'http://chatgpt.com/' }), false);
});

test('parseDevToolsActivePort parses port and browser WS path', () => {
  const parsed = parseDevToolsActivePort('7660\n/devtools/browser/2feaf83f-8da3\n');
  assert.deepEqual(parsed, {
    port: 7660,
    wsPath: '/devtools/browser/2feaf83f-8da3',
    browserWsUrl: 'ws://127.0.0.1:7660/devtools/browser/2feaf83f-8da3',
  });
  assert.equal(parseDevToolsActivePort('bad-port'), null);
});

test('hasDebugFlag detects remote debugging command line argument', () => {
  assert.equal(hasDebugFlag('"ChatGPT.exe" --remote-debugging-port=0'), true);
  assert.equal(hasDebugFlag('"ChatGPT.exe" --remote-debugging-port 9222'), true);
  assert.equal(hasDebugFlag('"ChatGPT.exe"'), false);
});
