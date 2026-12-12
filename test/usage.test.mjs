import assert from 'node:assert/strict';
import { appendFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createUsageReader } from '../src/usage.mjs';

// Synthetic UUIDv7 timestamps match the test session directory.
const thread = '016f6620-7200-7000-8000-000000000001';
const other = '016f6620-7200-7000-8000-000000000002';
const start = Date.UTC(2020, 0, 2, 12);
const event = (time, type, payload) => JSON.stringify({ timestamp: new Date(start + time).toISOString(), ordinal: 123, type, payload });
const task = (time, turn_id) => event(time, 'event_msg', { type: 'task_started', turn_id });
const usage = (time, response_id, count, turn_id = 'one', thread_id = thread) =>
  event(time, 'token_usage_record', { thread_id, turn_id, response_id, usage: { output_tokens: count } });
const context = (time, count) => event(time, 'event_msg', {
  type: 'token_count', info: { last_token_usage: { total_tokens: count }, model_context_window: 200_000 },
});
const completedItem = (recorded, firstOutput, lastOutput, tokens, item, fields = {}) => event(recorded, 'event_msg', {
  type: 'item_completed',
  thread_id: thread,
  turn_id: 'one',
  started_at_ms: start + firstOutput,
  completed_at_ms: start + lastOutput,
  content_token_count: tokens,
  item,
  ...fields,
});
const agentMessage = (id, phase = 'commentary') => ({
  type: 'AgentMessage', id, phase, content: [{ type: 'Text', text: 'Fixture reply text' }],
});

async function fixture(t, ids = [thread]) {
  const root = await mkdtemp(join(tmpdir(), 'codex-powertools-usage-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const stamp = new Date(start).toISOString().slice(0, 19).replaceAll(':', '-');
  const dir = join(root, 'sessions', ...stamp.slice(0, 10).split('-'));
  await mkdir(dir, { recursive: true });
  const path = (id = thread) => join(dir, 'rollout-' + stamp + '-' + id + '.jsonl');
  for (const id of ids) await writeFile(path(id), '');
  let time = start;
  return { path, read: createUsageReader({ roots: [root], now: () => time }),
    at: delta => { time = start + delta; },
    append: (lines, id) => appendFile(path(id), lines.join('\n') + '\n') };
}

test('measures visible output between native start and end, excluding task and tool waits', async t => {
  const f = await fixture(t);
  await f.append([
    task(0, 'one'),
    completedItem(4_900, 1_000, 4_890, 400, { type: 'CommandExecution', id: 'tool-1' }),
    completedItem(15_000, 5_000, 7_000, 60, agentMessage('commentary-1')),
    usage(16_000, 'r1', 1_000),
    completedItem(27_000, 17_000, 26_990, 800, { type: 'Reasoning', id: 'thought-1' }),
    completedItem(35_000, 27_100, 34_990, 450, { type: 'CommandExecution', id: 'tool-2' }),
    context(36_000, 35_000),
  ]);
  f.at(36_000);
  assert.deepEqual(await f.read(thread), { contextPercent: 18, outputTokensPerSecond: 30 });

  f.at(200_000);
  assert.deepEqual(await f.read(thread), { contextPercent: 18, outputTokensPerSecond: 30 });
  await f.append([task(200_000, 'two'), usage(203_000, 'r2', 600, 'two')]);
  f.at(204_000);
  assert.deepEqual(await f.read(thread), { contextPercent: 18, outputTokensPerSecond: 30 });

  await f.append([completedItem(221_000, 210_000, 213_000, 100, agentMessage('final-2', 'final_answer'), {
    turn_id: 'two',
  })]);
  f.at(221_000);
  assert.deepEqual(await f.read(thread), { contextPercent: 18, outputTokensPerSecond: 33.3 });
});

test('picks the latest native completion even if records arrive out of order', async t => {
  const f = await fixture(t);
  await f.append([
    completedItem(21_000, 16_000, 20_000, 200, agentMessage('new')),
    completedItem(22_000, 8_000, 15_000, 70, agentMessage('old')),
    completedItem(23_000, 22_000, 23_000, 900, agentMessage('foreign'), { thread_id: other }),
  ]);
  f.at(23_000);
  assert.deepEqual(await f.read(thread), { contextPercent: null, outputTokensPerSecond: 50 });
});

test('uses the first rendered output time only for the matching completed reply', async t => {
  const f = await fixture(t);
  await f.append([completedItem(5_000, 1_000, 5_000, 100, agentMessage('a1', 'final_answer'))]);
  f.at(5_000);
  const native = { contextPercent: null, outputTokensPerSecond: 25 };
  assert.deepEqual(await f.read(thread), native);
  assert.deepEqual(await f.read(thread, [
    { itemId: 'other', at: start + 4_000 },
    { itemId: 'a1', at: start + 2_500 },
  ]), { contextPercent: null, outputTokensPerSecond: 40 });
  assert.deepEqual(await f.read(thread, [{ itemId: 'other', at: start + 2_500 }]), native);
  for (const offset of [999, 5_000, 5_001]) {
    assert.deepEqual(await f.read(thread, [{ itemId: 'a1', at: start + offset }]), native);
  }
});

test('returns request breakdown and matching visible-output timing on demand', async t => {
  const f = await fixture(t);
  await f.append([
    completedItem(5000, 1000, 5000, 80, agentMessage('a1', 'final_answer')),
    event(5100, 'event_msg', { type: 'token_count', info: {
      last_token_usage: { input_tokens: 540, output_tokens: 120, cached_input_tokens: 230, reasoning_output_tokens: 40, total_tokens: 660 },
      model_context_window: 1600,
    } }),
  ]);
  f.at(5100);
  assert.deepEqual(await f.read(thread, [{ itemId: 'a1', at: start + 3000 }], true), {
    contextPercent: 41, outputTokensPerSecond: 40,
    details: {
      inputTokens: 540, outputTokens: 120, cachedInputTokens: 230, reasoningTokens: 40,
      modelContextWindow: 1600, visibleOutputTokens: 80, visibleDurationMs: 2000,
    },
  });
});

test('respects partial writes, rollover, concurrent polling and thread boundaries', async t => {
  const f = await fixture(t, [thread, other]);
  await f.append([task(0, 'one')]);
  await appendFile(f.path(), completedItem(1000, 0, 1000, 50, agentMessage('a1')));
  f.at(1000);
  assert.equal(await f.read(thread), null);
  await appendFile(f.path(), '\n');
  assert.deepEqual(await Promise.all([f.read(thread), f.read(thread)]), [
    { contextPercent: null, outputTokensPerSecond: 50 }, { contextPercent: null, outputTokensPerSecond: 50 },
  ]);
  assert.equal(await f.read(other), null);
  await writeFile(f.path(), context(1000, 160000) + '\n');
  assert.deepEqual(await f.read(thread), { contextPercent: 80, outputTokensPerSecond: null });
  assert.equal(await f.read('../../../../sensitive'), null);
  assert.equal(await f.read({ id: thread }), null);
});

test('ignores usage-shaped text and handles a huge first line when opening an existing long thread', async t => {
  const f = await fixture(t);
  await f.append([
    event(0, 'response_item', { type: 'message', content: 'q'.repeat(3 * 1024 * 1024) }),
    completedItem(1500, 1000, 1500, 15, agentMessage('a1')),
    context(1500, 50_000),
    event(1600, 'response_item', {
      type: 'message',
      content: completedItem(1600, 1500, 1600, 40, agentMessage('quoted')) + '\n' + context(1600, 200_000),
    }),
    completedItem(1700, 1600, 1700, 40, { type: 'UserMessage', id: 'u1', content: [context(1700, 200_000)] }),
  ]);
  f.at(2000);
  assert.deepEqual(await f.read(thread), { contextPercent: 25, outputTokensPerSecond: 30 });
});

test('requires positive native reply timings and counts and never estimates from legacy records', async t => {
  const f = await fixture(t);
  const cumulative = (at, all, output) => event(at, 'event_msg', {
    type: 'token_count', info: { total_token_usage: { total_tokens: all, output_tokens: output } },
  });
  f.at(4000);
  await f.append([
    task(0, 'one'), cumulative(1000, 10_000, 500), cumulative(2000, 10_160, 560),
    usage(2500, 'r1', 120), usage(2600, 'r2', 15),
    completedItem(2700, 2650, 2700, 80, { type: 'Reasoning', id: 'reasoning-only' }),
    completedItem(2800, 2650, 2800, 80, { type: 'CommandExecution', id: 'tool-only' }),
    completedItem(3100, 3000, 3100, 20, agentMessage('missing-start'), { started_at_ms: undefined }),
    completedItem(3200, 3100, 3200, 20, agentMessage('missing-end'), { completed_at_ms: undefined }),
    completedItem(3300, 3200, 3300, undefined, agentMessage('missing-count')),
    completedItem(3400, 3400, 3400, 20, agentMessage('same-time')),
    completedItem(3500, 3500, 3499, 20, agentMessage('reverse-time')),
    completedItem(3600, 3500, 3600, 0, agentMessage('empty-output')),
    completedItem(3700, 3600, 3700, -1, agentMessage('invalid-count')),
    completedItem(3800, 3700, 3800, '9', agentMessage('non-numeric-count')),
  ]);
  assert.equal(await f.read(thread), null);

  await f.append([context(4100, 50_000)]);
  f.at(4100);
  assert.deepEqual(await f.read(thread), { contextPercent: 25, outputTokensPerSecond: null });
});

test('clears context on compaction while keeping the last valid reply speed', async t => {
  const f = await fixture(t);
  await f.append([context(1000, 50_000), completedItem(2000, 1000, 2000, 25, agentMessage('a1'))]);
  f.at(2000);
  assert.deepEqual(await f.read(thread), { contextPercent: 25, outputTokensPerSecond: 25 });

  await f.append([
    event(3000, 'compacted', { message: 'Fixture compaction' }),
    completedItem(3300, 3300, 3300, 20, agentMessage('missing-timing', 'final_answer')),
  ]);
  f.at(3300);
  assert.deepEqual(await f.read(thread), { contextPercent: null, outputTokensPerSecond: 25 });

  await f.append([context(4000, 20_000)]);
  f.at(4000);
  assert.deepEqual(await f.read(thread), { contextPercent: 10, outputTokensPerSecond: 25 });
});
