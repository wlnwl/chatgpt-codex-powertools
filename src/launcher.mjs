import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { execFileSync, spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { resolveHomeDir } from './config.mjs';

export function findCodexExecutable({ platform = process.platform, env = process.env } = {}) {
  if (platform !== 'win32') return null;

  // 1. Query Appx InstallLocation (WindowsApps root listing is ACL-restricted, but package dirs are readable)
  try {
    const ps = "(Get-AppxPackage -Name 'OpenAI.Codex' | Select-Object -First 1).InstallLocation";
    const installLoc = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 8000,
    }).trim();
    if (installLoc) {
      const exe = join(installLoc, 'app', 'ChatGPT.exe');
      if (existsSync(exe)) {
        return { exe, kind: 'appx-install', packageDir: installLoc };
      }
    }
  } catch {}

  // 2. Fallback: read ExecutablePath from any running ChatGPT.exe process
  try {
    const ps = "(Get-CimInstance Win32_Process -Filter \"Name='ChatGPT.exe'\" | Select-Object -First 1).ExecutablePath";
    const runningExe = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 5000,
    }).trim();
    if (runningExe && existsSync(runningExe)) {
      return { exe: runningExe, kind: 'running-process', packageDir: dirname(dirname(runningExe)) };
    }
  } catch {}

  // 3. Fallback: execution alias (AppExeLink reparse point may exist even when existsSync is false)
  const localAppData = env.LOCALAPPDATA || '';
  if (localAppData) {
    const winApps = join(localAppData, 'Microsoft', 'WindowsApps');
    const alias = join(winApps, 'chatgpt-desktop.exe');
    try {
      const names = readdirSync(winApps);
      if (names.some((n) => n.toLowerCase() === 'chatgpt-desktop.exe')) {
        return { exe: alias, kind: 'execution-alias', packageDir: null };
      }
    } catch {}
    if (existsSync(alias)) {
      return { exe: alias, kind: 'execution-alias', packageDir: null };
    }
  }

  return null;
}

export function listRunningCodexProcesses({ platform = process.platform } = {}) {
  if (platform !== 'win32') return [];
  const psScript = [
    "$procs = Get-CimInstance Win32_Process -Filter \"Name='ChatGPT.exe'\"",
    'if (-not $procs) { "[]"; exit 0 }',
    '$procs | ForEach-Object {',
    '  [pscustomobject]@{ pid = $_.ProcessId; ppid = $_.ParentProcessId; cmd = [string]$_.CommandLine }',
    '} | ConvertTo-Json -Compress',
  ].join('; ');

  try {
    const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 8000,
    }).trim();
    if (!out) return [];
    const parsed = JSON.parse(out);
    const list = Array.isArray(parsed) ? parsed : [parsed];
    return list.map((item) => ({
      pid: Number(item.pid),
      ppid: Number(item.ppid),
      cmd: String(item.cmd || ''),
      isMainBrowser: !/--type=/i.test(String(item.cmd || '')),
    }));
  } catch {
    return [];
  }
}

export function hasDebugFlag(cmd = '') {
  return /(?:^|\s)--remote-debugging-port(?:=\S+|\s+\d+)/i.test(String(cmd || ''));
}

export function spawnCodexWithDebug({ exe, port = 0, env = process.env } = {}) {
  if (!exe || !existsSync(exe)) {
    throw new Error(`ChatGPT/Codex executable not found: ${exe}`);
  }
  const flag = `--remote-debugging-port=${Number.isInteger(port) && port >= 0 ? port : 0}`;
  const child = spawn(exe, [flag], {
    env,
    detached: true,
    stdio: 'ignore',
    windowsHide: false,
  });
  child.unref();
  return { pid: child.pid, flag, exe };
}

export function stopCodexProcessesGracefully(pids = []) {
  if (process.platform !== 'win32' || !Array.isArray(pids) || pids.length === 0) return false;
  try {
    for (const pid of pids) {
      if (!Number.isInteger(pid) || pid <= 0) continue;
      execFileSync('taskkill', ['/PID', String(pid), '/T'], { stdio: 'ignore', windowsHide: true });
    }
    return true;
  } catch {
    return false;
  }
}

export function installWindowsLauncherShortcut({
  projectRoot,
  env = process.env,
} = {}) {
  if (process.platform !== 'win32') {
    throw new Error('Windows shortcut creation is only supported on Windows.');
  }
  const found = findCodexExecutable({ env });
  const targetExe = found?.exe || join(env.LOCALAPPDATA || '', 'Microsoft', 'WindowsApps', 'chatgpt-desktop.exe');
  const home = resolveHomeDir(env);
  mkdirSync(home, { recursive: true });

  const cliPath = join(projectRoot, 'bin', 'cli.mjs');
  const vbsPath = join(home, 'launch-powertools.vbs');
  const nodeExe = process.execPath;

  // Starts CDP daemon silently (window style 0) and opens ChatGPT/Codex with --remote-debugging-port=0
  const vbs = [
    'Set sh = CreateObject("WScript.Shell")',
    `sh.Run """${nodeExe}"" ""${cliPath}"" daemon --once-if-running", 0, False`,
    `sh.Run """${targetExe}"" --remote-debugging-port=0", 1, False`,
  ].join('\r\n');
  writeFileSync(vbsPath, `${vbs}\r\n`, 'utf8');

  const psScript = `
$ws = New-Object -ComObject WScript.Shell
$desktop = [Environment]::GetFolderPath('Desktop')
$shortcutPath = Join-Path $desktop 'ChatGPT Codex (Powertools).lnk'
$sc = $ws.CreateShortcut($shortcutPath)
$sc.TargetPath = 'wscript.exe'
$sc.Arguments = '"' + '${vbsPath.replace(/'/g, "''")}' + '"'
$sc.WorkingDirectory = '${projectRoot.replace(/'/g, "''")}'
$sc.Description = 'Launch ChatGPT / Codex Desktop with Powertools'
if (Test-Path '${targetExe.replace(/'/g, "''")}') { $sc.IconLocation = '${targetExe.replace(/'/g, "''")},0' }
$sc.Save()
Write-Output $shortcutPath
`.trim();

  const savedPath = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript], {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 10000,
  }).trim();

  return { shortcutPath: savedPath, vbsPath, targetExe };
}
