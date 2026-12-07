// Keep the selected video in the desktop renderer's local storage partition.
const WALLPAPER_VIDEO_STORE = 'wallpaper';
const WALLPAPER_VIDEO_KEY = 'active-video';

function openWallpaperVideoStore(win) {
  return new Promise((resolve, reject) => {
    const request = win.indexedDB.open('ccp-wallpaper-videos', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(WALLPAPER_VIDEO_STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withWallpaperVideoStore(win, mode, operation) {
  const db = await openWallpaperVideoStore(win);
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(WALLPAPER_VIDEO_STORE, mode);
      const request = operation(transaction.objectStore(WALLPAPER_VIDEO_STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

export async function saveWallpaperVideo(win, file) {
  const id = win.crypto.randomUUID();
  await withWallpaperVideoStore(win, 'readwrite', store => store.put({ id, file }, WALLPAPER_VIDEO_KEY));
  return id;
}

export async function readWallpaperVideo(win, id) {
  const entry = await withWallpaperVideoStore(win, 'readonly', store => store.get(WALLPAPER_VIDEO_KEY));
  return entry?.id === id ? entry.file : null;
}

export function removeWallpaperVideo(win) {
  return withWallpaperVideoStore(win, 'readwrite', store => store.delete(WALLPAPER_VIDEO_KEY));
}
