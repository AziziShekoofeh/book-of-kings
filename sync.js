/* ==========================================================================
   Book of Kings — PWA Install Prompt + Optional Google Drive AppData Sync
   100% client-side (zero backend server required). User progress & bookmarks
   stay strictly private inside their own Google Drive appDataFolder.
   ========================================================================== */

(function (global) {
  'use strict';

  const STORAGE_BANNER_DISMISS = 'ferdowsi_banner_dismiss_v1';
  const STORAGE_DRIVE_META = 'ferdowsi_drive_meta_v1';
  const DRIVE_FILE_NAME = 'book_of_kings_state.json';
  const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';

  // Optional: set your free Google Cloud OAuth 2.0 Web Client ID here
  // (Authorized JS origin: https://azizishekoofeh.github.io) to enable 1-tap Drive sync.
  const GOOGLE_CLIENT_ID = '';

  const installState = {
    deferredPrompt: null,
    isStandalone: Boolean(
      (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
      window.navigator.standalone === true
    ),
    isIOS: /iPhone|iPad|iPod/i.test(navigator.userAgent || ''),
    listeners: [],
  };

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installState.deferredPrompt = e;
    notifyInstallChange();
  });

  window.addEventListener('appinstalled', () => {
    installState.deferredPrompt = null;
    installState.isStandalone = true;
    dismissBanner('install');
    notifyInstallChange();
  });

  function notifyInstallChange() {
    installState.listeners.forEach((fn) => {
      try { fn(); } catch (_) {}
    });
  }

  function onInstallChange(fn) {
    installState.listeners.push(fn);
  }

  function getDismissed() {
    try { return JSON.parse(localStorage.getItem(STORAGE_BANNER_DISMISS) || '{}'); }
    catch (_) { return {}; }
  }

  function dismissBanner(key) {
    const d = getDismissed();
    d[key] = Date.now();
    try { localStorage.setItem(STORAGE_BANNER_DISMISS, JSON.stringify(d)); } catch (_) {}
  }

  function isBannerDismissed(key) {
    return Boolean(getDismissed()[key]);
  }

  function shouldShowInstallCard() {
    if (installState.isStandalone) return false;
    if (isBannerDismissed('install')) return false;
    // Show on mobile browsers or whenever Chrome fires beforeinstallprompt
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '') || window.innerWidth <= 768;
    return Boolean(installState.deferredPrompt || isMobile);
  }

  async function triggerInstall() {
    if (installState.deferredPrompt) {
      const promptEv = installState.deferredPrompt;
      installState.deferredPrompt = null;
      promptEv.prompt();
      const choice = await promptEv.userChoice;
      notifyInstallChange();
      return { status: choice && choice.outcome === 'accepted' ? 'installed' : 'dismissed' };
    }
    if (installState.isIOS) {
      return { status: 'ios_guide' };
    }
    return { status: 'chrome_guide' };
  }

  // ---------- Optional Google Drive AppData Sync ----------
  let accessToken = null;
  let tokenExpiresAt = 0;
  let gisLoaded = false;

  function getDriveMeta() {
    try { return JSON.parse(localStorage.getItem(STORAGE_DRIVE_META) || '{}'); }
    catch (_) { return {}; }
  }

  function saveDriveMeta(meta) {
    try { localStorage.setItem(STORAGE_DRIVE_META, JSON.stringify(meta)); } catch (_) {}
  }

  function getClientId() {
    const meta = getDriveMeta();
    return meta.clientId || GOOGLE_CLIENT_ID || '';
  }

  function setCustomClientId(cid) {
    const meta = getDriveMeta();
    meta.clientId = String(cid || '').trim();
    saveDriveMeta(meta);
  }

  function loadGisScript() {
    if (gisLoaded || (window.google && window.google.accounts && window.google.accounts.oauth2)) {
      gisLoaded = true;
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.defer = true;
      s.onload = () => { gisLoaded = true; resolve(); };
      s.onerror = () => reject(new Error('بارگذاری سرویس ورود گوگل ناموفق بود'));
      document.head.appendChild(s);
    });
  }

  async function ensureToken(interactive) {
    if (accessToken && Date.now() < tokenExpiresAt - 30000) return accessToken;
    const clientId = getClientId();
    if (!clientId) throw new Error('NO_CLIENT_ID');
    await loadGisScript();
    return new Promise((resolve, reject) => {
      const client = window.google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: DRIVE_SCOPE,
        callback: (resp) => {
          if (resp && resp.access_token) {
            accessToken = resp.access_token;
            tokenExpiresAt = Date.now() + (Number(resp.expires_in) || 3500) * 1000;
            const meta = getDriveMeta();
            meta.connected = true;
            saveDriveMeta(meta);
            resolve(accessToken);
          } else {
            reject(new Error(resp && resp.error ? resp.error : 'ورود به گوگل لغو شد'));
          }
        },
      });
      client.requestAccessToken({ prompt: interactive ? 'consent' : '' });
    });
  }

  async function findDriveFileId(token) {
    const url = `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=name='${DRIVE_FILE_NAME}' and trashed=false&fields=files(id,modifiedTime)`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) throw new Error('خطا در خواندن گوگل درایو');
    const data = await res.json();
    return data.files && data.files[0] ? data.files[0].id : null;
  }

  async function syncWithDrive(localPayload, interactive) {
    const token = await ensureToken(interactive);
    const fileId = await findDriveFileId(token);
    let remote = null;
    if (fileId) {
      const dl = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (dl.ok) {
        try { remote = await dl.json(); } catch (_) {}
      }
    }

    // Merge local & remote (keep newest timestamp per episode + union of bookmarks)
    const merged = mergePayloads(localPayload, remote);
    const body = JSON.stringify(merged);

    if (fileId) {
      const up = await fetch(
        `https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=media`,
        {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body,
        }
      );
      if (!up.ok) throw new Error('خطا در ذخیره روی گوگل درایو');
    } else {
      const boundary = 'ferdowsi_sync_boundary';
      const metaPart = JSON.stringify({ name: DRIVE_FILE_NAME, parents: ['appDataFolder'] });
      const multipart =
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metaPart}\r\n` +
        `--${boundary}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${boundary}--`;
      const up = await fetch(
        'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': `multipart/related; boundary=${boundary}`,
          },
          body: multipart,
        }
      );
      if (!up.ok) throw new Error('خطا در ساخت فایل همگام‌سازی در گوگل درایو');
    }

    const meta = getDriveMeta();
    meta.connected = true;
    meta.lastSync = Date.now();
    saveDriveMeta(meta);
    return merged;
  }

  function mergePayloads(localP, remoteP) {
    const out = {
      version: 1,
      updatedAt: Date.now(),
      progress: { ...(remoteP && remoteP.progress ? remoteP.progress : {}) },
      bookmarks: { ...(remoteP && remoteP.bookmarks ? remoteP.bookmarks : {}) },
      prefs: { ...(remoteP && remoteP.prefs ? remoteP.prefs : {}), ...(localP && localP.prefs ? localP.prefs : {}) },
    };
    if (localP && localP.progress) {
      Object.entries(localP.progress).forEach(([epId, info]) => {
        const prev = out.progress[epId];
        if (!prev || (info && info.updatedAt >= (prev.updatedAt || 0))) {
          out.progress[epId] = info;
        }
      });
    }
    if (localP && localP.bookmarks) {
      Object.entries(localP.bookmarks).forEach(([epId, arr]) => {
        const set = new Set([...(out.bookmarks[epId] || []), ...(arr || [])]);
        out.bookmarks[epId] = Array.from(set);
      });
    }
    return out;
  }

  function exportBackupFile(payload) {
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ferdowsi-khani-backup.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  global.FerdowsiSync = {
    installState,
    onInstallChange,
    shouldShowInstallCard,
    isBannerDismissed,
    dismissBanner,
    triggerInstall,
    getDriveMeta,
    getClientId,
    setCustomClientId,
    syncWithDrive,
    mergePayloads,
    exportBackupFile,
  };
})(window);
