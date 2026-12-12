import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  DEFAULT_SETTINGS,
  loadSettings,
  resolveSettingsPath,
  sanitizeSettings,
  saveSettings,
} from '../src/config.mjs';

test('sanitizeSettings clamps numeric bounds and rejects invalid enums/urls', () => {
  const dirty = {
    theme: 'neon-pink',
    palette: 'unknown',
    accent: 'green',
    glassStrength: 99,
    snowDensity: 120,
    petSkins: { orange: 'duck', lilac: 'unknown', prism: { toString: null } },
    chatWidthPercent: 12,
    codeCollapseLines: 500,
    sendShortcutMode: 'alt-s',
    wallpaper: {
      enabled: true,
      dataUrl: 'javascript:alert(1)',
      videoId: 'https://example.test/video.mp4',
      opacity: 5,
      blur: -10,
      dim: 2,
      fit: 'stretch',
    },
    quickPrompts: [
      { label: '', text: 'ignored empty label' },
      { label: '审查', text: '请帮我做一次彻底的 code review。' },
    ],
  };

  const clean = sanitizeSettings(dirty);
  assert.equal(clean.theme, 'auto');
  assert.equal(clean.palette, 'obsidian');
  assert.equal(clean.accent, 'prism');
  assert.equal(clean.glassStrength, 1);
  assert.equal(clean.snowDensity, 100);
  assert.deepEqual(clean.petSkins, { orange: 'duck', lilac: 'rabbit', prism: 'robot' });
  assert.equal(clean.chatWidthPercent, 50);
  assert.equal(clean.codeCollapseLines, 80);
  assert.equal(clean.sendShortcutMode, 'default');
  assert.equal(clean.wallpaper.dataUrl, '');
  assert.equal(clean.wallpaper.videoId, '');
  assert.equal(clean.wallpaper.opacity, 0.9);
  assert.equal(clean.wallpaper.blur, 0);
  assert.equal(clean.wallpaper.dim, 0.9);
  assert.equal(clean.wallpaper.fit, 'cover');
  assert.equal(clean.quickPrompts.length, 1);
  assert.equal(clean.quickPrompts[0].label, '审查');
});

test('sanitizeSettings preserves valid base64 wallpaper dataUrl', () => {
  const validPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const clean = sanitizeSettings({
    wallpaper: { enabled: true, name: 'bg.png', dataUrl: validPng, blur: 16 },
  });
  assert.equal(clean.wallpaper.enabled, true);
  assert.equal(clean.wallpaper.prismFrame, true);
  assert.equal(clean.wallpaper.dataUrl, validPng);
  assert.equal(clean.wallpaper.blur, 16);
});

test('Woodfish settings merge without overwriting the existing theme or wallpaper', () => {
  const previous = sanitizeSettings({
    theme: 'dark',
    palette: 'woodfish-nord',
    woodfish: { streamCaret: false },
    wallpaper: { preset: 'aurora', dim: 0, prismFrame: false },
  });
  const next = sanitizeSettings({
    woodfish: { particleDensity: 200, glass: false },
    wallpaper: { saturation: 320 },
  }, previous);
  assert.equal(next.palette, 'woodfish-nord');
  assert.equal(next.theme, 'dark');
  assert.equal(next.woodfish.glass, false);
  assert.equal(next.woodfish.streamCaret, false);
  assert.equal(next.woodfish.particleDensity, 100);
  assert.equal(next.wallpaper.preset, 'aurora');
  assert.equal(next.wallpaper.prismFrame, false);
  assert.equal(next.wallpaper.dim, 0);
  assert.equal(next.wallpaper.saturation, 200);
  assert.equal(next.quickPromptsEnabled, false);
});

test('saveSettings and loadSettings roundtrip atomically using CCP_HOME', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ccp-cfg-'));
  try {
    const file = resolveSettingsPath({ CCP_HOME: dir });
    const initial = loadSettings(file);
    assert.equal(initial.palette, DEFAULT_SETTINGS.palette);

    const saved = saveSettings({
      theme: 'light', accent: 'iris', chatWidthPercent: 84, snowDensity: 0,
      petSkins: { orange: 'powertools-cat', prism: 'powertools-clawd' },
      wallpaper: { videoId: '1a2b3c4d-5678-4abc-8901-0123456789ab', name: 'loop.webm' },
    }, file);
    assert.equal(saved.theme, 'light');
    assert.equal(saved.accent, 'iris');
    assert.equal(saved.chatWidthPercent, 84);

    const reloaded = loadSettings(file);
    assert.equal(reloaded.theme, 'light');
    assert.equal(reloaded.accent, 'iris');
    assert.equal(reloaded.chatWidthPercent, 84);
    assert.equal(reloaded.snowDensity, 0);
    assert.equal(reloaded.wallpaper.videoId, saved.wallpaper.videoId);
    assert.equal(reloaded.wallpaper.name, 'loop.webm');
    assert.deepEqual(reloaded.petSkins, { orange: 'powertools-cat', lilac: 'rabbit', prism: 'powertools-clawd' });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
