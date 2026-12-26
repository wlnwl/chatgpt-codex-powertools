import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { readActiveDaemonPid } from '../src/daemon.mjs';

test('a reused Windows PID does not make an old lock active', { skip: process.platform !== 'win32' }, (t) => {
  const root = mkdtempSync(join(tmpdir(), 'ccp-daemon-lock-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const lockPath = join(root, 'daemon.lock.json');
  assert.equal(readActiveDaemonPid(lockPath), null);

  writeFileSync(lockPath, JSON.stringify({ pid: process.pid, startedAt: Date.now() }));
  assert.equal(readActiveDaemonPid(lockPath), process.pid);

  writeFileSync(lockPath, JSON.stringify({ pid: process.pid, startedAt: Date.now() - 86_400_000 }));
  assert.equal(readActiveDaemonPid(lockPath), null);
});
