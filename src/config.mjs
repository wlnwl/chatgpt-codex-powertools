import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { DEFAULT_PET_SKINS, resolvePetSkins } from './injected/pet-selection.mjs';
import { WOODFISH_PALETTES, PRISM_WALLPAPER_PRESETS } from './injected/woodfish-palettes.mjs';

export const APP_ID = 'chatgpt-codex-powertools';

export const VALID_THEMES = ['auto', 'dark', 'light'];
export const VALID_PALETTES = ['obsidian', 'warm', ...Object.keys(WOODFISH_PALETTES)];
export const VALID_ACCENTS = ['prism', 'cobalt', 'iris', 'amber', 'mono'];
export const VALID_FITS = ['cover', 'contain'];
export const VALID_SEND_MODES = ['default', 'ctrl-enter'];

const DEFAULT_WOODFISH = {
  enabled: true,
  threadRing: true,
  glass: true,
  smoothCorners: true,
  caret: true,
  caretTrail: true,
  typingParticles: true,
  streamReveal: true,
  streamCaret: true,
  rainbowText: true,
  codeGradient: true,
  particleDensity: 45,
};

export const DEFAULT_QUICK_PROMPTS = [
  { id: 'refactor', label: '精准重构', text: '请在不改变现有外部行为与接口契约的前提下，梳理并重构这段代码，消除重复逻辑并保持清晰分层。' },
  { id: 'root-cause', label: '排查根因', text: '请先定位问题的根本原因和触发链路，不要只做表面规避；给出最小修复方案及回归测试建议。' },
  { id: 'add-tests', label: '补充测试', text: '请为当前改动补充覆盖核心路径和边界条件的单元测试，并确保全部测试运行通过。' },
  { id: 'summarize', label: '结构化总结', text: '请按「核心结论 / 关键改动 / 风险与后续」三部分简明总结以上内容。' },
];

export const DEFAULT_SETTINGS = {
  version: 1,
  enabled: true,
  theme: 'auto',
  palette: 'obsidian',
  accent: 'prism',
  glassStrength: 0.78,
  composerGlow: true,
  snowDensity: 50,
  petSkins: DEFAULT_PET_SKINS,
  composerUsage: true,
  chatWidthPercent: 78,
  fontCjkEnhance: true,
  codeLigatures: true,
  outlineEnabled: true,
  codeEnhancerEnabled: true,
  codeCollapseLines: 18,
  sidebarCompactEnabled: true,
  sidebarFilterEnabled: false,
  quickPromptsEnabled: false,
  quickPromptPaletteEnabled: true,
  sendShortcutMode: 'default',
  debugPort: 0,
  quickPrompts: DEFAULT_QUICK_PROMPTS.map((item) => ({ ...item })),
  woodfish: DEFAULT_WOODFISH,
  wallpaper: {
    enabled: false,
    prismFrame: true,
    preset: '',
    name: '',
    dataUrl: '',
    videoId: '',
    opacity: 0.26,
    blur: 10,
    dim: 0.48,
    saturation: 100,
    fit: 'cover',
  },
};

export function resolveHomeDir(env = process.env) {
  const custom = typeof env.CCP_HOME === 'string' ? env.CCP_HOME.trim() : '';
  if (custom) return custom;
  return join(homedir(), `.${APP_ID}`);
}

export function resolveSettingsPath(env = process.env) {
  return join(resolveHomeDir(env), 'settings.json');
}

export function clampNumber(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function sanitizeQuickPrompts(list) {
  if (!Array.isArray(list)) {
    return DEFAULT_QUICK_PROMPTS.map((item) => ({ ...item }));
  }
  const cleaned = [];
  for (let i = 0; i < list.length && cleaned.length < 12; i++) {
    const raw = list[i];
    if (!raw || typeof raw !== 'object') continue;
    const label = String(raw.label || '').trim().slice(0, 32);
    const text = String(raw.text || '').trim().slice(0, 2000);
    if (!label || !text) continue;
    const id = String(raw.id || `prompt-${i + 1}`).trim().slice(0, 40) || `prompt-${i + 1}`;
    cleaned.push({ id, label, text });
  }
  return cleaned.length > 0 ? cleaned : DEFAULT_QUICK_PROMPTS.map((item) => ({ ...item }));
}

function sanitizeDataUrl(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^data:image\/(?:png|jpeg|jpg|webp|gif|avif|svg\+xml);base64,[a-zA-Z0-9+/=]+$/i.test(trimmed)) {
    // Cap wallpaper inline payload at ~8 MiB to keep IPC & storage responsive
    return trimmed.length <= 8 * 1024 * 1024 ? trimmed : '';
  }
  return '';
}

export function sanitizeSettings(input = {}, base = DEFAULT_SETTINGS) {
  const src = input && typeof input === 'object' ? input : {};
  const fallback = base && typeof base === 'object' ? base : DEFAULT_SETTINGS;
  const wpSrc = src.wallpaper && typeof src.wallpaper === 'object' ? src.wallpaper : {};
  const wpBase = fallback.wallpaper || DEFAULT_SETTINGS.wallpaper;
  const woodfish = Object.fromEntries(Object.entries(DEFAULT_WOODFISH).map(([key, defaultValue]) => {
    const value = src.woodfish?.[key];
    const fallbackValue = fallback.woodfish?.[key] ?? defaultValue;
    return [key, typeof defaultValue === 'boolean'
      ? (typeof value === 'boolean' ? value : fallbackValue)
      : Math.round(clampNumber(value ?? fallbackValue, 0, 100, defaultValue))];
  }));

  const dataUrl = wpSrc.dataUrl !== undefined ? sanitizeDataUrl(wpSrc.dataUrl) : sanitizeDataUrl(wpBase.dataUrl);
  const videoId = wpSrc.videoId ?? wpBase.videoId;
  const preset = wpSrc.preset ?? wpBase.preset;

  return {
    version: 1,
    enabled: typeof src.enabled === 'boolean' ? src.enabled : Boolean(fallback.enabled ?? true),
    theme: VALID_THEMES.includes(src.theme) ? src.theme : (VALID_THEMES.includes(fallback.theme) ? fallback.theme : 'auto'),
    palette: VALID_PALETTES.includes(src.palette) ? src.palette : (VALID_PALETTES.includes(fallback.palette) ? fallback.palette : 'obsidian'),
    accent: VALID_ACCENTS.includes(src.accent) ? src.accent : (VALID_ACCENTS.includes(fallback.accent) ? fallback.accent : 'prism'),
    glassStrength: clampNumber(src.glassStrength ?? fallback.glassStrength, 0, 1, DEFAULT_SETTINGS.glassStrength),
    composerGlow: typeof src.composerGlow === 'boolean' ? src.composerGlow : Boolean(fallback.composerGlow ?? true),
    snowDensity: Math.round(clampNumber(src.snowDensity ?? fallback.snowDensity, 0, 100, DEFAULT_SETTINGS.snowDensity)),
    petSkins: resolvePetSkins(src.petSkins, fallback.petSkins),
    composerUsage: typeof src.composerUsage === 'boolean' ? src.composerUsage : Boolean(fallback.composerUsage ?? true),
    chatWidthPercent: Math.round(clampNumber(src.chatWidthPercent ?? fallback.chatWidthPercent, 50, 96, DEFAULT_SETTINGS.chatWidthPercent)),
    fontCjkEnhance: typeof src.fontCjkEnhance === 'boolean' ? src.fontCjkEnhance : Boolean(fallback.fontCjkEnhance ?? true),
    codeLigatures: typeof src.codeLigatures === 'boolean' ? src.codeLigatures : Boolean(fallback.codeLigatures ?? true),
    outlineEnabled: typeof src.outlineEnabled === 'boolean' ? src.outlineEnabled : Boolean(fallback.outlineEnabled ?? true),
    codeEnhancerEnabled: typeof src.codeEnhancerEnabled === 'boolean' ? src.codeEnhancerEnabled : Boolean(fallback.codeEnhancerEnabled ?? true),
    codeCollapseLines: Math.round(clampNumber(src.codeCollapseLines ?? fallback.codeCollapseLines, 8, 80, DEFAULT_SETTINGS.codeCollapseLines)),
    sidebarCompactEnabled: typeof src.sidebarCompactEnabled === 'boolean' ? src.sidebarCompactEnabled : Boolean(fallback.sidebarCompactEnabled ?? true),
    sidebarFilterEnabled: typeof src.sidebarFilterEnabled === 'boolean' ? src.sidebarFilterEnabled : Boolean(fallback.sidebarFilterEnabled ?? false),
    quickPromptsEnabled: typeof src.quickPromptsEnabled === 'boolean' ? src.quickPromptsEnabled : Boolean(fallback.quickPromptsEnabled ?? false),
    quickPromptPaletteEnabled: typeof src.quickPromptPaletteEnabled === 'boolean' ? src.quickPromptPaletteEnabled : Boolean(fallback.quickPromptPaletteEnabled ?? true),
    sendShortcutMode: VALID_SEND_MODES.includes(src.sendShortcutMode) ? src.sendShortcutMode : (VALID_SEND_MODES.includes(fallback.sendShortcutMode) ? fallback.sendShortcutMode : 'default'),
    debugPort: Math.round(clampNumber(src.debugPort ?? fallback.debugPort, 0, 65535, 0)),
    quickPrompts: src.quickPrompts !== undefined ? sanitizeQuickPrompts(src.quickPrompts) : sanitizeQuickPrompts(fallback.quickPrompts),
    woodfish,
    wallpaper: {
      enabled: typeof wpSrc.enabled === 'boolean' ? wpSrc.enabled : Boolean(wpBase.enabled ?? false),
      prismFrame: typeof wpSrc.prismFrame === 'boolean' ? wpSrc.prismFrame : wpBase.prismFrame !== false,
      name: typeof wpSrc.name === 'string' ? wpSrc.name.trim().slice(0, 120) : String(wpBase.name || ''),
      preset: Object.hasOwn(PRISM_WALLPAPER_PRESETS, preset) ? preset : '',
      dataUrl,
      videoId: typeof videoId === 'string' && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(videoId) ? videoId : '',
      opacity: clampNumber(wpSrc.opacity ?? wpBase.opacity, 0.05, 0.9, DEFAULT_SETTINGS.wallpaper.opacity),
      blur: Math.round(clampNumber(wpSrc.blur ?? wpBase.blur, 0, 32, DEFAULT_SETTINGS.wallpaper.blur)),
      dim: clampNumber(wpSrc.dim ?? wpBase.dim, 0, 0.9, DEFAULT_SETTINGS.wallpaper.dim),
      saturation: Math.round(clampNumber(wpSrc.saturation ?? wpBase.saturation, 50, 200, DEFAULT_SETTINGS.wallpaper.saturation)),
      fit: VALID_FITS.includes(wpSrc.fit) ? wpSrc.fit : (VALID_FITS.includes(wpBase.fit) ? wpBase.fit : 'cover'),
    },
  };
}

export function atomicWriteFile(filePath, content) {
  const dir = dirname(filePath);
  mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`;
  writeFileSync(tmpPath, content, 'utf8');
  renameSync(tmpPath, filePath);
}

export function loadSettings(filePath = resolveSettingsPath()) {
  if (!existsSync(filePath)) {
    return sanitizeSettings({}, DEFAULT_SETTINGS);
  }
  try {
    const parsed = JSON.parse(readFileSync(filePath, 'utf8'));
    return sanitizeSettings(parsed, DEFAULT_SETTINGS);
  } catch {
    return sanitizeSettings({}, DEFAULT_SETTINGS);
  }
}

export function saveSettings(nextSettings, filePath = resolveSettingsPath()) {
  const current = loadSettings(filePath);
  const merged = sanitizeSettings(nextSettings, current);
  atomicWriteFile(filePath, `${JSON.stringify(merged, null, 2)}\n`);
  return merged;
}
