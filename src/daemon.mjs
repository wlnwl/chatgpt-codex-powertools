import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  classifyTargetKind,
  CdpClient,
  discoverCdpEndpoints,
  isEmbeddedChatgptTarget,
  isTargetSupported,
  probeHttpPort,
} from './cdp.mjs';
import { DEFAULT_SETTINGS, loadSettings, resolveHomeDir, resolveSettingsPath, saveSettings } from './config.mjs';
import { assembleInjectedScript } from './injected/assembler.mjs';
import { createUsageReader } from './usage.mjs';

export function resolveDaemonLockPath(env = process.env) {
  return join(resolveHomeDir(env), 'daemon.lock.json');
}

export function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export function readActiveDaemonPid(lockPath = resolveDaemonLockPath()) {
  let lock;
  try {
    lock = JSON.parse(readFileSync(lockPath, 'utf8'));
  } catch {
    return null;
  }
  if (!isProcessAlive(lock?.pid)) return null;
  if (process.platform === 'win32' && Number.isFinite(lock.startedAt)) {
    // Windows can reuse a PID after an unclean shutdown. A newer process
    // could not have created the saved lock.
    try {
      const command = `$proc = Get-Process -Id ${lock.pid} -ErrorAction Stop; ([DateTimeOffset]$proc.StartTime).ToUnixTimeMilliseconds()`;
      const output = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 3000,
      }).trim();
      if (/^\d+$/.test(output) && Number(output) > lock.startedAt) return null;
    } catch {
      // Keep the live-PID result when Windows cannot read its start time.
    }
  }
  return lock.pid;
}

export function createCdpDaemon({
  env = process.env,
  preferredPorts = [9222, 19222, 19333],
  pollIntervalMs = 2500,
  logger = console,
} = {}) {
  const settingsPath = resolveSettingsPath(env);
  let currentSettings = loadSettings(settingsPath);
  const endpoints = new Map(); // port -> { port, client, sessions: Map<sessionId, meta>, attaching: Set<targetId> }
  let stopped = false;
  let timer = null;
  let scriptCache = null;
  let embeddedScriptCache = null;
  const readUsage = createUsageReader();

  function buildScript() {
    embeddedScriptCache = null;
    scriptCache = assembleInjectedScript(currentSettings, { mode: 'cdp' });
    return scriptCache;
  }

  function updateScriptCache() {
    currentSettings = loadSettings(settingsPath);
    return buildScript();
  }

  function getAttachedSummary() {
    const attached = [];
    for (const [port, ep] of endpoints.entries()) {
      for (const [sessionId, meta] of ep.sessions.entries()) {
        attached.push({ port, sessionId, ...meta });
      }
    }
    return attached;
  }

  async function broadcastSettings(nextSettings) {
    const payloadJson = JSON.stringify(nextSettings);
    const expr = `typeof window.__ccpApplySettings === 'function' && window.__ccpApplySettings(${payloadJson});`;
    const tasks = [];

    for (const ep of endpoints.values()) {
      if (ep.client.closed) continue;
      for (const sessionId of ep.sessions.keys()) {
        tasks.push(ep.client.evaluate(expr, sessionId).catch(() => {}));
      }
    }
    await Promise.all(tasks);
  }

  async function handleRpcCall(client, sessionId, payloadStr, contextId, target) {
    let msg;
    try {
      msg = JSON.parse(String(payloadStr || '{}'));
    } catch {
      return;
    }
    const { reqId, method, params } = msg || {};
    if (!reqId) return;

    let reply;
    try {
      if (method === 'getComposerUsage') {
        // Usage belongs to the local desktop renderer. Webviews and embedded
        // frames share the legacy UI binding but have no access to this data.
        if (target?.kind !== 'codex' || !Number.isInteger(contextId)) return;
        const check = await client.send('Runtime.evaluate', {
          expression: "window === window.top && location.protocol === 'app:' && location.hostname === '-'",
          contextId, returnByValue: true,
        }, sessionId);
        if (check.result?.value !== true) return;
        reply = { ok: true, data: await readUsage(params?.threadId, params?.visibleStarts, true) };
      } else if (method === 'getSettings') {
        currentSettings = loadSettings(settingsPath);
        reply = { ok: true, data: currentSettings };
      } else if (method === 'saveSettings') {
        currentSettings = saveSettings(params || {}, settingsPath);
        buildScript();
        await broadcastSettings(currentSettings);
        reply = { ok: true, data: currentSettings };
      } else if (method === 'resetSettings') {
        currentSettings = saveSettings(DEFAULT_SETTINGS, settingsPath);
        buildScript();
        await broadcastSettings(currentSettings);
        reply = { ok: true, data: currentSettings };
      } else if (method === 'getStatus') {
        reply = {
          ok: true,
          data: {
            pid: process.pid,
            settingsPath,
            targets: getAttachedSummary(),
          },
        };
      } else {
        reply = { ok: false, error: `Unknown RPC method: ${method}` };
      }
    } catch (err) {
      reply = { ok: false, error: err?.message || String(err) };
    }

    if (!client.closed) {
      const expr = `typeof window.__ccpOnHostReply === 'function' && window.__ccpOnHostReply(${JSON.stringify(reqId)}, ${JSON.stringify(reply)});`;
      if (Number.isInteger(contextId)) {
        client.send('Runtime.evaluate', { expression: expr, contextId }, sessionId).catch(() => {});
      } else {
        client.evaluate(expr, sessionId).catch(() => {});
      }
    }
  }

  async function injectIntoSession(client, sessionId, targetInfo, state) {
    const script = scriptCache || updateScriptCache();
    const expr = isEmbeddedChatgptTarget(targetInfo)
      ? (embeddedScriptCache ??= assembleInjectedScript(currentSettings, { mode: 'cdp', embeddedChatgpt: true }))
      : script;
    const meta = state?.sessions.get(sessionId);
    try {
      await client.send('Page.enable', {}, sessionId).catch(() => {});
      await client.send('Runtime.enable', {}, sessionId);
      await client.send('Runtime.addBinding', { name: '__ccpHostRpc' }, sessionId).catch(() => {});
      if (!meta?.newDocInstalled) {
        await client.send('Page.addScriptToEvaluateOnNewDocument', { source: expr }, sessionId).catch(() => {});
        if (meta) meta.newDocInstalled = true;
      }
      await client.evaluate(expr, sessionId);
      logger.info?.(`[ccp] injected ${classifyTargetKind(targetInfo.url)} target: ${targetInfo.url}`);
    } catch (err) {
      logger.warn?.(`[ccp] inject failed (${targetInfo.url}): ${err?.message || err}`);
    }
  }

  function hasTargetSession(state, targetId) {
    for (const meta of state.sessions.values()) {
      if (meta.targetId === targetId) return true;
    }
    return false;
  }

  async function ensureTargetAttached(state, ti) {
    if (!ti || state.client.closed) return;
    const targetId = ti.targetId || ti.id;
    if (!targetId) return;
    if (!isTargetSupported({ ...ti, webSocketDebuggerUrl: 'ok' })) return;
    if (hasTargetSession(state, targetId) || state.attaching.has(targetId)) return;

    state.attaching.add(targetId);
    try {
      const attached = await state.client.send('Target.attachToTarget', { targetId, flatten: true }).catch(() => null);
      if (attached?.sessionId && !hasTargetSession(state, targetId)) {
        state.sessions.set(attached.sessionId, {
          targetId,
          url: ti.url,
          title: ti.title || '',
          kind: classifyTargetKind(ti.url),
          newDocInstalled: false,
        });
        await injectIntoSession(state.client, attached.sessionId, ti, state);
      }
    } finally {
      state.attaching.delete(targetId);
    }
  }

  async function syncEndpointTargets(state, httpTargets = []) {
    if (!state || state.client.closed) return;
    const res = await state.client.send('Target.getTargets').catch(() => null);
    const infos = Array.isArray(res?.targetInfos) && res.targetInfos.length > 0 ? res.targetInfos : httpTargets;
    for (const ti of infos) {
      if (stopped) break;
      await ensureTargetAttached(state, ti);
    }
  }

  async function attachEndpoint(epInfo) {
    if (endpoints.has(epInfo.port)) {
      await syncEndpointTargets(endpoints.get(epInfo.port), epInfo.targets || []);
      return;
    }
    if (!epInfo.browserWsUrl || !epInfo.browserWsUrl.startsWith('ws')) return;

    let client;
    try {
      client = await CdpClient.connect(epInfo.browserWsUrl, 3000);
    } catch {
      return;
    }

    const state = { port: epInfo.port, client, sessions: new Map(), attaching: new Set() };
    endpoints.set(epInfo.port, state);

    client.onClose = () => {
      endpoints.delete(epInfo.port);
    };

    client.on('Runtime.bindingCalled', (params, sessionId) => {
      if (params?.name === '__ccpHostRpc') {
        handleRpcCall(client, sessionId, params.payload, params.executionContextId, state.sessions.get(sessionId));
      }
    });

    client.on('Target.attachedToTarget', async (params) => {
      const targetInfo = params?.targetInfo;
      const sessionId = params?.sessionId;
      if (!sessionId || !targetInfo) return;
      if (!isTargetSupported({ ...targetInfo, webSocketDebuggerUrl: 'ok' })) {
        client.send('Target.detachFromTarget', { sessionId }).catch(() => {});
        return;
      }
      if (hasTargetSession(state, targetInfo.targetId)) return;
      state.sessions.set(sessionId, {
        targetId: targetInfo.targetId,
        url: targetInfo.url,
        title: targetInfo.title || '',
        kind: classifyTargetKind(targetInfo.url),
        newDocInstalled: false,
      });
      await injectIntoSession(client, sessionId, targetInfo, state);
    });

    client.on('Target.targetCreated', (params) => {
      const ti = params?.targetInfo;
      if (ti) ensureTargetAttached(state, ti).catch(() => {});
    });

    client.on('Target.targetInfoChanged', (params) => {
      const ti = params?.targetInfo;
      if (!ti) return;
      if (!hasTargetSession(state, ti.targetId)) {
        if (isTargetSupported({ ...ti, webSocketDebuggerUrl: 'ok' })) {
          ensureTargetAttached(state, ti).catch(() => {});
        }
        return;
      }
      for (const [sid, meta] of state.sessions.entries()) {
        if (meta.targetId === ti.targetId) {
          const prevUrl = meta.url;
          meta.url = ti.url;
          meta.title = ti.title || meta.title;
          meta.kind = classifyTargetKind(ti.url);
          if (prevUrl !== ti.url && isTargetSupported({ ...ti, webSocketDebuggerUrl: 'ok' })) {
            injectIntoSession(client, sid, ti, state).catch(() => {});
          }
        }
      }
    });

    client.on('Target.detachedFromTarget', (params) => {
      if (params?.sessionId) state.sessions.delete(params.sessionId);
    });

    await client.send('Target.setDiscoverTargets', { discover: true }).catch(() => {});
    await client.send('Target.setAutoAttach', {
      autoAttach: true,
      waitForDebuggerOnStart: false,
      flatten: true,
    }).catch(() => {});

    await syncEndpointTargets(state, epInfo.targets || []);
  }

  async function scanOnce() {
    updateScriptCache();
    const list = await discoverCdpEndpoints({
      preferredPorts: currentSettings.debugPort ? [currentSettings.debugPort, ...preferredPorts] : preferredPorts,
      env,
    });
    for (const ep of list) {
      if (stopped) break;
      await attachEndpoint(ep);
    }
    return list;
  }

  async function start({ writeLock = true } = {}) {
    if (writeLock) {
      const lockPath = resolveDaemonLockPath(env);
      const activePid = readActiveDaemonPid(lockPath);
      if (activePid && activePid !== process.pid) return { alreadyRunning: true, pid: activePid };
      mkdirSync(dirname(lockPath), { recursive: true });
      writeFileSync(lockPath, JSON.stringify({ pid: process.pid, startedAt: Date.now() }), 'utf8');
    }

    stopped = false;
    await scanOnce();
    timer = setInterval(() => {
      if (!stopped) scanOnce().catch(() => {});
    }, pollIntervalMs);
    if (typeof timer.unref === 'function') timer.unref();
    return { alreadyRunning: false, pid: process.pid };
  }

  function stop() {
    stopped = true;
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    for (const ep of endpoints.values()) ep.client.close();
    endpoints.clear();
    const lockPath = resolveDaemonLockPath(env);
    try {
      if (existsSync(lockPath)) {
        const prev = JSON.parse(readFileSync(lockPath, 'utf8'));
        if (prev?.pid === process.pid) unlinkSync(lockPath);
      }
    } catch {}
  }

  return {
    scanOnce,
    start,
    stop,
    getAttachedSummary,
    probePort: (port) => probeHttpPort(port),
  };
}
