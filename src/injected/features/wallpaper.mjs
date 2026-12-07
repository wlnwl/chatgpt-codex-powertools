export function createWallpaperController({ doc, win, dom }) {
  const ROOT_ID = 'ccp-wallpaper-root';
  let rootEl = null;
  let imgEl = null;
  let presetEl = null;
  let videoEl = null;
  let currentVideoId = null;
  let videoObjectUrl = null;
  const reducedMotion = win.matchMedia?.('(prefers-reduced-motion: reduce)');

  function syncPlayback() {
    if (!videoEl || !videoObjectUrl) return;
    videoEl.autoplay = !doc.hidden && !reducedMotion?.matches;
    if (!videoEl.autoplay) videoEl.pause();
    else if (videoEl.paused) videoEl.play().catch(() => {});
  }

  doc.addEventListener?.('visibilitychange', syncPlayback);
  reducedMotion?.addEventListener?.('change', syncPlayback);

  function removeVideo() {
    if (!videoEl) return;
    currentVideoId = null;
    videoEl.pause();
    videoEl.removeAttribute('src');
    videoEl.load();
    videoEl.remove();
    videoEl = null;
    if (videoObjectUrl) win.URL.revokeObjectURL(videoObjectUrl);
    videoObjectUrl = null;
  }

  async function showVideo(id) {
    if (currentVideoId === id) return;
    removeVideo();
    currentVideoId = id;
    const element = dom.el('video', { className: 'ccp-wp-media ccp-wp-video', muted: true, loop: true, playsinline: true, preload: 'auto' });
    element.muted = true;
    videoEl = element;
    rootEl.insertBefore(element, presetEl);
    const blob = await readWallpaperVideo(win, id);
    if (!blob || videoEl !== element) return;
    videoObjectUrl = win.URL.createObjectURL(blob);
    element.addEventListener('loadeddata', () => {
      if (videoEl === element) doc.documentElement.setAttribute('data-ccp-wallpaper', 'on');
    }, { once: true });
    element.src = videoObjectUrl;
    syncPlayback();
  }

  function ensureRoot() {
    const existing = doc.getElementById(ROOT_ID);
    if (existing) {
      rootEl = existing;
      imgEl = existing.querySelector('.ccp-wp-image');
      presetEl = existing.querySelector('.ccp-wp-preset');
      return existing;
    }
    imgEl = dom.el('img', { className: 'ccp-wp-media ccp-wp-image', alt: '' });
    presetEl = dom.el('div', { className: 'ccp-wp-media ccp-wp-preset' });
    const dimEl = dom.el('div', { className: 'ccp-wp-dim' });
    rootEl = dom.el('div', { id: ROOT_ID, dataset: { ccpUi: '1' }, 'aria-hidden': 'true' }, [imgEl, videoEl, presetEl, dimEl]);
    const host = doc.body || doc.documentElement;
    if (host) host.insertBefore(rootEl, host.firstChild);
    return rootEl;
  }

  function apply(settings) {
    const html = doc.documentElement;
    const wp = settings?.wallpaper || {};
    if (!html) return;
    const videoId = html.dataset.ccpSurface === 'codex' ? wp.videoId : '';
    const preset = !videoId && Object.hasOwn(PRISM_WALLPAPER_PRESETS, wp.preset) ? PRISM_WALLPAPER_PRESETS[wp.preset] : null;
    const active = Boolean(settings?.enabled && wp.enabled && (videoId || preset || wp.dataUrl));
    const videoReady = currentVideoId === videoId && videoEl?.readyState >= 2;
    html.setAttribute('data-ccp-wallpaper', active && (!videoId || videoReady) ? 'on' : 'off');

    const root = ensureRoot();
    if (!active || !videoId) removeVideo();
    if (!active) {
      if (imgEl && imgEl.getAttribute('src')) imgEl.removeAttribute('src');
      return;
    }

    const blur = Math.max(0, Math.min(32, Number(wp.blur) || 0));
    const opacity = Math.max(0.05, Math.min(0.9, Number(wp.opacity) || 0.26));
    const dim = Math.max(0, Math.min(0.9, Number(wp.dim ?? 0.48)));
    const fit = wp.fit === 'contain' ? 'contain' : 'cover';

    html.style.setProperty('--ccp-wp-opacity', String(opacity));
    html.style.setProperty('--ccp-wp-filter', `blur(${blur}px) saturate(${Number(wp.saturation ?? 100)}%)`);
    html.style.setProperty('--ccp-wp-pad', `${Math.ceil(blur * 1.5)}px`);
    html.style.setProperty('--ccp-wp-dim', String(dim));
    html.style.setProperty('--ccp-wp-fit', fit);

    presetEl.hidden = !preset;
    if (preset) presetEl.style.backgroundImage = preset.background;
    imgEl.hidden = Boolean(preset || videoId);
    if (imgEl.hidden && imgEl.hasAttribute('src')) {
      imgEl.removeAttribute('src');
    } else if (!imgEl.hidden && imgEl.getAttribute('src') !== wp.dataUrl) {
      imgEl.setAttribute('src', wp.dataUrl);
    }
    if (videoId) showVideo(videoId).catch(error => {
      console.warn('[ccp] 读取视频壁纸失败', error);
    });
    if (root && !root.isConnected) {
      const host = doc.body || doc.documentElement;
      if (host) host.insertBefore(root, host.firstChild);
    }
  }

  function destroy() {
    doc.removeEventListener?.('visibilitychange', syncPlayback);
    reducedMotion?.removeEventListener?.('change', syncPlayback);
    removeVideo();
    const html = doc.documentElement;
    if (html) html.removeAttribute('data-ccp-wallpaper');
    if (rootEl && rootEl.parentNode) rootEl.parentNode.removeChild(rootEl);
    rootEl = null;
    imgEl = null;
    presetEl = null;
  }

  return { apply, destroy };
}

export function compressWallpaperFile(file, doc) {
  return new Promise((resolve, reject) => {
    if (!file) return reject(new Error('No file selected'));
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('读取图片文件失败'));
    reader.onload = () => {
      const rawUrl = String(reader.result || '');
      if (rawUrl.length <= 1.2 * 1024 * 1024 || typeof Image === 'undefined') {
        return resolve({ dataUrl: rawUrl, name: file.name || 'wallpaper' });
      }
      const img = new Image();
      img.onload = () => {
        try {
          const maxW = 1920;
          const maxH = 1080;
          let w = img.naturalWidth || maxW;
          let h = img.naturalHeight || maxH;
          const ratio = Math.min(1, maxW / w, maxH / h);
          w = Math.max(1, Math.round(w * ratio));
          h = Math.max(1, Math.round(h * ratio));
          const canvas = doc.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          const out = canvas.toDataURL('image/webp', 0.86);
          resolve({ dataUrl: out, name: file.name || 'wallpaper' });
        } catch {
          resolve({ dataUrl: rawUrl, name: file.name || 'wallpaper' });
        }
      };
      img.onerror = () => resolve({ dataUrl: rawUrl, name: file.name || 'wallpaper' });
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}
