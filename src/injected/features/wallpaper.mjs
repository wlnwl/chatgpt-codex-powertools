export function createWallpaperController({ doc, win, dom }) {
  const ROOT_ID = 'ccp-wallpaper-root';
  let rootEl = null;
  let sceneEl = null;
  let frameEl = null;
  let glintEl = null;
  let imgEl = null;
  let presetEl = null;
  let videoEl = null;
  let currentVideoId = null;
  let videoObjectUrl = null;
  let staticMode = false;
  let appliedSettings;
  let followPointer = false;
  let tracking = false;
  let pending = null;
  let halfWidth, halfHeight, x, y;
  const reducedMotion = win.matchMedia?.('(prefers-reduced-motion: reduce)');

  function sizeViewport() {
    halfWidth = win.innerWidth / 2;
    halfHeight = win.innerHeight / 2;
  }

  function drawPose() {
    pending = null;
    // Move only the wallpaper and the reflected light, never the application shell.
    const tilt = `perspective(max(135vw, 145vh, 1100px)) rotateX(${(y * 0.75 - 0.22).toFixed(3)}deg) rotateY(${(0.26 - x * 1.05).toFixed(3)}deg)`;
    frameEl.style.transform = tilt;
    sceneEl.style.transform = `${tilt} translate3d(${(-6 * x).toFixed(2)}px, ${(-4 * y).toFixed(2)}px, 0)`;
    glintEl.style.transform = `translateX(${(x * 140).toFixed(1)}%)`;
  }

  function movePointer(event) {
    if (event.pointerType === 'touch' || event.buttons) return;
    x = Math.max(-1, Math.min(1, event.clientX / halfWidth - 1));
    y = Math.max(-1, Math.min(1, event.clientY / halfHeight - 1));
    if (pending === null) pending = win.requestAnimationFrame(drawPose);
  }

  function resetPose() {
    if (pending !== null) win.cancelAnimationFrame(pending);
    pending = null;
    frameEl.style.transform = sceneEl.style.transform = glintEl.style.transform = '';
  }

  function syncFrameMotion() {
    const animate = followPointer && !doc.hidden && !reducedMotion?.matches &&
      doc.documentElement.getAttribute('data-reduced-motion') !== 'true';
    if (tracking === animate) return;
    tracking = animate;
    rootEl.dataset.motion = animate ? 'on' : 'off';
    if (animate) {
      sizeViewport();
      win.addEventListener('resize', sizeViewport);
      win.addEventListener('pointermove', movePointer, { passive: true });
      doc.addEventListener('pointerleave', resetPose);
      win.addEventListener('blur', resetPose);
    } else {
      win.removeEventListener('resize', sizeViewport);
      win.removeEventListener('pointermove', movePointer);
      doc.removeEventListener?.('pointerleave', resetPose);
      win.removeEventListener('blur', resetPose);
      resetPose();
    }
  }

  function syncPlayback() {
    if (!videoEl || !videoObjectUrl) return;
    videoEl.autoplay = !staticMode && !doc.hidden && !reducedMotion?.matches;
    if (!videoEl.autoplay) videoEl.pause();
    else if (videoEl.paused) videoEl.play().catch(() => {});
  }

  function syncMotion() {
    syncFrameMotion();
    syncPlayback();
  }

  doc.addEventListener?.('visibilitychange', syncMotion);
  reducedMotion?.addEventListener?.('change', syncMotion);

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
    sceneEl.insertBefore(element, presetEl);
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
    if (rootEl) return;
    imgEl = dom.el('img', { className: 'ccp-wp-media ccp-wp-image', alt: '' });
    presetEl = dom.el('div', { className: 'ccp-wp-media ccp-wp-preset' });
    const dimEl = dom.el('div', { className: 'ccp-wp-dim' });
    sceneEl = dom.el('div', { className: 'ccp-wp-scene' }, [imgEl, presetEl]);
    glintEl = dom.el('div', { className: 'ccp-wp-glint' });
    const stars = [
      ['8%', '0%', 17], ['10%', '6px', 6], ['74%', '0%', 10],
      ['100%', '12%', 17], ['calc(100% - 6px)', '14%', 6], ['100%', '63%', 10],
      ['92%', '100%', 16], ['89%', 'calc(100% - 6px)', 6], ['27%', '100%', 10],
      ['0%', '78%', 15], ['6px', '76%', 6], ['0%', '34%', 10],
    ].map(([left, top, size], i) => dom.el('span', { className: 'ccp-wp-star', style: {
      left, top, width: size + 'px', height: size + 'px',
      animationDelay: -(i * 1.73) + 's', animationDuration: 4.8 + (i % 4) * 0.9 + 's',
    } }));
    frameEl = dom.el('div', { className: 'ccp-wp-frame' }, [glintEl, stars]);
    rootEl = dom.el('div', { id: ROOT_ID, dataset: { ccpUi: '1' }, 'aria-hidden': 'true' }, [sceneEl, dimEl, frameEl]);
  }

  function apply(settings) {
    const html = doc.documentElement;
    const wp = settings?.wallpaper || {};
    if (!html) return;
    // Transcript mutations reuse the same settings. Avoid touching the media or HTML styles.
    if (settings === appliedSettings && rootEl?.isConnected) {
      syncFrameMotion();
      return;
    }
    appliedSettings = settings;
    staticMode = settings?.appearanceMotion === 'static';
    const videoId = html.dataset.ccpSurface === 'codex' ? wp.videoId : '';
    const preset = !videoId && Object.hasOwn(PRISM_WALLPAPER_PRESETS, wp.preset) ? PRISM_WALLPAPER_PRESETS[wp.preset] : null;
    const active = Boolean(settings?.enabled && wp.enabled && (videoId || preset || wp.dataUrl));
    const videoReady = currentVideoId === videoId && videoEl?.readyState >= 2;
    const state = active && (!videoId || videoReady) ? 'on' : 'off';
    if (html.getAttribute('data-ccp-wallpaper') !== state) html.setAttribute('data-ccp-wallpaper', state);

    if (!rootEl && !active) return;
    ensureRoot();
    // Fixed anchor positioning requires the frame to follow the workspace in DOM order.
    if (!rootEl.isConnected) (doc.body || html).appendChild(rootEl);
    const framed = active && wp.prismFrame !== false;
    rootEl.dataset.prism = framed ? 'on' : 'off';
    followPointer = framed && !staticMode && settings.appearanceMotion !== 'quiet';
    if (!active || !videoId) removeVideo();
    syncMotion();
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
  }

  function destroy() {
    doc.removeEventListener?.('visibilitychange', syncMotion);
    reducedMotion?.removeEventListener?.('change', syncMotion);
    removeVideo();
    followPointer = false;
    syncFrameMotion();
    const html = doc.documentElement;
    if (html) html.removeAttribute('data-ccp-wallpaper');
    if (rootEl && rootEl.parentNode) rootEl.parentNode.removeChild(rootEl);
    rootEl = null;
    sceneEl = frameEl = glintEl = null;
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
