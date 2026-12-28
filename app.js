/* ==========================================================================
   Book of Kings (فردوسی‌خوانی) — Ketabjibi-Inspired Editorial Mobile PWA
   Shell Navigation (Home / All / Library / Search) + Synced Shahnameh Reader
   Built-in Audio + MediaSession + Wake Lock + Install Prompt + Drive Sync
   ========================================================================== */

(function () {
  'use strict';

  const STORAGE_PREFS = 'ferdowsi_prefs_v1';
  const STORAGE_PROG = 'ferdowsi_progress_v1';
  const STORAGE_MARKS = 'ferdowsi_bookmarks_v1';
  const STORAGE_MARK_TEXT = 'ferdowsi_bookmark_meta_v1';
  const SPEEDS = [0.75, 1, 1.15, 1.25, 1.5, 1.75, 2];
  const FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

  const SCREEN_MODES = ['awake', 'poetry', 'pause', 'background'];
  const SCREEN_MODE_TOAST = {
    awake: 'صفحه هنگام پخش روشن می‌ماند',
    poetry: 'صفحه فقط هنگام ابیات شاهنامه روشن می‌ماند',
    pause: 'حالت مطالعه: توقف با خاموش شدن صفحه',
    background: 'پخش عادی در پس‌زمینه',
  };

  const Covers = window.FerdowsiCovers;
  const Sync = window.FerdowsiSync;

  const state = {
    catalog: null,
    episode: null,
    items: [],
    chapters: [],
    mode: 'shell',       // 'shell' | 'reader'
    shellTab: 'home',    // 'home' | 'all' | 'library' | 'search'
    view: 'stream',      // 'stream' | 'focus' | 'bookmarks' (inside reader)
    arcFilter: 'all',    // 'all' | arc.id
    globalSearch: '',
    filter: 'all',       // 'all' | 'v' | 'c'
    font: 'md',          // 'sm' | 'md' | 'lg'
    theme: 'light',
    screenMode: 'awake',
    showMeaning: false,
    speed: 1,
    manualOffset: 0,
    autoOffset: 0,
    search: '',
    activeId: null,
    autoFollow: true,
    isScrubbing: false,
    lastSaveTs: 0,
    lastVerseTs: 0,
    wakeLock: null,
    audioFallbackTried: false,
    bookmarks: {},       // { [epId]: number[] }
    bookmarkMeta: {},    // { [`${epId}:${cueId}`]: { epId, epTitle, id, n, m1, m2, a } }
    progress: {},        // { [epId]: { time, duration, updatedAt, chapter, excerpt, excerptType } }
  };

  // DOM References
  const audio = document.getElementById('audioPlayer');
  const elShellHeader = document.getElementById('shellHeader');
  const elReaderHeader = document.getElementById('readerHeader');
  const elShellBottom = document.getElementById('shellBottom');
  const elPlayerDock = document.getElementById('playerDock');

  const elHomeView = document.getElementById('homeView');
  const elAllView = document.getElementById('allEpisodesView');
  const elLibraryView = document.getElementById('libraryView');
  const elSearchView = document.getElementById('searchView');
  const elStreamView = document.getElementById('streamView');
  const elFocusView = document.getElementById('focusView');

  const elMiniWrap = document.getElementById('miniPlayerWrap');
  const elMiniPlayer = document.getElementById('miniPlayer');
  const elMiniArt = document.getElementById('miniArt');
  const elMiniTitle = document.getElementById('miniTitle');
  const elMiniSub = document.getElementById('miniSub');
  const elMiniPlayBtn = document.getElementById('btnMiniPlay');
  const elMiniPlayGlyph = document.getElementById('miniPlayGlyph');

  const elBackToIndex = document.getElementById('btnBackToIndex');
  const elEpTitle = document.getElementById('episodeTitle');
  const elCurrentChap = document.getElementById('currentChapterName');
  const elFocusPrev = document.getElementById('focusPrev');
  const elFocusKind = document.getElementById('focusKind');
  const elFocusBody = document.getElementById('focusBody');
  const elFocusMeaning = document.getElementById('focusMeaning');
  const elFocusNext = document.getElementById('focusNext');
  const elNotice = document.getElementById('noticeBanner');
  const elNoticeText = document.getElementById('noticeText');
  const elNoticeBtn = document.getElementById('noticeAction');
  const elBackToLive = document.getElementById('btnBackToLive');
  const elScrubber = document.getElementById('scrubber');
  const elElapsed = document.getElementById('timeElapsed');
  const elRemaining = document.getElementById('timeRemaining');
  const elStatus = document.getElementById('audioStatus');
  const elPlayBtn = document.getElementById('btnPlay');
  const elPlayGlyph = document.getElementById('playGlyph');
  const elSpeedBtn = document.getElementById('btnSpeed');
  const elMeaningBtn = document.getElementById('btnMeaningQuick');
  const elScreenModeBtn = document.getElementById('btnScreenMode');
  const elScreenModeIcon = document.getElementById('screenModeIcon');
  const elScreenModeHint = document.getElementById('screenModeHint');
  const elSearchBar = document.getElementById('searchBar');
  const elSearchInput = document.getElementById('searchInput');
  const elSearchClear = document.getElementById('btnSearchClear');
  const elSearchMeta = document.getElementById('searchMeta');

  const elBackdrop = document.getElementById('sheetBackdrop');
  const elSheetChapters = document.getElementById('sheetChapters');
  const elSheetSettings = document.getElementById('sheetSettings');
  const elSheetSync = document.getElementById('sheetSync');
  const elChaptersList = document.getElementById('chaptersList');
  const elOffsetReadout = document.getElementById('offsetReadout');
  const elDriveSection = document.getElementById('driveSyncSection');
  const elDriveStatus = document.getElementById('driveStatusLine');
  const elToast = document.getElementById('toast');

  // ---------- Utilities ----------
  function toFa(val) {
    return String(val).replace(/\d/g, (d) => FA_DIGITS[Number(d)]);
  }

  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function normSearch(s) {
    return String(s || '')
      .replace(/[\u064B-\u065F\u0670\u0640\u200c\u200d]/g, '')
      .replace(/ي/g, 'ی')
      .replace(/ك/g, 'ک')
      .replace(/[أإآ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .toLowerCase()
      .trim();
  }

  function fmtClock(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    const mm = String(m).padStart(2, '0');
    const ss = String(r).padStart(2, '0');
    return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  function fmtRemainingFa(sec) {
    const mins = Math.max(1, Math.round(sec / 60));
    if (mins >= 60) {
      const h = Math.floor(mins / 60);
      const m = mins % 60;
      if (m < 10) return `حدود ${toFa(h)} ساعت مانده`;
      return `حدود ${toFa(h)} ساعت و ${toFa(m)} دقیقه مانده`;
    }
    return `حدود ${toFa(mins)} دقیقه مانده`;
  }

  let toastTimer = null;
  function showToast(msg) {
    elToast.textContent = msg;
    elToast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => elToast.classList.remove('is-visible'), 2500);
  }

  // ---------- Screen Wake Lock & Study Mode ----------
  async function acquireWakeLock() {
    if (!('wakeLock' in navigator) || document.hidden || state.wakeLock) return;
    try {
      const sentinel = await navigator.wakeLock.request('screen');
      state.wakeLock = sentinel;
      sentinel.addEventListener('release', () => {
        if (state.wakeLock === sentinel) state.wakeLock = null;
      });
    } catch (_) {}
  }

  async function releaseWakeLock() {
    if (!state.wakeLock) return;
    const s = state.wakeLock;
    state.wakeLock = null;
    try { await s.release(); } catch (_) {}
  }

  function updateScreenWakeLock(activeItem) {
    if (audio.paused || document.hidden) {
      releaseWakeLock();
      return;
    }
    if (state.screenMode === 'awake') {
      acquireWakeLock();
    } else if (state.screenMode === 'poetry') {
      const now = Date.now();
      if (activeItem && activeItem.t === 'v') {
        state.lastVerseTs = now;
        acquireWakeLock();
      } else if (now - state.lastVerseTs <= 15000) {
        acquireWakeLock();
      } else {
        releaseWakeLock();
      }
    } else {
      releaseWakeLock();
    }
  }

  // ---------- Persistence ----------
  function loadStorage() {
    try {
      const p = JSON.parse(localStorage.getItem(STORAGE_PREFS) || '{}');
      const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
      state.theme = p.theme || (prefersDark ? 'dark' : 'light');
      state.font = p.font || 'md';
      state.showMeaning = Boolean(p.showMeaning);
      state.speed = SPEEDS.includes(p.speed) ? p.speed : 1;
      state.filter = ['all', 'v', 'c'].includes(p.filter) ? p.filter : 'all';
      state.screenMode = SCREEN_MODES.includes(p.screenMode) ? p.screenMode : 'awake';
    } catch (_) {}
    try { state.progress = JSON.parse(localStorage.getItem(STORAGE_PROG) || '{}'); } catch (_) {}
    try { state.bookmarks = JSON.parse(localStorage.getItem(STORAGE_MARKS) || '{}'); } catch (_) {}
    try { state.bookmarkMeta = JSON.parse(localStorage.getItem(STORAGE_MARK_TEXT) || '{}'); } catch (_) {}
  }

  function savePrefs() {
    try {
      localStorage.setItem(STORAGE_PREFS, JSON.stringify({
        theme: state.theme,
        font: state.font,
        showMeaning: state.showMeaning,
        speed: state.speed,
        filter: state.filter,
        screenMode: state.screenMode,
      }));
    } catch (_) {}
  }

  function saveProgress(force) {
    if (!state.episode) return;
    const now = Date.now();
    if (!force && now - state.lastSaveTs < 2000) return;
    state.lastSaveTs = now;
    const epTime = Math.max(0, audioToItemTime(audio.currentTime || 0));
    const idx = findActiveIndex(epTime);
    const cur = state.items[idx];
    const ch = cur ? state.chapters.find((c) => c.id === cur.s) : null;
    let excerpt = '';
    let excerptType = 'c';
    if (cur) {
      if (cur.t === 'v') {
        excerpt = `${cur.m1}\n${cur.m2}`;
        excerptType = 'v';
      } else {
        excerpt = cur.txt;
        excerptType = 'c';
      }
    }
    state.progress[state.episode.id] = {
      time: Math.round(epTime * 10) / 10,
      duration: state.episode.episodeDuration || audio.duration || 0,
      updatedAt: now,
      chapter: ch ? ch.title : '',
      excerpt,
      excerptType,
    };
    try {
      localStorage.setItem(STORAGE_PROG, JSON.stringify(state.progress));
    } catch (_) {}
  }

  function saveBookmarks() {
    try {
      localStorage.setItem(STORAGE_MARKS, JSON.stringify(state.bookmarks));
      localStorage.setItem(STORAGE_MARK_TEXT, JSON.stringify(state.bookmarkMeta));
    } catch (_) {}
  }

  function isBookmarked(itemId) {
    if (!state.episode) return false;
    const list = state.bookmarks[state.episode.id] || [];
    return list.includes(itemId);
  }

  function toggleBookmark(item) {
    if (!state.episode || !item) return;
    const epId = state.episode.id;
    const list = new Set(state.bookmarks[epId] || []);
    const key = `${epId}:${item.id}`;
    if (list.has(item.id)) {
      list.delete(item.id);
      delete state.bookmarkMeta[key];
      showToast('نشان بیت برداشته شد');
    } else {
      list.add(item.id);
      state.bookmarkMeta[key] = {
        epId,
        epTitle: state.episode.title,
        id: item.id,
        n: item.n,
        m1: item.m1 || '',
        m2: item.m2 || '',
        a: item.a || 0,
      };
      showToast('بیت در کتابخانهٔ من ذخیره شد');
    }
    state.bookmarks[epId] = Array.from(list);
    saveBookmarks();
    renderStream();
  }

  function buildSyncPayload() {
    return {
      version: 1,
      updatedAt: Date.now(),
      progress: state.progress,
      bookmarks: state.bookmarks,
      bookmarkMeta: state.bookmarkMeta,
      prefs: {
        theme: state.theme,
        font: state.font,
        showMeaning: state.showMeaning,
        speed: state.speed,
        screenMode: state.screenMode,
      },
    };
  }

  function applySyncedPayload(merged) {
    if (!merged) return;
    if (merged.progress) state.progress = merged.progress;
    if (merged.bookmarks) state.bookmarks = merged.bookmarks;
    if (merged.bookmarkMeta) state.bookmarkMeta = { ...state.bookmarkMeta, ...merged.bookmarkMeta };
    try {
      localStorage.setItem(STORAGE_PROG, JSON.stringify(state.progress));
      localStorage.setItem(STORAGE_MARKS, JSON.stringify(state.bookmarks));
      localStorage.setItem(STORAGE_MARK_TEXT, JSON.stringify(state.bookmarkMeta));
    } catch (_) {}
    renderCurrentView();
  }

  function applyPrefsToDOM() {
    document.documentElement.dataset.theme = state.theme;
    document.documentElement.dataset.font = state.font;
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.content = state.theme === 'dark' ? '#141815' : '#d9dfd9';
    audio.playbackRate = state.speed;
    elSpeedBtn.textContent = `${state.speed}×`;
    elMeaningBtn.classList.toggle('is-active', state.showMeaning);

    document.querySelectorAll('.filter-opt').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.filter === state.filter);
    });
    document.querySelectorAll('.font-opt').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.font === state.font);
    });
    document.querySelectorAll('.screen-opt').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.screen === state.screenMode);
    });
    if (elScreenModeBtn && elScreenModeIcon) {
      const icons = {
        awake: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4" stroke-linecap="round"/><circle cx="12" cy="10" r="2.2" fill="currentColor" stroke="none"/>',
        poetry: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" stroke-linecap="round"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" stroke-linejoin="round"/>',
        pause: '<rect x="5" y="4" width="14" height="16" rx="2"/><path d="M10 9.5v5M14 9.5v5" stroke-linecap="round"/>',
        background: '<path d="M9 18V5l12-2v13" stroke-linecap="round" stroke-linejoin="round"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
      };
      elScreenModeIcon.innerHTML = icons[state.screenMode] || icons.awake;
      elScreenModeBtn.classList.toggle('is-active', state.screenMode === 'awake' || state.screenMode === 'poetry');
      elScreenModeBtn.title = SCREEN_MODE_TOAST[state.screenMode];
    }
    if (elScreenModeHint) elScreenModeHint.textContent = SCREEN_MODE_TOAST[state.screenMode];

    const themeSvg = state.theme === 'dark'
      ? '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" stroke-linecap="round"/>'
      : '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" stroke-linecap="round" stroke-linejoin="round"/>';
    document.querySelectorAll('.js-theme-icon').forEach((el) => { el.innerHTML = themeSvg; });

    elOffsetReadout.textContent = `${state.manualOffset > 0 ? '+' : ''}${state.manualOffset}s`;
  }

  // ---------- Time Mapping ----------
  function itemToAudioTime(itemTime) {
    return Math.max(0, itemTime + state.autoOffset - state.manualOffset);
  }
  function audioToItemTime(audioTime) {
    return Math.max(0, audioTime - state.autoOffset + state.manualOffset);
  }
  function displayClockForItem(itemTime) {
    return fmtClock(Math.max(0, itemTime));
  }

  // ---------- Navigation (Shell vs Reader) ----------
  function updateModeChrome() {
    const inReader = state.mode === 'reader';
    document.body.classList.toggle('mode-reader', inReader);
    document.body.classList.toggle('mode-shell', !inReader);

    elShellHeader.classList.toggle('is-hidden', inReader);
    elReaderHeader.classList.toggle('is-hidden', !inReader);
    elShellBottom.classList.toggle('is-hidden', inReader);
    elPlayerDock.classList.toggle('is-hidden', !inReader);

    elHomeView.classList.toggle('is-hidden', inReader || state.shellTab !== 'home');
    elAllView.classList.toggle('is-hidden', inReader || state.shellTab !== 'all');
    elLibraryView.classList.toggle('is-hidden', inReader || state.shellTab !== 'library');
    elSearchView.classList.toggle('is-hidden', inReader || state.shellTab !== 'search');

    if (!inReader) {
      elStreamView.classList.add('is-hidden');
      elFocusView.classList.remove('is-open');
      elSearchMeta.style.display = 'none';
      hideNotice();
      elBackToLive.classList.remove('is-visible');
    }

    document.querySelectorAll('.bnav-btn').forEach((btn) => {
      btn.classList.toggle('is-active', !inReader && btn.dataset.shell === state.shellTab);
    });
    document.querySelectorAll('[data-view]').forEach((b) => {
      const act = inReader && b.dataset.view === state.view;
      b.classList.toggle('is-active', act);
      b.setAttribute('aria-selected', String(act));
    });

    updateMiniPlayer();
  }

  function openShellTab(tabName, opts) {
    const wasReader = state.mode === 'reader';
    state.mode = 'shell';
    state.shellTab = tabName || 'home';
    updateModeChrome();
    renderCurrentView();
    window.scrollTo({ top: 0, behavior: 'instant' });

    if (!opts || !opts.fromPopState) {
      try {
        const url = new URL(window.location.href);
        url.searchParams.delete('ep');
        if (state.shellTab === 'home') url.searchParams.delete('view');
        else url.searchParams.set('view', state.shellTab);
        if (wasReader) history.replaceState({ mode: 'shell', tab: state.shellTab }, '', url);
        else history.replaceState({ mode: 'shell', tab: state.shellTab }, '', url);
      } catch (_) {}
    }
  }

  function openReader(viewName, opts) {
    const wasShell = state.mode !== 'reader';
    state.mode = 'reader';
    state.view = viewName || 'stream';
    updateModeChrome();
    renderStream();
    if (state.view === 'stream') {
      scrollGuard = false;
      state.autoFollow = true;
      elBackToLive.classList.remove('is-visible');
      syncActiveCue(true);
    }

    if ((!opts || !opts.fromPopState) && state.episode) {
      try {
        const url = new URL(window.location.href);
        url.searchParams.delete('view');
        url.searchParams.set('ep', state.episode.id);
        if (wasShell) history.pushState({ mode: 'reader', ep: state.episode.id }, '', url);
        else history.replaceState({ mode: 'reader', ep: state.episode.id }, '', url);
      } catch (_) {}
    }
  }

  function renderCurrentView() {
    if (state.mode === 'reader') {
      renderStream();
      return;
    }
    if (state.shellTab === 'home') renderHomeView();
    else if (state.shellTab === 'all') renderAllEpisodesView();
    else if (state.shellTab === 'library') renderLibraryView();
    else if (state.shellTab === 'search') renderSearchView();
    updateMiniPlayer();
  }

  function updateMiniPlayer() {
    if (!state.episode || state.mode === 'reader') {
      elMiniWrap.classList.add('is-hidden');
      return;
    }
    const prog = state.progress[state.episode.id];
    const hasPlayed = !audio.paused || (prog && prog.time > 3);
    if (!hasPlayed) {
      elMiniWrap.classList.add('is-hidden');
      return;
    }
    elMiniWrap.classList.remove('is-hidden');
    if (Covers) elMiniArt.innerHTML = Covers.renderCoverSvg(state.episode.id);
    elMiniTitle.textContent = state.episode.title;
    const epCur = Math.max(0, audioToItemTime(audio.currentTime || (prog ? prog.time : 0)));
    const epDur = state.episode.episodeDuration || 0;
    elMiniSub.innerHTML = `${!audio.paused ? 'در حال پخش · ' : ''}<span class="ltr-num">${fmtClock(epCur)} / ${fmtClock(epDur)}</span>`;
    updatePlayGlyph();
  }

  // ---------- Shell Views Rendering ----------
  function getLatestInProgressEpisode() {
    if (!state.catalog) return null;
    let bestEp = null;
    let bestTs = 0;
    state.catalog.episodes.forEach((ep) => {
      const p = state.progress[ep.id];
      if (p && p.time > 10 && p.time < (ep.duration || p.duration || 9999) - 25) {
        if ((p.updatedAt || 0) > bestTs) {
          bestTs = p.updatedAt || 0;
          bestEp = ep;
        }
      }
    });
    return bestEp;
  }

  function buildCreditsCard() {
    const credits = document.createElement('section');
    credits.className = 'credits-card';
    credits.setAttribute('aria-label', 'منابع و حقوق اثر');
    credits.innerHTML = `
      <h3>منابع، حقوق صوت و حمایت از سازنده</h3>
      <p><strong>صاحب امتیاز صوت و پادکست:</strong> دکتر امیر خادم — پادکست <a href="https://shows.acast.com/reading-ferdowsi" rel="noopener noreferrer">فردوسی‌خوانی (Reading Ferdowsi)</a>. این برنامه یک همراهِ متن‌باز، رایگان و غیررسمی است و <strong>هیچ فایل صوتی را میزبانی یا بازنشر نمی‌کند</strong>؛ صوت مستقیماً از فید رسمی پادکست پخش می‌شود و تمام حقوق صوت متعلق به دکتر امیر خادم است.</p>
      <p><strong>متن شاهنامه و معانی:</strong> شاهنامه حکیم ابوالقاسم فردوسی — منطبق با تصحیح <strong>دکتر جلال خالقی مطلق</strong> (انتشارات سخن) بر اساس قرائت <a href="https://shows.acast.com/reading-ferdowsi" rel="noopener noreferrer">پادکست فردوسی‌خوانی</a>، با کمک پایگاه <a href="https://ganjoor.net/ferdousi/shahname" rel="noopener noreferrer">گنجور</a>.</p>
      <div class="credits-links">
        <a class="credit-link is-primary" href="https://majera.xyz/" rel="noopener noreferrer">حمایت در سایت ماجرای ایران ↗</a>
        <a class="credit-link" href="https://shows.acast.com/reading-ferdowsi" rel="noopener noreferrer">صفحه رسمی فردوسی‌خوانی ↗</a>
        <a class="credit-link" href="https://www.instagram.com/majerayeiran/" rel="noopener noreferrer">اینستاگرام ماجرای ایران ↗</a>
      </div>
    `;
    return credits;
  }

  function buildSmartTopCard() {
    const resumeEp = getLatestInProgressEpisode();

    // Priority 1: Ketabjibi-style Paused Episode Continue Listening card (with exact paused couplet!)
    if (resumeEp) {
      const p = state.progress[resumeEp.id];
      const dur = resumeEp.duration || p.duration || 1;
      const pct = Math.min(99, Math.max(1, Math.round((p.time / dur) * 100)));
      const rem = Math.max(0, dur - p.time);
      const shortTitle = Covers ? Covers.getShortTitle(resumeEp) : resumeEp.title;
      const excerptHtml = p.excerpt
        ? escapeHtml(p.excerpt).replace(/\n/g, '<br/>') + '…'
        : escapeHtml(resumeEp.subtitle);

      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'continue-card';
      card.innerHTML = `
        <div class="continue-cover-box">
          <div class="continue-cover-art">${Covers ? Covers.renderCoverSvg(resumeEp.id) : ''}</div>
          <div class="continue-cover-cap">
            <div class="continue-cover-title">${escapeHtml(shortTitle)}</div>
            <div class="continue-cover-num">قسمت ${toFa(resumeEp.number)}</div>
          </div>
        </div>
        <div class="continue-body">
          <div class="continue-kicker">ادامهٔ شنیدن</div>
          <div class="continue-ep-title">${escapeHtml(resumeEp.title)}</div>
          ${p.chapter ? `<div class="continue-chap">${escapeHtml(p.chapter)}</div>` : ''}
          <p class="continue-excerpt">${excerptHtml}</p>
          <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
          <div class="continue-progress-meta">${toFa(pct)}٪ · ${fmtRemainingFa(rem)}</div>
        </div>
      `;
      card.addEventListener('click', async () => {
        if (!state.episode || state.episode.id !== resumeEp.id) await loadEpisode(resumeEp);
        openReader('stream');
      });
      return card;
    }

    // Priority 2: First-visit Install App Card
    if (Sync && Sync.shouldShowInstallCard()) {
      const card = document.createElement('div');
      card.className = 'smart-card';
      card.innerHTML = `
        <button class="smart-dismiss" type="button" aria-label="بستن">✕</button>
        <h2 class="smart-title">نصب فردوسی‌خوانی روی گوشی</h2>
        <p class="smart-desc">مثل یک اپلیکیشن واقعی روی صفحهٔ اصلی گوشی نصب می‌شود — تمام‌صفحه، با پخش پیوسته هنگام خاموش بودن صفحه و کنترل از قفل صفحه.</p>
        <div class="smart-footer">
          <button id="btnBannerInstall" class="pill-cta-btn" type="button">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M12 3v12m0 0-4-4m4 4 4-4M5 20h14" stroke-linecap="round" stroke-linejoin="round"/></svg>
            <span>نصب اپلیکیشن</span>
          </button>
        </div>
      `;
      card.querySelector('.smart-dismiss').addEventListener('click', () => {
        Sync.dismissBanner('install');
        renderHomeView();
      });
      card.querySelector('#btnBannerInstall').addEventListener('click', async () => {
        const res = await Sync.triggerInstall();
        if (res.status === 'installed') {
          showToast('برنامه با موفقیت روی گوشی نصب شد');
          renderHomeView();
        } else if (res.status === 'ios_guide') {
          showToast('در Safari روی Share بزنید و Add to Home Screen را انتخاب کنید');
        } else if (res.status === 'chrome_guide') {
          showToast('در منوی مرورگر (⋮) گزینهٔ Install app را بزنید');
        }
      });
      return card;
    }

    // Priority 3: Optional 1-Click Google Drive Progress Sync Card (only shown when OAuth Client ID is configured!)
    if (Sync && Sync.getClientId() && !Sync.isBannerDismissed('drive') && !Sync.getDriveMeta().connected) {
      const card = document.createElement('div');
      card.className = 'smart-card';
      card.innerHTML = `
        <button class="smart-dismiss" type="button" aria-label="بستن">✕</button>
        <h2 class="smart-title">ادامهٔ شنیدن روی دستگاه‌های دیگرتان</h2>
        <p class="smart-desc">اختیاری است. جای شنیدن و ابیات نشان‌شده‌تان فقط در گوگل درایو خودتان می‌ماند.</p>
        <div class="smart-footer">
          <button id="btnBannerDrive" class="pill-cta-btn" type="button">ذخیره در گوگل درایو من</button>
        </div>
      `;
      card.querySelector('.smart-dismiss').addEventListener('click', () => {
        Sync.dismissBanner('drive');
        renderHomeView();
      });
      card.querySelector('#btnBannerDrive').addEventListener('click', () => {
        triggerOneClickDriveSync();
      });
      return card;
    }

    return null;
  }

  function renderHomeView() {
    if (!state.catalog) return;
    const epMap = new Map(state.catalog.episodes.map((e) => [e.id, e]));
    const frag = document.createDocumentFragment();

    const topCard = buildSmartTopCard();
    if (topCard) frag.appendChild(topCard);

    // Shahnameh Story-Arc Horizontal Shelves
    const arcs = Covers ? Covers.STORY_ARCS : [];
    arcs.forEach((arc) => {
      const eps = arc.episodes.map((id) => epMap.get(id)).filter(Boolean);
      if (!eps.length) return;
      const block = document.createElement('section');
      block.className = 'shelf-block';
      block.innerHTML = `
        <div class="shelf-header">
          <button type="button" class="shelf-title-btn" data-open-arc="${arc.id}">
            <span>${escapeHtml(arc.title)}</span>
            <span class="chev">‹</span>
          </button>
        </div>
        <div class="shelf-scroll"></div>
      `;
      block.querySelector('[data-open-arc]').addEventListener('click', () => {
        state.arcFilter = arc.id;
        openShellTab('all');
      });
      const row = block.querySelector('.shelf-scroll');
      eps.forEach((ep) => {
        const prog = state.progress[ep.id];
        const pct = prog && prog.duration ? Math.min(100, Math.round((prog.time / prog.duration) * 100)) : 0;
        const isPlaying = state.episode && state.episode.id === ep.id && !audio.paused;
        const card = document.createElement('button');
        card.type = 'button';
        card.className = `story-card ${isPlaying ? 'is-playing' : ''}`;
        card.innerHTML = `
          <div class="story-card-cover">
            ${Covers ? Covers.renderCoverSvg(ep.id) : ''}
            ${pct > 0 ? `<div class="story-card-progress"><div style="width:${pct}%"></div></div>` : ''}
          </div>
          <div class="story-card-body">
            <div class="story-card-title">${escapeHtml(Covers ? Covers.getShortTitle(ep) : ep.title)}</div>
            <div class="story-card-meta">قسمت ${toFa(ep.number)} · <span class="ltr-num">${fmtClock(ep.duration)}</span></div>
          </div>
        `;
        card.addEventListener('click', async () => {
          if (!state.episode || state.episode.id !== ep.id) await loadEpisode(ep);
          openReader('stream');
        });
        row.appendChild(card);
      });
      frag.appendChild(block);
    });

    frag.appendChild(buildCreditsCard());
    elHomeView.innerHTML = '';
    elHomeView.appendChild(frag);
  }

  function renderEpisodeRowCard(ep) {
    const prog = state.progress[ep.id];
    const pct = prog && prog.duration ? Math.min(100, Math.round((prog.time / prog.duration) * 100)) : 0;
    const isCurrent = state.episode && state.episode.id === ep.id;
    const isPlaying = isCurrent && !audio.paused;
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `ep-card ${isPlaying ? 'is-current' : ''}`;
    card.innerHTML = `
      <div class="ep-thumb">${Covers ? Covers.renderCoverSvg(ep.id) : ''}</div>
      <div class="ep-card-body">
        <div class="ep-card-title">${escapeHtml(ep.title)}</div>
        <div class="ep-card-sub">${escapeHtml(ep.subtitle)}</div>
        <div class="ep-card-meta">
          <span class="ltr-num">${fmtClock(ep.duration)}</span>
          <span>·</span>
          <span>${toFa(ep.verses)} بیت</span>
          ${isPlaying ? '<span>·</span><span class="ep-playing-tag">در حال پخش</span>' : ''}
          ${pct > 2 ? `<span>·</span><span>${toFa(pct)}٪</span>` : ''}
        </div>
        ${pct > 0 ? `<div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>` : ''}
      </div>
    `;
    card.addEventListener('click', async () => {
      if (!state.episode || state.episode.id !== ep.id) await loadEpisode(ep);
      openReader('stream');
    });
    return card;
  }

  function renderAllEpisodesView() {
    if (!state.catalog) return;
    const frag = document.createDocumentFragment();
    const arcs = [{ id: 'all', title: 'همهٔ قسمت‌ها' }, ...(Covers ? Covers.STORY_ARCS : [])];

    const chips = document.createElement('div');
    chips.className = 'arc-chips';
    arcs.forEach((a) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `arc-chip ${state.arcFilter === a.id ? 'is-active' : ''}`;
      btn.textContent = a.title;
      btn.addEventListener('click', () => {
        state.arcFilter = a.id;
        renderAllEpisodesView();
      });
      chips.appendChild(btn);
    });
    frag.appendChild(chips);

    const activeArc = Covers ? Covers.STORY_ARCS.find((a) => a.id === state.arcFilter) : null;
    const eps = activeArc
      ? state.catalog.episodes.filter((e) => activeArc.episodes.includes(e.id))
      : state.catalog.episodes;

    const grid = document.createElement('div');
    grid.className = 'ep-grid';
    eps.forEach((ep) => grid.appendChild(renderEpisodeRowCard(ep)));
    frag.appendChild(grid);

    elAllView.innerHTML = '';
    elAllView.appendChild(frag);
  }

  function renderLibraryView() {
    if (!state.catalog) return;
    const frag = document.createDocumentFragment();

    // 1. Sync & Backup Card
    const hasDrive = Boolean(Sync && Sync.getClientId());
    const driveMeta = Sync ? Sync.getDriveMeta() : {};
    const syncCard = document.createElement('div');
    syncCard.className = 'smart-card';
    if (hasDrive) {
      syncCard.innerHTML = `
        <h2 class="smart-title" style="padding-left:0;">ادامهٔ شنیدن روی دستگاه‌های دیگرتان</h2>
        <p class="smart-desc">${
          driveMeta.connected
            ? 'همگام‌سازی گوگل درایو فعال است. جای شنیدن و ابیات نشان‌شدهٔ شما در گوگل درایو خودتان ذخیره می‌شود.'
            : 'اختیاری است. جای شنیدن و ابیات نشان‌شده‌تان فقط در گوگل درایو خودتان می‌ماند.'
        }</p>
        <div class="smart-footer">
          <button id="btnLibSync" class="pill-cta-btn" type="button">${
            driveMeta.connected ? 'همگام‌سازی اکنون' : 'ذخیره در گوگل درایو من'
          }</button>
        </div>
      `;
      syncCard.querySelector('#btnLibSync').addEventListener('click', triggerOneClickDriveSync);
    } else {
      syncCard.innerHTML = `
        <h2 class="smart-title" style="padding-left:0;">پشتیبان‌گیری از پیشرفت و نشان‌ها</h2>
        <p class="smart-desc">جای شنیدن و ابیات نشان‌شدهٔ شما روی همین گوشی ذخیره می‌شود. می‌توانید هر زمان فایل پشتیبان بگیرید یا بازیابی کنید.</p>
        <div class="smart-footer">
          <button id="btnLibSync" class="pill-cta-btn" type="button">پشتیبان‌گیری / بازیابی</button>
        </div>
      `;
      syncCard.querySelector('#btnLibSync').addEventListener('click', openSyncSheet);
    }
    frag.appendChild(syncCard);

    // 2. In-Progress Episodes
    const inProg = state.catalog.episodes
      .filter((ep) => state.progress[ep.id] && state.progress[ep.id].time > 10)
      .sort((a, b) => (state.progress[b.id].updatedAt || 0) - (state.progress[a.id].updatedAt || 0));
    if (inProg.length) {
      const h = document.createElement('h2');
      h.className = 'section-label';
      h.textContent = 'در حال شنیدن';
      frag.appendChild(h);
      const grid = document.createElement('div');
      grid.className = 'ep-grid';
      inProg.forEach((ep) => grid.appendChild(renderEpisodeRowCard(ep)));
      frag.appendChild(grid);
    }

    // 3. Saved Shahnameh Couplets across all episodes
    const h2 = document.createElement('h2');
    h2.className = 'section-label';
    h2.textContent = 'ابیات نشان‌شده';
    frag.appendChild(h2);

    const savedCards = Object.values(state.bookmarkMeta || {});
    if (savedCards.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'shell-pad';
      empty.innerHTML = '<div class="empty-state">هنوز بیتی را نشان نکرده‌اید. هنگام شنیدن هر قسمت روی «☆ نشان» بزنید تا بیت‌های محبوبتان اینجا جمع شوند.</div>';
      frag.appendChild(empty);
    } else {
      const grid = document.createElement('div');
      grid.className = 'ep-grid';
      savedCards.forEach((bm) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'saved-verse-card';
        btn.innerHTML = `
          <div class="saved-verse-ep">${escapeHtml(bm.epTitle)} · بیت ${toFa(bm.n || '')} · <span class="ltr-num">${fmtClock(bm.a)}</span></div>
          <div class="saved-verse-text">${escapeHtml(bm.m1)}<br/>${escapeHtml(bm.m2)}</div>
        `;
        btn.addEventListener('click', async () => {
          const epMeta = state.catalog.episodes.find((e) => e.id === bm.epId);
          if (epMeta) {
            if (!state.episode || state.episode.id !== epMeta.id) await loadEpisode(epMeta);
            openReader('stream');
            seekAndPlay(itemToAudioTime(bm.a));
          }
        });
        grid.appendChild(btn);
      });
      frag.appendChild(grid);
    }

    elLibraryView.innerHTML = '';
    elLibraryView.appendChild(frag);
  }

  function renderSearchView() {
    if (!state.catalog) return;
    const frag = document.createDocumentFragment();

    const box = document.createElement('div');
    box.className = 'global-search-box';
    box.innerHTML = `<input id="globalSearchInput" class="global-search-input" type="search" value="${escapeHtml(state.globalSearch)}" placeholder="جستجو در داستان‌ها و قسمت‌های شاهنامه (مثلاً سیمرغ، رستم، ضحاک)..." autocomplete="off" />`;
    frag.appendChild(box);

    const q = normSearch(state.globalSearch);
    if (!q) {
      const lbl = document.createElement('h2');
      lbl.className = 'section-label';
      lbl.textContent = 'داستان‌ها و شخصیت‌ها';
      frag.appendChild(lbl);

      const topics = ['گیومرت', 'جمشید', 'کاوه', 'ضحاک', 'فریدون', 'ایرج', 'سیمرغ', 'زال و رودابه', 'رستم', 'رخش', 'هفت خان', 'هاماوران'];
      const chips = document.createElement('div');
      chips.className = 'topic-chips';
      topics.forEach((t) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'arc-chip';
        b.textContent = t;
        b.addEventListener('click', () => {
          state.globalSearch = t;
          renderSearchView();
        });
        chips.appendChild(b);
      });
      frag.appendChild(chips);
    } else {
      const matched = state.catalog.episodes.filter((ep) => {
        const arc = Covers ? Covers.getArcForEpisode(ep.id) : null;
        const hay = normSearch(`${ep.title} ${ep.subtitle} ${arc ? arc.title + ' ' + arc.subtitle : ''}`);
        return hay.includes(q);
      });
      if (matched.length === 0) {
        const emp = document.createElement('div');
        emp.className = 'shell-pad';
        emp.innerHTML = `<div class="empty-state">قسمتی برای «${escapeHtml(state.globalSearch)}» پیدا نشد. برای جستجو در تک‌تک ابیات، وارد هر قسمت شوید و آیکون جستجو را بزنید.</div>`;
        frag.appendChild(emp);
      } else {
        const grid = document.createElement('div');
        grid.className = 'ep-grid';
        matched.forEach((ep) => grid.appendChild(renderEpisodeRowCard(ep)));
        frag.appendChild(grid);
      }
    }

    elSearchView.innerHTML = '';
    elSearchView.appendChild(frag);

    const inp = document.getElementById('globalSearchInput');
    if (inp) {
      inp.addEventListener('input', () => {
        state.globalSearch = inp.value;
        renderSearchView();
        const fresh = document.getElementById('globalSearchInput');
        if (fresh) {
          fresh.focus();
          fresh.setSelectionRange(fresh.value.length, fresh.value.length);
        }
      });
    }
  }

  // ---------- Data Loading ----------
  async function loadCatalog() {
    const res = await fetch('episodes/index.json');
    if (!res.ok) throw new Error('فهرست قسمت‌ها بارگذاری نشد');
    state.catalog = await res.json();

    const params = new URLSearchParams(window.location.search);
    const reqId = params.get('ep');
    const reqView = params.get('view');

    let target = state.catalog.episodes.find((e) => e.id === reqId);
    if (!target) {
      target = getLatestInProgressEpisode() || state.catalog.episodes[0];
    }

    if (reqId && target) {
      state.mode = 'reader';
      state.view = 'stream';
      updateModeChrome();
      await loadEpisode(target);
      openReader('stream', { fromPopState: true });
    } else {
      const startTab = ['home', 'all', 'library', 'search'].includes(reqView) ? reqView : 'home';
      state.mode = 'shell';
      state.shellTab = startTab;
      updateModeChrome();
      renderCurrentView();
      // Quietly load last-played episode metadata if user already has progress
      if (target && state.progress[target.id] && state.progress[target.id].time > 5) {
        await loadEpisode(target);
      }
    }
  }

  async function resolveAudioUrl(ep) {
    if (ep.localAudioUrl) {
      const host = window.location.hostname;
      if (host === 'localhost' || host === '127.0.0.1') {
        return ep.localAudioUrl;
      }
    }
    return ep.audioUrl;
  }

  async function loadEpisode(epMeta) {
    elStatus.textContent = 'در حال بارگذاری...';
    elStatus.classList.remove('is-error');
    const res = await fetch(epMeta.file);
    if (!res.ok) throw new Error('فایل قسمت بارگذاری نشد');
    const ep = await res.json();
    state.episode = ep;
    state.items = ep.items.map((it) => ({
      ...it,
      _norm: it.t === 'v' ? normSearch(`${it.m1} ${it.m2} ${it.tr || ''}`) : normSearch(it.txt),
    }));
    state.chapters = ep.chapters || [];
    state.autoOffset = 0;
    state.manualOffset = 0;
    state.activeId = null;

    document.title = `${ep.title} — ${ep.podcast}`;
    elEpTitle.textContent = ep.title;

    const audioSrc = await resolveAudioUrl(ep);
    state.audioFallbackTried = false;
    audio.src = audioSrc;
    audio.preload = 'auto';
    audio.load();
    audio.playbackRate = state.speed;
    elStatus.textContent = '';

    const saved = state.progress[ep.id];
    const savedEpTime = (saved && saved.time > 5 && saved.time < ep.episodeDuration - 10)
      ? saved.time
      : 0;

    const setInitialPos = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 30) {
        const extraPreroll = audio.duration - ep.episodeDuration;
        state.autoOffset = extraPreroll > 15 ? extraPreroll : 0;
      }
      elScrubber.max = String(Math.floor(ep.episodeDuration));
      const targetAudio = itemToAudioTime(savedEpTime);
      try { audio.currentTime = targetAudio; } catch (_) {}
      elStatus.textContent = '';
      updateTimeUI();
      syncActiveCue(true);
      updateMediaSession();
      updateMiniPlayer();
    };

    if (audio.readyState >= 1) {
      setInitialPos();
    } else {
      audio.addEventListener('loadedmetadata', setInitialPos, { once: true });
    }

    if (savedEpTime > 15 && state.mode === 'reader') {
      showNotice(`ادامه از دقیقهٔ ${toFa(fmtClock(savedEpTime))}`, 'پخش از همین‌جا', () => {
        hideNotice();
        playAudio();
      });
    } else {
      hideNotice();
    }

    renderChaptersSheet();
    renderCurrentView();
    updateTimeUI();
    updateMiniPlayer();
  }

  function showNotice(text, btnLabel, onClick) {
    elNoticeText.textContent = text;
    elNoticeBtn.textContent = btnLabel;
    elNoticeBtn.onclick = onClick;
    elNotice.classList.remove('is-hidden');
  }
  function hideNotice() {
    elNotice.classList.add('is-hidden');
  }

  // ---------- Reader Rendering ----------
  function getFilteredItems() {
    const q = normSearch(state.search);
    const epId = state.episode ? state.episode.id : '';
    const marks = state.bookmarks[epId] || [];

    return state.items.filter((it) => {
      if (state.view === 'bookmarks') {
        if (!marks.includes(it.id)) return false;
      } else {
        if (state.filter === 'v' && it.t !== 'v') return false;
        if (state.filter === 'c' && it.t === 'v') return false;
      }
      if (q && !it._norm.includes(q)) return false;
      return true;
    });
  }

  function renderStream() {
    if (state.mode !== 'reader' || !state.episode) return;
    if (state.view === 'focus') {
      elStreamView.classList.add('is-hidden');
      elFocusView.classList.add('is-open');
      renderFocusView();
      return;
    }

    elFocusView.classList.remove('is-open');
    elStreamView.classList.remove('is-hidden');

    const list = getFilteredItems();
    const chapMap = new Map(state.chapters.map((c) => [c.id, c]));

    if (state.search.trim()) {
      elSearchMeta.style.display = 'block';
      elSearchMeta.textContent = `${toFa(list.length)} مورد یافت شد برای «${state.search.trim()}»`;
    } else {
      elSearchMeta.style.display = 'none';
    }

    if (list.length === 0) {
      elStreamView.innerHTML = `<div class="empty-state">${
        state.view === 'bookmarks'
          ? 'هنوز بیتی در این قسمت نشان نکرده‌اید. روی «☆ نشان» در بالای هر بیت بزنید تا اینجا ذخیره شود.'
          : 'موردی با این جستجو یا فیلتر پیدا نشد.'
      }</div>`;
      return;
    }

    const frag = document.createDocumentFragment();
    let lastSec = null;
    let lastType = null;

    list.forEach((it) => {
      if (it.s !== lastSec && state.view !== 'bookmarks') {
        lastSec = it.s;
        const ch = chapMap.get(it.s);
        const hdr = document.createElement('div');
        hdr.className = 'section-heading';
        const title = ch ? ch.title : 'مقدمه پادکست';
        hdr.innerHTML = `<h2>${escapeHtml(title)}</h2><span class="section-time ltr-num">${escapeHtml(displayClockForItem(it.a))}</span>`;
        frag.appendChild(hdr);
        lastType = null;
      }

      if (it.t === 'v') {
        const card = document.createElement('article');
        card.id = `cue-${it.id}`;
        card.className = 'cue-verse';
        const saved = isBookmarked(it.id);
        card.innerHTML = `
          <div class="cue-meta">
            <div class="cue-meta-left">
              <span class="time-chip ltr-num">${escapeHtml(displayClockForItem(it.a))}</span>
              <span>بیت ${toFa(it.n)}</span>
            </div>
            <div class="cue-tools">
              ${it.tr ? '<button type="button" class="mini-tool js-meaning">معنی</button>' : ''}
              <button type="button" class="mini-tool js-copy">کپی</button>
              <button type="button" class="mini-tool js-mark ${saved ? 'is-saved' : ''}">${saved ? '★ نشان‌شده' : '☆ نشان'}</button>
            </div>
          </div>
          <div class="couplet-grid">
            <div>${escapeHtml(it.m1)}</div>
            <div>${escapeHtml(it.m2)}</div>
          </div>
          ${it.tr ? `<p class="meaning-note ${state.showMeaning ? '' : 'is-hidden'}">${escapeHtml(it.tr)}</p>` : ''}
        `;

        card.addEventListener('click', () => seekAndPlay(itemToAudioTime(it.a)));

        const btnM = card.querySelector('.js-meaning');
        if (btnM) {
          btnM.addEventListener('click', (e) => {
            e.stopPropagation();
            const note = card.querySelector('.meaning-note');
            if (note) note.classList.toggle('is-hidden');
          });
        }
        const btnC = card.querySelector('.js-copy');
        if (btnC) {
          btnC.addEventListener('click', (e) => {
            e.stopPropagation();
            const txt = `${it.m1}\n${it.m2}`;
            if (navigator.clipboard) {
              navigator.clipboard.writeText(txt).then(() => showToast('بیت کپی شد')).catch(() => {});
            }
          });
        }
        const btnK = card.querySelector('.js-mark');
        if (btnK) {
          btnK.addEventListener('click', (e) => {
            e.stopPropagation();
            toggleBookmark(it);
          });
        }

        frag.appendChild(card);
      } else {
        const row = document.createElement('article');
        row.id = `cue-${it.id}`;
        row.className = 'cue-host';
        const showLabel = lastType !== it.t;
        row.innerHTML = `
          <div class="cue-host-row">
            <span class="cue-host-time ltr-num">${escapeHtml(displayClockForItem(it.a))}</span>
            <div class="cue-host-body">
              ${showLabel ? '<div class="cue-host-label">توضیح دکتر امیر خادم</div>' : ''}
              <p class="cue-host-text">${escapeHtml(it.txt)}</p>
            </div>
          </div>
        `;
        row.addEventListener('click', () => seekAndPlay(itemToAudioTime(it.a)));
        frag.appendChild(row);
      }
      lastType = it.t;
    });

    elStreamView.innerHTML = '';
    elStreamView.appendChild(frag);
    applyActiveHighlight(false);
  }

  function findActiveIndex(itemTime) {
    let bestIdx = 0;
    for (let i = 0; i < state.items.length; i++) {
      const it = state.items[i];
      if (itemTime >= it.a - 0.35 && itemTime <= it.b + 0.65) return i;
      if (it.a <= itemTime) bestIdx = i;
      else break;
    }
    return bestIdx;
  }

  function renderFocusView() {
    if (!state.items.length) return;
    const idx = findActiveIndex(audioToItemTime(audio.currentTime || 0));
    const prev = idx > 0 ? state.items[idx - 1] : null;
    const cur = state.items[idx];
    const next = idx + 1 < state.items.length ? state.items[idx + 1] : null;

    const previewText = (it) => !it ? '' : (it.t === 'v' ? `${it.m1} / ${it.m2}` : it.txt);

    elFocusPrev.textContent = previewText(prev);
    elFocusPrev.onclick = prev ? () => seekAndPlay(itemToAudioTime(prev.a)) : null;

    elFocusNext.textContent = previewText(next);
    elFocusNext.onclick = next ? () => seekAndPlay(itemToAudioTime(next.a)) : null;

    if (cur.t === 'v') {
      elFocusKind.textContent = `بیت ${toFa(cur.n)} شاهنامه · ${displayClockForItem(cur.a)}`;
      elFocusBody.className = 'focus-verse-line';
      elFocusBody.innerHTML = `<div>${escapeHtml(cur.m1)}</div><div>${escapeHtml(cur.m2)}</div>`;
      if (state.showMeaning && cur.tr) {
        elFocusMeaning.textContent = cur.tr;
        elFocusMeaning.hidden = false;
      } else {
        elFocusMeaning.hidden = true;
      }
    } else {
      elFocusKind.textContent = `توضیح دکتر امیر خادم · ${displayClockForItem(cur.a)}`;
      elFocusBody.className = 'focus-host-line';
      elFocusBody.textContent = cur.txt;
      elFocusMeaning.hidden = true;
    }
  }

  function applyActiveHighlight(shouldScroll) {
    if (!state.items.length) return;
    const t = audioToItemTime(audio.currentTime || 0);
    const idx = findActiveIndex(t);
    const cur = state.items[idx];
    if (!cur) return;

    const changed = cur.id !== state.activeId;
    state.activeId = cur.id;

    const ch = state.chapters.find((c) => c.id === cur.s);
    elCurrentChap.textContent = ch ? ch.short : 'مقدمه پادکست';

    if (state.mode !== 'reader') return;
    if (state.view === 'focus') {
      renderFocusView();
      return;
    }

    elStreamView.querySelectorAll('.is-active').forEach((el) => el.classList.remove('is-active'));
    const card = document.getElementById(`cue-${cur.id}`);
    if (card) {
      card.classList.add('is-active');
      if (shouldScroll && state.autoFollow && (changed || shouldScroll === 'force')) {
        card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  }

  function syncActiveCue(forceScroll) {
    applyActiveHighlight(forceScroll ? 'force' : true);
  }

  // ---------- Sheets ----------
  function renderChaptersSheet() {
    elChaptersList.innerHTML = '';
    state.chapters.forEach((ch) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sheet-list-item';
      btn.innerHTML = `
        <div class="sheet-item-title">${escapeHtml(ch.title)}</div>
        <span class="time-chip ltr-num">${escapeHtml(displayClockForItem(ch.start))}</span>
      `;
      btn.addEventListener('click', () => {
        closeSheets();
        state.autoFollow = true;
        elBackToLive.classList.remove('is-visible');
        seekAndPlay(itemToAudioTime(ch.start));
      });
      elChaptersList.appendChild(btn);
    });
  }

  async function triggerOneClickDriveSync() {
    if (!Sync || !Sync.getClientId()) {
      openSyncSheet();
      return;
    }
    try {
      showToast('در حال اتصال به گوگل درایو...');
      if (elDriveStatus) elDriveStatus.textContent = 'در حال اتصال به گوگل درایو...';
      const merged = await Sync.syncWithDrive(buildSyncPayload(), true);
      applySyncedPayload(merged);
      refreshSyncSheetUI();
      showToast('پیشرفت با گوگل درایو همگام‌سازی شد ✓');
    } catch (err) {
      showToast(err && err.message ? err.message : 'همگام‌سازی انجام نشد');
      refreshSyncSheetUI();
    }
  }

  function refreshSyncSheetUI() {
    if (!Sync) return;
    const cid = Sync.getClientId();
    if (elDriveSection) elDriveSection.classList.toggle('is-hidden', !cid);
    const meta = Sync.getDriveMeta();
    if (elDriveStatus && cid) {
      if (meta.connected && meta.lastSync) {
        const dt = new Date(meta.lastSync);
        elDriveStatus.textContent = `متصل ✓ (آخرین ذخیره ${dt.toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' })})`;
      } else {
        elDriveStatus.textContent = '';
      }
    }
  }

  function openSyncSheet() {
    refreshSyncSheetUI();
    openSheet(elSheetSync);
  }

  function openSheet(sheetEl) {
    closeSheets();
    elBackdrop.classList.add('is-open');
    sheetEl.removeAttribute('inert');
    sheetEl.setAttribute('aria-hidden', 'false');
    sheetEl.classList.add('is-open');
  }

  function closeSheets() {
    elBackdrop.classList.remove('is-open');
    [elSheetChapters, elSheetSettings, elSheetSync].forEach((s) => {
      if (!s) return;
      s.classList.remove('is-open');
      s.setAttribute('aria-hidden', 'true');
      s.setAttribute('inert', '');
    });
  }

  // ---------- Audio Transport & MediaSession ----------
  function playAudio() {
    audio.muted = false;
    audio.volume = 1.0;
    const p = audio.play();
    if (p && typeof p.catch === 'function') {
      p.catch((err) => {
        elStatus.textContent = 'برای شروع صدا، روی دکمه پخش بزنید';
        console.warn('Audio play blocked/failed:', err);
      });
    }
  }

  function seekAndPlay(targetAudioSec) {
    const dur = Number.isFinite(audio.duration) && audio.duration > 0
      ? audio.duration
      : (state.episode ? state.episode.episodeDuration + state.autoOffset : 4418);
    const clamped = Math.max(state.autoOffset, Math.min(dur - 0.5, targetAudioSec));
    audio.currentTime = clamped;
    saveProgress(true);
    updateTimeUI();
    syncActiveCue(true);
    playAudio();
  }

  function updatePlayGlyph() {
    const paused = audio.paused;
    const path = paused
      ? '<path d="M8 5.5v13l11-6.5z"/>'
      : '<rect x="6.5" y="5" width="4" height="14" rx="1.2"/><rect x="13.5" y="5" width="4" height="14" rx="1.2"/>';
    elPlayGlyph.innerHTML = path;
    if (elMiniPlayGlyph) elMiniPlayGlyph.innerHTML = path;
  }

  function updateTimeUI() {
    const epDur = state.episode ? state.episode.episodeDuration : 0;
    const epCur = Math.max(0, Math.min(epDur, audioToItemTime(audio.currentTime || 0)));
    if (!state.isScrubbing) {
      elScrubber.max = String(Math.max(1, Math.floor(epDur)));
      elScrubber.value = String(Math.floor(epCur));
    }
    elElapsed.textContent = fmtClock(epCur);
    elRemaining.textContent = `-${fmtClock(Math.max(0, epDur - epCur))}`;
  }

  function updateMediaSession() {
    if (!('mediaSession' in navigator) || !state.episode) return;
    try {
      const icon192 = new URL('icons/icon-192.png', window.location.href).href;
      const icon512 = new URL('icons/icon-512.png', window.location.href).href;
      navigator.mediaSession.metadata = new MediaMetadata({
        title: state.episode.title,
        artist: state.episode.host,
        album: state.episode.podcast,
        artwork: [
          { src: icon192, sizes: '192x192', type: 'image/png' },
          { src: icon512, sizes: '512x512', type: 'image/png' },
        ],
      });
      navigator.mediaSession.setActionHandler('play', () => playAudio());
      navigator.mediaSession.setActionHandler('pause', () => audio.pause());
      navigator.mediaSession.setActionHandler('seekbackward', () => {
        audio.currentTime = Math.max(state.autoOffset, audio.currentTime - 15);
      });
      navigator.mediaSession.setActionHandler('seekforward', () => {
        audio.currentTime = Math.min(audio.duration || 99999, audio.currentTime + 15);
      });
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (details && typeof details.seekTime === 'number') audio.currentTime = details.seekTime;
      });
    } catch (_) {}
  }

  // ---------- Audio Event Listeners ----------
  audio.addEventListener('play', () => {
    updatePlayGlyph();
    elStatus.textContent = '';
    elStatus.classList.remove('is-error');
    hideNotice();
    const curItem = state.items[findActiveIndex(audioToItemTime(audio.currentTime || 0))];
    updateScreenWakeLock(curItem);
    updateMiniPlayer();
  });
  audio.addEventListener('pause', () => {
    updatePlayGlyph();
    saveProgress(true);
    releaseWakeLock();
    updateMiniPlayer();
    if (state.mode === 'shell' && state.shellTab === 'home') renderHomeView();
  });
  audio.addEventListener('waiting', () => { elStatus.textContent = 'در حال بارگذاری صدا...'; });
  audio.addEventListener('playing', () => { elStatus.textContent = ''; });
  audio.addEventListener('error', () => {
    if (state.episode && !state.audioFallbackTried) {
      const curSrc = audio.currentSrc || audio.src || '';
      const fallback = curSrc.includes('/audio/') ? state.episode.audioUrl : state.episode.localAudioUrl;
      if (fallback && fallback !== curSrc) {
        state.audioFallbackTried = true;
        audio.src = fallback;
        audio.load();
        return;
      }
    }
    const code = audio.error ? audio.error.code : 0;
    elStatus.textContent = `خطا در پخش صدا (کد ${toFa(code)})`;
    elStatus.classList.add('is-error');
    releaseWakeLock();
  });
  audio.addEventListener('timeupdate', () => {
    updateTimeUI();
    applyActiveHighlight(true);
    saveProgress(false);
    updateMiniPlayer();
    const curItem = state.items[findActiveIndex(audioToItemTime(audio.currentTime || 0))];
    updateScreenWakeLock(curItem);
    if ('mediaSession' in navigator && Number.isFinite(audio.duration) && audio.duration > 0) {
      try {
        navigator.mediaSession.setPositionState({
          duration: audio.duration,
          playbackRate: audio.playbackRate,
          position: Math.min(audio.duration, audio.currentTime),
        });
      } catch (_) {}
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      saveProgress(true);
      if (state.screenMode === 'pause' && !audio.paused) {
        audio.pause();
      }
      releaseWakeLock();
    } else if (!audio.paused) {
      const curItem = state.items[findActiveIndex(audioToItemTime(audio.currentTime || 0))];
      updateScreenWakeLock(curItem);
    }
  });

  let scrollGuard = false;
  window.addEventListener('touchstart', () => { scrollGuard = true; }, { passive: true });
  window.addEventListener('wheel', () => { scrollGuard = true; }, { passive: true });
  window.addEventListener('scroll', () => {
    if (scrollGuard && state.mode === 'reader' && state.view === 'stream' && !audio.paused) {
      state.autoFollow = false;
      elBackToLive.classList.add('is-visible');
    }
  }, { passive: true });

  elBackToLive.addEventListener('click', () => {
    scrollGuard = false;
    state.autoFollow = true;
    elBackToLive.classList.remove('is-visible');
    syncActiveCue(true);
  });

  // ---------- UI Controls Wiring ----------
  elPlayBtn.addEventListener('click', () => {
    if (audio.paused) playAudio();
    else audio.pause();
  });
  elMiniPlayBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (audio.paused) playAudio();
    else audio.pause();
  });
  elMiniPlayer.addEventListener('click', () => {
    if (state.episode) openReader('stream');
  });

  document.getElementById('btnBack15').addEventListener('click', () => {
    audio.currentTime = Math.max(state.autoOffset, (audio.currentTime || 0) - 15);
    updateTimeUI();
    syncActiveCue(true);
  });
  document.getElementById('btnFwd15').addEventListener('click', () => {
    const dur = Number.isFinite(audio.duration) && audio.duration > 0
      ? audio.duration
      : ((state.episode?.episodeDuration || 4418) + state.autoOffset);
    audio.currentTime = Math.min(dur - 0.5, (audio.currentTime || 0) + 15);
    updateTimeUI();
    syncActiveCue(true);
  });

  elScrubber.addEventListener('pointerdown', () => { state.isScrubbing = true; });
  elScrubber.addEventListener('input', () => {
    const epVal = Number(elScrubber.value);
    const epDur = state.episode ? state.episode.episodeDuration : 0;
    elElapsed.textContent = fmtClock(epVal);
    elRemaining.textContent = `-${fmtClock(Math.max(0, epDur - epVal))}`;
  });
  elScrubber.addEventListener('change', () => {
    state.isScrubbing = false;
    audio.currentTime = itemToAudioTime(Number(elScrubber.value));
    saveProgress(true);
    syncActiveCue(true);
  });

  elSpeedBtn.addEventListener('click', () => {
    const idx = SPEEDS.indexOf(state.speed);
    state.speed = SPEEDS[(idx + 1) % SPEEDS.length];
    applyPrefsToDOM();
    savePrefs();
    showToast(`سرعت پخش: ${state.speed}×`);
  });

  elMeaningBtn.addEventListener('click', () => {
    state.showMeaning = !state.showMeaning;
    applyPrefsToDOM();
    savePrefs();
    renderStream();
    if (state.view === 'stream' && state.activeId) {
      const card = document.getElementById(`cue-${state.activeId}`);
      if (card) card.scrollIntoView({ behavior: 'instant', block: 'center' });
    }
  });

  // Shell Bottom Navigation Tabs
  document.querySelectorAll('.bnav-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      openShellTab(btn.dataset.shell);
    });
  });
  document.getElementById('btnBrandHome').addEventListener('click', () => {
    openShellTab('home');
  });

  // Reader Sub-tabs
  document.querySelectorAll('[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openReader(btn.dataset.view);
    });
  });

  // Reader Back button & hardware Back
  elBackToIndex.addEventListener('click', () => {
    saveProgress(true);
    openShellTab(state.shellTab || 'home');
  });
  document.getElementById('btnEpisodes').addEventListener('click', () => {
    saveProgress(true);
    openShellTab(state.shellTab || 'home');
  });
  window.addEventListener('popstate', () => {
    const params = new URLSearchParams(window.location.search);
    if (!params.get('ep')) {
      saveProgress(true);
      openShellTab(params.get('view') || state.shellTab || 'home', { fromPopState: true });
    } else {
      openReader('stream', { fromPopState: true });
    }
  });

  // Reader In-Episode Search
  document.getElementById('btnSearchToggle').addEventListener('click', () => {
    const open = elSearchBar.classList.toggle('is-open');
    document.getElementById('btnSearchToggle').classList.toggle('is-active', open);
    if (open) elSearchInput.focus();
  });
  elSearchInput.addEventListener('input', () => {
    state.search = elSearchInput.value;
    elSearchClear.hidden = !state.search;
    if (state.view === 'focus' && state.search) {
      openReader('stream');
    } else {
      renderStream();
    }
  });
  elSearchClear.addEventListener('click', () => {
    elSearchInput.value = '';
    state.search = '';
    elSearchClear.hidden = true;
    renderStream();
  });

  // Quick Screen Mode cycle button in reader header
  if (elScreenModeBtn) {
    elScreenModeBtn.addEventListener('click', () => {
      const idx = SCREEN_MODES.indexOf(state.screenMode);
      state.screenMode = SCREEN_MODES[(idx + 1) % SCREEN_MODES.length];
      applyPrefsToDOM();
      savePrefs();
      const curItem = state.items[findActiveIndex(audioToItemTime(audio.currentTime || 0))];
      updateScreenWakeLock(curItem);
      showToast(SCREEN_MODE_TOAST[state.screenMode]);
    });
  }

  // Theme toggles (Shell + Reader)
  function toggleTheme() {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    applyPrefsToDOM();
    savePrefs();
  }
  document.getElementById('btnThemeToggle').addEventListener('click', toggleTheme);
  document.getElementById('btnShellTheme').addEventListener('click', toggleTheme);

  // Settings & Chapters & Sync sheets
  document.getElementById('btnChapters').addEventListener('click', () => openSheet(elSheetChapters));
  document.getElementById('btnSettings').addEventListener('click', () => openSheet(elSheetSettings));
  document.getElementById('btnShellSettings').addEventListener('click', () => openSheet(elSheetSettings));
  document.getElementById('btnOpenSyncFromSettings').addEventListener('click', openSyncSheet);
  elBackdrop.addEventListener('click', closeSheets);
  document.querySelectorAll('[data-close-sheet]').forEach((b) => b.addEventListener('click', closeSheets));

  // Google Drive Sync & JSON Backup Actions
  document.getElementById('btnDriveConnect').addEventListener('click', triggerOneClickDriveSync);
  document.getElementById('btnExportBackup').addEventListener('click', () => {
    if (!Sync) return;
    saveProgress(true);
    Sync.exportBackupFile(buildSyncPayload());
    showToast('فایل پشتیبان دانلود شد');
  });
  document.getElementById('inputImportBackup').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file || !Sync) return;
    try {
      const txt = await file.text();
      const parsed = JSON.parse(txt);
      const merged = Sync.mergePayloads(buildSyncPayload(), parsed);
      applySyncedPayload(merged);
      closeSheets();
      showToast('پشتیبان با موفقیت بازیابی شد ✓');
    } catch (_) {
      showToast('فایل پشتیبان نامعتبر است');
    }
    e.target.value = '';
  });

  // Settings options
  document.querySelectorAll('.filter-opt').forEach((b) => {
    b.addEventListener('click', () => {
      state.filter = b.dataset.filter;
      applyPrefsToDOM();
      savePrefs();
      renderStream();
    });
  });
  document.querySelectorAll('.font-opt').forEach((b) => {
    b.addEventListener('click', () => {
      state.font = b.dataset.font;
      applyPrefsToDOM();
      savePrefs();
    });
  });
  document.querySelectorAll('.screen-opt').forEach((b) => {
    b.addEventListener('click', () => {
      state.screenMode = b.dataset.screen;
      applyPrefsToDOM();
      savePrefs();
      const curItem = state.items[findActiveIndex(audioToItemTime(audio.currentTime || 0))];
      updateScreenWakeLock(curItem);
      showToast(SCREEN_MODE_TOAST[state.screenMode]);
    });
  });
  document.getElementById('btnOffsetMinus10')?.addEventListener('click', () => {
    state.manualOffset -= 10;
    applyPrefsToDOM();
    syncActiveCue(false);
  });
  document.getElementById('btnOffsetMinus').addEventListener('click', () => {
    state.manualOffset -= 1;
    applyPrefsToDOM();
    syncActiveCue(false);
  });
  document.getElementById('btnOffsetPlus').addEventListener('click', () => {
    state.manualOffset += 1;
    applyPrefsToDOM();
    syncActiveCue(false);
  });
  document.getElementById('btnOffsetPlus10')?.addEventListener('click', () => {
    state.manualOffset += 10;
    applyPrefsToDOM();
    syncActiveCue(false);
  });
  document.getElementById('btnResetProgress').addEventListener('click', () => {
    if (!state.episode) return;
    closeSheets();
    const startT = itemToAudioTime(0);
    audio.currentTime = startT;
    saveProgress(true);
    syncActiveCue(true);
    showToast('به ابتدای قسمت بازگشتید');
  });
  document.getElementById('btnDownloadSrt').addEventListener('click', () => {
    if (!state.episode) {
      showToast('ابتدا یک قسمت را باز کنید');
      return;
    }
    const epMeta = state.catalog?.episodes.find((e) => e.id === state.episode.id);
    if (epMeta && epMeta.srt) {
      const a = document.createElement('a');
      a.href = epMeta.srt;
      a.download = `${state.episode.id}_fa.srt`;
      a.click();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;
    if (e.code === 'Space' && state.episode) { e.preventDefault(); elPlayBtn.click(); }
    else if (e.code === 'ArrowRight' && state.episode) { e.preventDefault(); document.getElementById('btnBack15').click(); }
    else if (e.code === 'ArrowLeft' && state.episode) { e.preventDefault(); document.getElementById('btnFwd15').click(); }
  });

  if (Sync) {
    Sync.onInstallChange(() => {
      if (state.mode === 'shell' && state.shellTab === 'home') renderHomeView();
    });
  }

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }

  // Boot
  loadStorage();
  applyPrefsToDOM();
  loadCatalog().catch((err) => {
    elHomeView.innerHTML = `<div class="shell-pad"><div class="empty-state">${escapeHtml(err.message)}</div></div>`;
  });
})();
