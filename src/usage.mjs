import { open, opendir, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, isAbsolute, join, relative, resolve, sep } from 'node:path';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_READ = 2 * 1024 * 1024;
const MAX_THREADS = 32;

async function findInDirectory(dir, suffix) {
  try {
    const entries = await opendir(dir);
    let count = 0;
    for await (const entry of entries) {
      if (entry.isFile() && entry.name.startsWith('rollout-') && entry.name.toLowerCase().endsWith(suffix)) {
        return join(dir, entry.name);
      }
      if (++count >= 4096) break;
    }
  } catch { /* Missing session directories are normal. */ }
  return null;
}

async function indexedFile(root, id) {
  // Older UUIDs don't encode their creation dates. Use Codex's index for
  // those or for relocated rollouts, without recursively walking chat history.
  let db;
  try {
    const dbPath = join(root, 'state_5.sqlite');
    if (!(await stat(dbPath)).isFile()) return null;
    const { DatabaseSync } = await import('node:sqlite');
    db = new DatabaseSync(dbPath, { readOnly: true });
    const row = db.prepare('SELECT rollout_path FROM threads WHERE id = ?').get(id);
    if (typeof row?.rollout_path !== 'string') return null;
    const candidate = resolve(root, row.rollout_path);
    const local = relative(root, candidate);
    if (isAbsolute(local) || !['sessions', 'archived_sessions'].includes(local.split(sep)[0])) return null;
    if (!basename(local).startsWith('rollout-') || !basename(local).toLowerCase().endsWith('-' + id + '.jsonl')) return null;
    return candidate;
  } catch { return null; }
  finally { db?.close(); }
}

async function locate(roots, id, now) {
  const created = id[14] === '7' ? parseInt(id.slice(0, 13).replace('-', ''), 16) : now;
  const suffix = '-' + id + '.jsonl';
  // Codex names its day folder in local time, which may differ from UTC.
  for (const root of roots) {
    for (const offset of [0, -86_400_000, 86_400_000]) {
      const parts = new Date(created + offset).toISOString().slice(0, 10).split('-');
      const file = await findInDirectory(join(root, 'sessions', ...parts), suffix);
      if (file) return file;
    }
    const archive = await findInDirectory(join(root, 'archived_sessions'), suffix);
    if (archive) return archive;
    const indexed = await indexedFile(root, id);
    if (indexed) return indexed;
  }
  return null;
}

function freshReadState() {
  return { identity: '', offset: 0, partial: Buffer.alloc(0), discard: false,
    contextPercent: null, tokenDetails: null, output: null };
}

function observe(s, id, line) {
  // Skip transcript entries. Only native usage and item completion events
  // supply the timing and count of visible assistant output.
  const header = line.subarray(0, 512).toString();
  const type = header.match(/"type"\s*:\s*"([^"]+)"/)?.[1];
  if (type === 'event_msg') {
    if (!/"type"\s*:\s*"(?:token_count|item_completed)"/.test(header)) return;
  } else if (type !== 'compacted') return;
  let event;
  try { event = JSON.parse(line.toString('utf8')); } catch { return; }
  const p = event.payload;
  if (!p || (p.thread_id && p.thread_id !== id)) return;
  if (event.type === 'compacted') {
    s.contextPercent = null;
    s.tokenDetails = null;
  } else if (event.type === 'event_msg' && p.type === 'token_count') {
    const usage = p.info?.last_token_usage;
    const last = usage?.total_tokens;
    const capacity = p.info?.model_context_window;
    if (Number.isSafeInteger(last) && last >= 0 && Number.isSafeInteger(capacity) && capacity > 0) {
      s.contextPercent = Math.min(100, Math.round(last * 100 / capacity));
    }
    if (usage) {
      const counters = {
        inputTokens: usage.input_tokens,
        outputTokens: usage.output_tokens,
        cachedInputTokens: usage.cached_input_tokens,
        reasoningTokens: usage.reasoning_output_tokens,
        modelContextWindow: capacity,
      };
      s.tokenDetails = Object.fromEntries(Object.entries(counters).filter(([, value]) => Number.isSafeInteger(value) && value >= 0));
    }
  } else if (event.type === 'event_msg' && p.type === 'item_completed' && p.item?.type === 'AgentMessage') {
    const { started_at_ms: startedAt, completed_at_ms: completedAt, content_token_count: tokens } = p;
    if (Number.isSafeInteger(startedAt) && Number.isSafeInteger(completedAt) &&
        startedAt >= 0 && completedAt > startedAt && Number.isSafeInteger(tokens) && tokens > 0 &&
        (!s.output || completedAt >= s.output.completedAt)) {
      s.output = { itemId: p.item.id, startedAt, completedAt, tokens };
    }
  }
}

async function refresh(entry, id) {
  const file = await open(entry.path, 'r');
  try {
    const info = await file.stat();
    const identity = info.dev + ':' + info.ino + ':' + info.birthtimeMs;
    let s = entry.state;
    if (s.identity !== identity || info.size < s.offset || info.size - s.offset > MAX_READ) {
      entry.state = s = freshReadState();
      s.identity = identity;
      s.offset = Math.max(0, info.size - MAX_READ);
      s.discard = s.offset > 0;
    }
    if (info.size === s.offset) return;
    const buffer = Buffer.alloc(info.size - s.offset);
    const { bytesRead } = await file.read(buffer, 0, buffer.length, s.offset);
    s.offset += bytesRead;
    const bytes = Buffer.concat([s.partial, buffer.subarray(0, bytesRead)]);
    let start = 0;
    for (let end = bytes.indexOf(10); end >= 0; end = bytes.indexOf(10, start)) {
      if (!s.discard) observe(s, id, bytes.subarray(start, end));
      s.discard = false;
      start = end + 1;
    }
    if (bytes.length - start > 64 * 1024) s.discard = true;
    s.partial = s.discard ? Buffer.alloc(0) : Buffer.from(bytes.subarray(start));
  } finally { await file.close(); }
}

// The latest completed assistant message supplies its own text token count
// and timing. Chat text stays in the local rollout and never leaves this reader.
export function createUsageReader({ roots = [process.env.CODEX_HOME, join(homedir(), '.codex')], now = Date.now } = {}) {
  const locations = [...new Set(roots.filter(Boolean).map(root => resolve(root)))];
  const cache = new Map();
  return async function readUsage(threadId, visibleStarts, includeDetails = false) {
    if (typeof threadId !== 'string' || threadId.length !== 36 || !UUID.test(threadId)) return null;
    const id = threadId.toLowerCase();
    let entry = cache.get(id);
    if (!entry) {
      if (cache.size >= MAX_THREADS) cache.delete(cache.keys().next().value);
      entry = { state: freshReadState(), path: null, retryAfter: 0, pending: null };
    } else cache.delete(id);
    cache.set(id, entry);

    if (!entry.pending) {
      entry.pending = (async () => {
        if (!entry.path && now() >= entry.retryAfter) {
          entry.retryAfter = now() + 15_000;
          entry.path = await locate(locations, id, now());
        }
        if (entry.path) await refresh(entry, id);
      })().catch(() => {
        entry.path = null;
        entry.retryAfter = now() + 1000;
        entry.state = freshReadState();
      }).finally(() => { entry.pending = null; });
    }
    await entry.pending;
    const { contextPercent, output, tokenDetails } = entry.state;
    const details = includeDetails ? { ...tokenDetails } : null;
    let outputTokensPerSecond = null;
    if (output) {
      const { itemId, startedAt, completedAt, tokens } = output;
      const observedAt = typeof itemId === 'string' && Array.isArray(visibleStarts)
        ? visibleStarts.find(sample => sample?.itemId === itemId)?.at
        : null;
      const start = Number.isSafeInteger(observedAt) && observedAt >= startedAt && observedAt < completedAt
        ? observedAt : startedAt;
      const elapsed = completedAt - start;
      outputTokensPerSecond = Math.round(tokens * 10_000 / elapsed) / 10;
      if (details) {
        details.visibleOutputTokens = tokens;
        details.visibleDurationMs = elapsed;
      }
    }
    if (details && Object.keys(details).length) return { contextPercent, outputTokensPerSecond, details };
    if (contextPercent === null && outputTokensPerSecond === null) return null;
    return { contextPercent, outputTokensPerSecond };
  };
}
