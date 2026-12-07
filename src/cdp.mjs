import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Determine whether a CDP target belongs to Codex Desktop UI or ChatGPT Web UI.
 * Excludes devtools, extension service workers, chrome internals, and blank helpers.
 */
export function isTargetSupported(target) {
  if (!target || !target.webSocketDebuggerUrl) return false;
  const type = String(target.type || '').toLowerCase();
  if (type !== 'page' && type !== 'webview' && type !== 'iframe') return false;

  const url = String(target.url || '').trim();
  if (!url) return false;
  const low = url.toLowerCase();

  if (
    low.startsWith('devtools://') ||
    low.startsWith('chrome://') ||
    low.startsWith('chrome-extension://') ||
    low.startsWith('edge://') ||
    low.startsWith('data:') ||
    low.startsWith('blob:') ||
    low.startsWith('about:')
  ) {
    return false;
  }

  // Codex Desktop Electron renderer shell
  if (low.startsWith('app://-/')) {
    return true;
  }

  // Embedded ChatGPT webview or ChatGPT Web page
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'chatgpt.com' ||
      host.endsWith('.chatgpt.com') ||
      host === 'chat.openai.com' ||
      host === 'chatgpt.site' ||
      host === 'chatgpt-team.site'
    ) {
      return true;
    }
  } catch {
    return false;
  }

  return false;
}

export function classifyTargetKind(url) {
  const low = String(url || '').toLowerCase();
  if (low.startsWith('app://-/')) return 'codex';
  return 'chatgpt';
}

export function isEmbeddedChatgptTarget(target) {
  if (target?.type !== 'webview') return false;
  try {
    const { protocol, hostname } = new URL(target.url);
    return protocol === 'https:' && (hostname === 'chatgpt.com' || hostname.endsWith('.chatgpt.com'));
  } catch {
    return false;
  }
}

export function parseDevToolsActivePort(content) {
  const lines = String(content || '').trim().split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return null;
  const port = Number(lines[0]);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  const wsPath = lines[1] && lines[1].startsWith('/') ? lines[1] : null;
  return {
    port,
    wsPath,
    browserWsUrl: wsPath ? `ws://127.0.0.1:${port}${wsPath}` : null,
  };
}

/**
 * Locate candidate DevToolsActivePort files across Store MSIX LocalCache and native AppData.
 */
export function findDevToolsPortFiles(env = process.env) {
  const candidates = [];
  const localAppData = env.LOCALAPPDATA || '';
  const appData = env.APPDATA || '';
  const customUserData = env.CODEX_ELECTRON_USER_DATA_PATH || '';

  if (customUserData) {
    candidates.push(join(customUserData, 'web', 'Codex', 'DevToolsActivePort'));
    candidates.push(join(customUserData, 'DevToolsActivePort'));
  }

  if (appData) {
    candidates.push(join(appData, 'Codex', 'web', 'Codex', 'DevToolsActivePort'));
  }

  if (localAppData) {
    const packagesDir = join(localAppData, 'Packages');
    if (existsSync(packagesDir)) {
      try {
        for (const entry of readdirSync(packagesDir)) {
          if (/^OpenAI\.Codex_/i.test(entry)) {
            candidates.push(join(packagesDir, entry, 'LocalCache', 'Roaming', 'Codex', 'web', 'Codex', 'DevToolsActivePort'));
          }
        }
      } catch {}
    }
  }

  const seen = new Set();
  const existing = [];
  for (const filePath of candidates) {
    if (seen.has(filePath)) continue;
    seen.add(filePath);
    if (existsSync(filePath)) existing.push(filePath);
  }
  return existing;
}

export async function probeHttpPort(port, timeoutMs = 1200) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/json/version`, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    const version = await res.json();
    const targetsRes = await fetch(`http://127.0.0.1:${port}/json/list`, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    const targets = targetsRes.ok ? await targetsRes.json() : [];
    return {
      port,
      version,
      browserWsUrl: version?.webSocketDebuggerUrl || `ws://127.0.0.1:${port}`,
      targets: Array.isArray(targets) ? targets : [],
    };
  } catch {
    return null;
  }
}

export async function discoverCdpEndpoints({ preferredPorts = [], env = process.env } = {}) {
  const discoveredPorts = new Set();
  const sources = [];

  for (const filePath of findDevToolsPortFiles(env)) {
    try {
      const parsed = parseDevToolsActivePort(readFileSync(filePath, 'utf8'));
      if (parsed && !discoveredPorts.has(parsed.port)) {
        discoveredPorts.add(parsed.port);
        sources.push({ source: 'DevToolsActivePort', filePath, port: parsed.port });
      }
    } catch {}
  }

  for (const p of preferredPorts) {
    const n = Number(p);
    if (Number.isInteger(n) && n >= 1 && n <= 65535 && !discoveredPorts.has(n)) {
      discoveredPorts.add(n);
      sources.push({ source: 'configuredPort', port: n });
    }
  }

  const endpoints = [];
  for (const port of discoveredPorts) {
    const info = await probeHttpPort(port);
    if (info) {
      const meta = sources.find((s) => s.port === port);
      endpoints.push({ ...info, ...meta });
    }
  }
  return endpoints;
}

export class CdpClient {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    this.closed = false;
    this.onClose = null;

    ws.addEventListener('message', (evt) => {
      let msg;
      try {
        msg = JSON.parse(evt.data);
      } catch {
        return;
      }
      if (msg.method) {
        const list = this.listeners.get(msg.method);
        if (list) {
          for (const cb of list) {
            try { cb(msg.params, msg.sessionId || null); } catch {}
          }
        }
        return;
      }
      if (msg.id && this.pending.has(msg.id)) {
        const entry = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        clearTimeout(entry.timer);
        if (msg.error) entry.reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else entry.resolve(msg.result);
      }
    });

    const handleClose = (reason) => {
      if (this.closed) return;
      this.closed = true;
      for (const entry of this.pending.values()) {
        clearTimeout(entry.timer);
        entry.reject(new Error(reason));
      }
      this.pending.clear();
      if (typeof this.onClose === 'function') {
        try { this.onClose(); } catch {}
      }
    };

    ws.addEventListener('close', () => handleClose('CDP socket closed'));
    ws.addEventListener('error', () => handleClose('CDP socket error'));
  }

  static connect(wsUrl, timeoutMs = 3000) {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(wsUrl);
      const timer = setTimeout(() => {
        try { ws.close(); } catch {}
        reject(new Error('CDP connect timeout'));
      }, timeoutMs);
      if (typeof timer.unref === 'function') timer.unref();

      ws.addEventListener('open', () => {
        clearTimeout(timer);
        resolve(new CdpClient(ws));
      }, { once: true });

      ws.addEventListener('error', () => {
        clearTimeout(timer);
        reject(new Error('CDP connect failed'));
      }, { once: true });
    });
  }

  on(method, cb) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(cb);
  }

  send(method, params = {}, sessionId = null, timeoutMs = 5000) {
    if (this.closed) return Promise.reject(new Error('CDP client closed'));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP ${method} timeout`));
      }, timeoutMs);
      if (typeof timer.unref === 'function') timer.unref();
      this.pending.set(id, { resolve, reject, timer });
      try {
        const msg = sessionId ? { id, method, params, sessionId } : { id, method, params };
        this.ws.send(JSON.stringify(msg));
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(err);
      }
    });
  }

  async evaluate(expression, sessionId = null, awaitPromise = false) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise,
    }, sessionId);
    if (res?.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'CDP evaluate error');
    }
    return res?.result?.value;
  }

  close() {
    if (!this.closed) {
      try { this.ws.close(); } catch {}
    }
  }
}
