#!/usr/bin/env node
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { discoverCdpEndpoints, findDevToolsPortFiles } from '../src/cdp.mjs';
import { loadSettings, resolveSettingsPath } from '../src/config.mjs';
import { createCdpDaemon, isProcessAlive, resolveDaemonLockPath } from '../src/daemon.mjs';
import { buildChromeExtension } from '../src/extension-builder.mjs';
import {
  findCodexExecutable,
  hasDebugFlag,
  installWindowsLauncherShortcut,
  listRunningCodexProcesses,
  spawnCodexWithDebug,
  stopCodexProcessesGracefully,
} from '../src/launcher.mjs';
import { existsSync, readFileSync } from 'node:fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const PROJECT_ROOT = resolve(__dirname, '..');

function printHelp() {
  console.log(`chatgpt-codex-powertools

用法:
  node bin/cli.mjs launch [--relaunch]   启动 Codex/ChatGPT 桌面端并运行 CDP 注入守护进程
  node bin/cli.mjs daemon [--once-if-running]  仅启动后台 CDP 自动注入守护进程
  node bin/cli.mjs inject                扫描并注入当前已开启调试端口的窗口一次
  node bin/cli.mjs status                查看运行状态、端口、目标页面与配置路径
  node bin/cli.mjs shortcut              在桌面创建「ChatGPT Codex (Powertools).lnk」一键快捷方式
  node bin/cli.mjs build-extension       生成可加载到 Edge/Chrome/CodexBrowser 的 MV3 扩展 (dist/extension)
`);
}

async function cmdStatus() {
  const exe = findCodexExecutable();
  const procs = listRunningCodexProcesses();
  const portFiles = findDevToolsPortFiles();
  const endpoints = await discoverCdpEndpoints({ preferredPorts: [9222, 19222, 19333] });
  const settings = loadSettings();
  const lockPath = resolveDaemonLockPath();
  let daemonPid = null;
  if (existsSync(lockPath)) {
    try {
      const lock = JSON.parse(readFileSync(lockPath, 'utf8'));
      if (lock?.pid && isProcessAlive(lock.pid)) daemonPid = lock.pid;
    } catch {}
  }

  console.log(JSON.stringify({
    codexExecutable: exe,
    runningMainProcesses: procs.filter((p) => p.isMainBrowser).map((p) => ({
      pid: p.pid,
      hasDebugPort: hasDebugFlag(p.cmd),
    })),
    totalChatGptProcesses: procs.length,
    devToolsPortFiles: portFiles,
    activeCdpEndpoints: endpoints.map((e) => ({
      port: e.port,
      source: e.source,
      browser: e.version?.Browser,
      targets: e.targets.map((t) => ({ type: t.type, title: t.title, url: t.url })),
    })),
    daemonPid,
    settingsPath: resolveSettingsPath(),
    theme: { theme: settings.theme, palette: settings.palette, accent: settings.accent },
  }, null, 2));
}

async function cmdInject() {
  const daemon = createCdpDaemon({ logger: console });
  const found = await daemon.scanOnce();
  if (found.length === 0) {
    console.log('[ccp] 未检测到开启 CDP 调试端口的 ChatGPT/Codex 实例。可运行 launch 命令启动或附加。');
    daemon.stop();
    process.exitCode = 1;
    return;
  }
  await new Promise((r) => setTimeout(r, 600));
  console.log('[ccp] 已注入目标:', daemon.getAttachedSummary());
  daemon.stop();
}

async function cmdDaemon(args) {
  const lockPath = resolveDaemonLockPath();
  if (args.includes('--once-if-running') && existsSync(lockPath)) {
    try {
      const prev = JSON.parse(readFileSync(lockPath, 'utf8'));
      if (prev?.pid && isProcessAlive(prev.pid)) {
        console.log(`[ccp] daemon already active (pid=${prev.pid})`);
        return;
      }
    } catch {}
  }

  const daemon = createCdpDaemon({ logger: console });
  const res = await daemon.start({ writeLock: true });
  if (res.alreadyRunning) {
    console.log(`[ccp] 守护进程已在运行中 (pid=${res.pid})`);
    return;
  }
  console.log(`[ccp] Powertools 后台进程已启动 (pid=${process.pid})`);
  const shutdown = () => {
    daemon.stop();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  // Keep alive while daemon runs
  setInterval(() => {}, 60000);
}

async function cmdLaunch(args) {
  const relaunch = args.includes('--relaunch');
  const found = findCodexExecutable();
  if (!found) {
    console.error('[ccp] 未找到 OpenAI.Codex (ChatGPT.exe / chatgpt-desktop.exe)。');
    process.exitCode = 1;
    return;
  }

  const procs = listRunningCodexProcesses().filter((p) => p.isMainBrowser);
  const existingEndpoints = await discoverCdpEndpoints({ preferredPorts: [9222, 19222, 19333] });

  if (procs.length > 0 && existingEndpoints.length === 0) {
    if (!relaunch) {
      console.log('[ccp] 检测到 ChatGPT / Codex 正在运行，但启动时未带 --remote-debugging-port。');
      console.log('[ccp] 为避免打断当前对话，不会强制关闭现有窗口；请先退出现有 ChatGPT 窗口后再运行，或加上 --relaunch 参数重启加载：');
      console.log('      node bin/cli.mjs launch --relaunch');
      process.exitCode = 2;
      return;
    }
    console.log('[ccp] 正在关闭现有 ChatGPT / Codex 进程以便带调试端口重启...');
    stopCodexProcessesGracefully(procs.map((p) => p.pid));
    await new Promise((r) => setTimeout(r, 1500));
  }

  const daemon = createCdpDaemon({ logger: console });
  await daemon.start({ writeLock: true });

  if (existingEndpoints.length === 0) {
    const settings = loadSettings();
    const spawned = spawnCodexWithDebug({ exe: found.exe, port: settings.debugPort || 0 });
    console.log(`[ccp] 已启动 ChatGPT/Codex (pid=${spawned.pid}, flag=${spawned.flag})，等待目标就绪并加载 Powertools...`);
  } else {
    console.log(`[ccp] 检测到活跃调试端口，立即实时注入并保持监听...`);
  }

  const shutdown = () => {
    daemon.stop();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  setInterval(() => {}, 60000);
}

async function main() {
  const [, , cmd = 'help', ...rest] = process.argv;
  if (cmd === 'help' || cmd === '--help' || cmd === '-h') {
    printHelp();
    return;
  }
  if (cmd === 'status') return cmdStatus();
  if (cmd === 'inject') return cmdInject();
  if (cmd === 'daemon') return cmdDaemon(rest);
  if (cmd === 'launch') return cmdLaunch(rest);
  if (cmd === 'shortcut') {
    const info = installWindowsLauncherShortcut({ projectRoot: PROJECT_ROOT });
    console.log('[ccp] 已创建桌面快捷方式:', info);
    return;
  }
  if (cmd === 'build-extension') {
    const outDir = join(PROJECT_ROOT, 'dist', 'extension');
    const res = buildChromeExtension({ outDir });
    console.log('[ccp] 已构建 Chromium/Edge 扩展:', res);
    return;
  }

  console.error(`未知命令: ${cmd}`);
  printHelp();
  process.exitCode = 1;
}

main().catch((err) => {
  console.error('[ccp] Fatal error:', err);
  process.exitCode = 1;
});
