/* ==========================================================================
   Ferdowsi-Khani Companion — Phone-First Synced Persian Caption PWA
   Built-in Acast MP3 Audio + MediaSession + localStorage Resume + Bookmarks
   ========================================================================== */

(function () {
  'use strict';

  const STORAGE_PREFS = 'ferdowsi_prefs_v1';
  const STORAGE_PROG = 'ferdowsi_progress_v1';
  const STORAGE_MARKS = 'ferdowsi_bookmarks_v1';
  const SPEEDS = [0.75, 1, 1.15, 1.25, 1.5, 1.75, 2];
  const FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

  const SCREEN_MODES = ['awake', 'poetry', 'pause', 'background'];
  const SCREEN_MODE_TOAST = {
    awake: 'صفحه هنگام پخش روشن می‌ماند',
    poetry: 'صفحه فقط هنگام ابیات شاهنامه روشن می‌ماند',
    pause: 'حالت مطالعه: توقف با خاموش شدن صفحه',
    background: 'پخش عادی در پس‌زمینه',
  };

  const state = {
    catalog: null,
    episode: null,
    items: [],
    chapters: [],
    view: 'episodes', // 'episodes' | 'stream' | 'focus' | 'bookmarks'
    filter: 'all',  // 'all' | 'v' | 'c'
    font: 'md',     // 'sm' | 'md' | 'lg'
    theme: 'light',
    screenMode: 'awake', // 'awake' | 'poetry' | 'pause' | 'background'
    showMeaning: false,
    speed: 1,
    manualOffset: 0,
    autoOffset: 0,  // Auto-compensates if Acast dynamic pre-roll length changes
    search: '',
    activeId: null,
    autoFollow: true,
    isScrubbing: false,
    lastSaveTs: 0,
    lastVerseTs: 0,
    wakeLock: null,
    bookmarks: {},  // { [epId]: number[] }
    progress: {},   // { [epId]: { time, duration, updatedAt } }
  };

  // DOM References
  const audio = document.getElementById('audioPlayer');
  const elBackToIndex = document.getElementById('btnBackToIndex');
  const elPodcastName = document.getElementById('podcastName');
  const elEpCountBadge = document.getElementById('epCountBadge');
  const elEpTitle = document.getElementById('episodeTitle');
  const elModeRow = document.getElementById('modeRow');
  const elBtnChapters = document.getElementById('btnChapters');
  const elCurrentChap = document.getElementById('currentChapterName');
  const elEpisodesView = document.getElementById('episodesView');
  const elStreamView = document.getElementById('streamView');
  const elFocusView = document.getElementById('focusView');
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
  const elSheetEpisodes = document.getElementById('sheetEpisodes');
  const elSheetChapters = document.getElementById('sheetChapters');
  const elSheetSettings = document.getElementById('sheetSettings');
  const elEpisodesList = document.getElementById('episodesList');
  const elChaptersList = document.getElementById('chaptersList');
  const elOffsetReadout = document.getElementById('offsetReadout');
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

  let toastTimer = null;
  function showToast(msg) {
    elToast.textContent = msg;
    elToast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => elToast.classList.remove('is-visible'), 2200);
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
    try {
      state.progress = JSON.parse(localStorage.getItem(STORAGE_PROG) || '{}');
    } catch (_) { state.progress = {}; }
    try {
      state.bookmarks = JSON.parse(localStorage.getItem(STORAGE_MARKS) || '{}');
    } catch (_) { state.bookmarks = {}; }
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
    const dur = state.episode.episodeDuration || 4418;
    const epTime = Math.max(0, Math.min(dur, audioToItemTime(audio.currentTime || 0)));
    state.progress[state.episode.id] = {
      time: epTime,
      duration: dur,
      updatedAt: now,
    };
    try {
      localStorage.setItem(STORAGE_PROG, JSON.stringify(state.progress));
    } catch (_) {}
  }

  function saveBookmarks() {
    try {
      localStorage.setItem(STORAGE_MARKS, JSON.stringify(state.bookmarks));
    } catch (_) {}
  }

  function isBookmarked(itemId) {
    if (!state.episode) return false;
    const arr = state.bookmarks[state.episode.id] || [];
    return arr.includes(itemId);
  }

  function toggleBookmark(itemId) {
    if (!state.episode) return;
    const epId = state.episode.id;
    const arr = state.bookmarks[epId] || [];
    const idx = arr.indexOf(itemId);
    if (idx >= 0) {
      arr.splice(idx, 1);
      showToast('از نشان‌شده‌ها حذف شد');
    } else {
      arr.push(itemId);
      showToast('بیت نشان شد');
    }
    state.bookmarks[epId] = arr;
    saveBookmarks();
    renderStream();
  }

  // ---------- Theme & Visual State ----------
  function applyPrefsToDOM() {
    document.documentElement.dataset.theme = state.theme;
    document.documentElement.dataset.font = state.font;
    elSpeedBtn.textContent = `${state.speed}×`;
    audio.playbackRate = state.speed;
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
      const keepOn = state.screenMode === 'awake' || state.screenMode === 'poetry';
      elScreenModeBtn.classList.toggle('is-active', keepOn);
      elScreenModeBtn.title = SCREEN_MODE_TOAST[state.screenMode];
      if (state.screenMode === 'awake') {
        elScreenModeIcon.innerHTML = '<rect x="5" y="2.5" width="14" height="19" rx="2.5"/><circle cx="12" cy="11" r="2.5"/><path d="M12 6v1M12 15v1M7.5 11h1M15.5 11h1" stroke-linecap="round"/>';
      } else if (state.screenMode === 'poetry') {
        elScreenModeIcon.innerHTML = '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H12v17H6.5A2.5 2.5 0 0 0 4 21V5.5Z"/><path d="M20 5.5A2.5 2.5 0 0 0 17.5 3H12v17h5.5A2.5 2.5 0 0 1 20 21V5.5Z"/>';
      } else if (state.screenMode === 'pause') {
        elScreenModeIcon.innerHTML = '<rect x="5" y="2.5" width="14" height="19" rx="2.5"/><path d="M10 9v6M14 9v6" stroke-linecap="round"/>';
      } else {
        elScreenModeIcon.innerHTML = '<rect x="5" y="2.5" width="14" height="19" rx="2.5"/><path d="M9.5 18h5" stroke-linecap="round"/>';
      }
    }
    if (elScreenModeHint && !('wakeLock' in navigator)) {
      elScreenModeHint.textContent = 'مرورگر شما از قفل روشن‌ماندن صفحه پشتیبانی نمی‌کند، اما حالت مطالعه (توقف با قفل صفحه) فعال است.';
    }

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.content = state.theme === 'dark' ? '#1c1917' : '#1b3b6f';

    const themeIcon = document.getElementById('themeIcon');
    if (themeIcon) {
      themeIcon.innerHTML = state.theme === 'dark'
        ? '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" stroke-linecap="round"/>'
        : '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" stroke-linecap="round" stroke-linejoin="round"/>';
    }
    elOffsetReadout.textContent = `${state.manualOffset > 0 ? '+' : ''}${state.manualOffset}s`;
  }

  // ---------- Time Mapping (Clean 0-Based Episode Clock + Dynamic Acast Pre-Roll Compensation) ----------
  function itemToAudioTime(itemTime) {
    return Math.max(0, itemTime + state.autoOffset - state.manualOffset);
  }
  function audioToItemTime(audioTime) {
    return Math.max(0, audioTime - state.autoOffset + state.manualOffset);
  }
  function displayClockForItem(itemTime) {
    return fmtClock(Math.max(0, itemTime));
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
      let latestId = null;
      let latestTs = 0;
      Object.entries(state.progress).forEach(([id, info]) => {
        if (info && info.updatedAt > latestTs) {
          latestTs = info.updatedAt;
          latestId = id;
        }
      });
      target = state.catalog.episodes.find((e) => e.id === latestId) || state.catalog.episodes[0];
    }

    // Open Episodes Index by default on '/', or jump straight into stream when ?ep= is given
    const initialView = reqView && ['episodes', 'stream', 'focus', 'bookmarks'].includes(reqView)
      ? reqView
      : (reqId ? 'stream' : 'episodes');

    setView(initialView, { skipRender: true });
    renderEpisodesSheet();
    renderEpisodesIndex();
    if (target) await loadEpisode(target);
  }

  async function resolveAudioUrl(ep) {
    if (ep.localAudioUrl) {
      const host = window.location.hostname;
      if (host === 'localhost' || host === '127.0.0.1') {
        return ep.localAudioUrl;
      }
      try {
        const probe = await fetch(ep.localAudioUrl, {
          method: 'GET',
          headers: { Range: 'bytes=0-15' },
        });
        if (probe.ok || probe.status === 206) return ep.localAudioUrl;
      } catch (_) {}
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
    updateHeaderForView();

    // Resolve same-origin local audio (dev server) or public Acast RSS stream (GitHub Pages)
    const audioSrc = await resolveAudioUrl(ep);
    state.audioFallbackTried = false;
    audio.src = audioSrc;
    audio.preload = 'auto';
    audio.load();
    audio.playbackRate = state.speed;
    elStatus.textContent = '';

    // Restore saved episode-relative position (0 = start of episode)
    const saved = state.progress[ep.id];
    const savedEpTime = (saved && saved.time > 5 && saved.time < ep.episodeDuration - 10)
      ? saved.time
      : 0;

    const setInitialPos = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 30) {
        // If streaming from Acast with a dynamic pre-roll ad, auto-skip past the pre-roll!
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
    };

    if (audio.readyState >= 1) {
      setInitialPos();
    } else {
      audio.addEventListener('loadedmetadata', setInitialPos, { once: true });
    }

    if (savedEpTime > 15 && state.view !== 'episodes') {
      showNotice(`ادامه از دقیقهٔ ${toFa(fmtClock(savedEpTime))} (جایی که دفعهٔ قبل متوقف کردید)`, 'پخش از همین‌جا', () => {
        hideNotice();
        playAudio();
      });
    } else {
      hideNotice();
    }

    renderChaptersSheet();
    renderEpisodesSheet();
    renderEpisodesIndex();
    renderStream();
    updateTimeUI();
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

  function updateHeaderForView() {
    const inEpisodes = state.view === 'episodes';
    if (elBackToIndex) elBackToIndex.classList.toggle('is-hidden', inEpisodes);
    if (elModeRow) elModeRow.classList.toggle('is-hidden', inEpisodes);
    if (elScreenModeBtn) elScreenModeBtn.classList.toggle('is-hidden', inEpisodes);
    if (inEpisodes) {
      elEpTitle.textContent = state.catalog ? state.catalog.podcast.title : 'فردوسی‌خوانی';
      if (elPodcastName) elPodcastName.textContent = 'شاهنامه‌خوانی با دکتر امیر خادم';
      if (elEpCountBadge) elEpCountBadge.textContent = '';
    } else {
      elEpTitle.textContent = state.episode ? state.episode.title : 'در حال بارگذاری...';
      if (elPodcastName) elPodcastName.textContent = 'فهرست قسمت‌ها';
      if (elEpCountBadge) elEpCountBadge.textContent = '';
    }
  }

  function setView(viewName, opts) {
    const prevView = state.view;
    state.view = viewName;
    document.querySelectorAll('[data-view]').forEach((b) => {
      const act = b.dataset.view === state.view;
      b.classList.toggle('is-active', act);
      b.setAttribute('aria-selected', String(act));
    });
    updateHeaderForView();
    if (state.view === 'episodes') {
      hideNotice();
      elBackToLive.classList.remove('is-visible');
    }
    // Sync browser history so Android hardware/gesture Back returns to the Episodes Index!
    if (!opts || !opts.fromPopState) {
      try {
        if (prevView === 'episodes' && viewName !== 'episodes' && state.episode) {
          const url = new URL(window.location.href);
          url.searchParams.delete('view');
          url.searchParams.set('ep', state.episode.id);
          history.pushState({ view: viewName, ep: state.episode.id }, '', url);
        } else if (prevView !== 'episodes' && viewName === 'episodes') {
          const url = new URL(window.location.href);
          url.searchParams.delete('ep');
          url.searchParams.set('view', 'episodes');
          history.replaceState({ view: 'episodes' }, '', url);
        }
      } catch (_) {}
    }
    if (!opts || !opts.skipRender) {
      renderStream();
      if (state.view === 'stream') {
        scrollGuard = false;
        state.autoFollow = true;
        elBackToLive.classList.remove('is-visible');
        syncActiveCue(true);
      } else if (state.view === 'episodes') {
        window.scrollTo({ top: 0, behavior: 'instant' });
      }
    }
  }

  function renderEpisodesIndex() {
    if (!state.catalog || !elEpisodesView) return;
    const eps = state.catalog.episodes || [];
    const q = normSearch(state.search);
    const filtered = q
      ? eps.filter((e) => normSearch(`${e.title} ${e.subtitle}`).includes(q))
      : eps;

    const activeEp = state.episode
      ? eps.find((e) => e.id === state.episode.id)
      : null;
    const activeProg = activeEp ? state.progress[activeEp.id] : null;
    const hasResume = !q && activeEp && activeProg && activeProg.time > 15;

    const frag = document.createDocumentFragment();

    // Production-style: only show a sleek Continue Listening card if the user has saved progress
    if (hasResume) {
      const pct = activeProg.duration ? Math.min(100, Math.round((activeProg.time / activeProg.duration) * 100)) : 0;
      const resume = document.createElement('button');
      resume.type = 'button';
      resume.className = 'resume-card';
      resume.innerHTML = `
        <div class="resume-card-body">
          <div class="resume-kicker">ادامه شنیدن · دقیقه <span class="ltr-num">${fmtClock(activeProg.time)}</span></div>
          <div class="resume-title">${escapeHtml(activeEp.title)}</div>
          <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
        </div>
        <span class="resume-play-pill" aria-hidden="true">▶</span>
      `;
      resume.addEventListener('click', () => {
        setView('stream');
        playAudio();
      });
      frag.appendChild(resume);
    }

    if (q) {
      elSearchMeta.style.display = 'block';
      elSearchMeta.textContent = `${toFa(filtered.length)} قسمت یافت شد برای «${state.search.trim()}»`;
    } else if (state.view === 'episodes') {
      elSearchMeta.style.display = 'none';
    }

    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = 'قسمتی با این عنوان پیدا نشد.';
      frag.appendChild(empty);
    } else {
      const grid = document.createElement('div');
      grid.className = 'ep-grid';
      filtered.forEach((ep) => {
        const prog = state.progress[ep.id];
        const pct = prog && prog.duration ? Math.min(100, Math.round((prog.time / prog.duration) * 100)) : 0;
        const isCurrent = state.episode && state.episode.id === ep.id;
        const isPlaying = isCurrent && !audio.paused;
        const card = document.createElement('button');
        card.type = 'button';
        card.className = `ep-card ${isPlaying ? 'is-current' : ''}`;
        card.innerHTML = `
          <span class="ep-num-badge">${toFa(ep.number)}</span>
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
          if (!state.episode || state.episode.id !== ep.id) {
            await loadEpisode(ep);
          }
          setView('stream');
        });
        grid.appendChild(card);
      });
      frag.appendChild(grid);
    }

    // Attribution, Audio Rights & Support Dr. Amir Khadem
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
      <div class="credits-copy-row">
        <button type="button" class="mini-tool" data-copy-url="https://majera.xyz/">کپی لینک ماجرای ایران</button>
        <button type="button" class="mini-tool" data-copy-url="https://shows.acast.com/reading-ferdowsi">کپی لینک فردوسی‌خوانی</button>
        <button type="button" class="mini-tool" data-copy-url="https://www.instagram.com/majerayeiran/">کپی لینک اینستاگرام</button>
      </div>
    `;
    credits.querySelectorAll('[data-copy-url]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const u = btn.getAttribute('data-copy-url');
        if (navigator.clipboard && u) {
          navigator.clipboard.writeText(u).then(() => showToast('لینک کپی شد')).catch(() => {});
        }
      });
    });
    frag.appendChild(credits);

    elEpisodesView.innerHTML = '';
    elEpisodesView.appendChild(frag);
  }

  // ---------- Rendering ----------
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
    if (state.view === 'episodes') {
      if (elEpisodesView) elEpisodesView.classList.remove('is-hidden');
      elStreamView.classList.add('is-hidden');
      elFocusView.classList.remove('is-open');
      renderEpisodesIndex();
      return;
    }

    if (elEpisodesView) elEpisodesView.classList.add('is-hidden');
    if (!state.episode) return;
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
          ? 'هنوز بیتی را نشان نکرده‌اید. روی «نشان» در بالای هر بیت بزنید تا اینجا ذخیره شود.'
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
        const title = it.t === 'p'
          ? 'معرفی ابتدایی (سایت ماجرای ایران)'
          : (ch ? ch.title : 'مقدمه پادکست');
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
            toggleBookmark(it.id);
          });
        }

        frag.appendChild(card);
      } else {
        const row = document.createElement('article');
        row.id = `cue-${it.id}`;
        row.className = 'cue-host';
        const showLabel = lastType !== it.t;
        const label = it.t === 'p' ? 'معرفی ابتدایی' : 'توضیح دکتر امیر خادم';
        row.innerHTML = `
          <div class="cue-host-row">
            <span class="cue-host-time ltr-num">${escapeHtml(displayClockForItem(it.a))}</span>
            <div class="cue-host-body">
              ${showLabel ? `<div class="cue-host-label">${label}</div>` : ''}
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
      elFocusKind.textContent = `${cur.t === 'p' ? 'معرفی ابتدایی' : 'توضیح دکتر امیر خادم'} · ${displayClockForItem(cur.a)}`;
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

    // Update top chapter pill
    const ch = state.chapters.find((c) => c.id === cur.s);
    elCurrentChap.textContent = ch ? ch.short : 'مقدمه پادکست';

    if (state.view === 'episodes') {
      return;
    }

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

  // ---------- Sheets (Episodes & Chapters) ----------
  function renderEpisodesSheet() {
    if (!state.catalog) return;
    elEpisodesList.innerHTML = '';
    state.catalog.episodes.forEach((ep) => {
      const prog = state.progress[ep.id];
      const pct = prog && prog.duration ? Math.min(100, Math.round((prog.time / prog.duration) * 100)) : 0;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `sheet-list-item ${state.episode && state.episode.id === ep.id ? 'is-active' : ''}`;
      btn.innerHTML = `
        <div style="flex:1; min-width:0;">
          <div class="sheet-item-title">${escapeHtml(ep.title)}</div>
          <div class="sheet-item-sub">${escapeHtml(ep.subtitle)}</div>
          <div class="sheet-item-sub">${toFa(ep.verses)} بیت · ${toFa(fmtClock(ep.duration))}${pct > 2 ? ` · ${toFa(pct)}٪ شنیده شده` : ''}</div>
          ${pct > 0 ? `<div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>` : ''}
        </div>
      `;
      btn.addEventListener('click', async () => {
        closeSheets();
        if (!state.episode || state.episode.id !== ep.id) await loadEpisode(ep);
        setView('stream');
      });
      elEpisodesList.appendChild(btn);
    });
  }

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

  function openSheet(sheetEl) {
    closeSheets();
    elBackdrop.classList.add('is-open');
    sheetEl.removeAttribute('inert');
    sheetEl.setAttribute('aria-hidden', 'false');
    sheetEl.classList.add('is-open');
  }
  function closeSheets() {
    elBackdrop.classList.remove('is-open');
    [elSheetEpisodes, elSheetChapters, elSheetSettings].forEach((s) => {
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
    elPlayGlyph.innerHTML = paused
      ? '<path d="M8 5.5v13l11-6.5z"/>'
      : '<rect x="6.5" y="5" width="4" height="14" rx="1.2"/><rect x="13.5" y="5" width="4" height="14" rx="1.2"/>';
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
      const iconUrl = new URL('icons/icon.svg', window.location.href).href;
      navigator.mediaSession.metadata = new MediaMetadata({
        title: state.episode.title,
        artist: state.episode.host,
        album: state.episode.podcast,
        artwork: [{ src: iconUrl, sizes: '512x512', type: 'image/svg+xml' }],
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
    if (state.view === 'episodes') renderEpisodesIndex();
  });
  audio.addEventListener('pause', () => {
    updatePlayGlyph();
    saveProgress(true);
    releaseWakeLock();
    if (state.view === 'episodes') renderEpisodesIndex();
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

  // Handle screen off / tab hidden (Study Mode auto-pause + Wake Lock re-acquire on return)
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

  // Detect manual user scroll -> pause autoFollow and show "Back to voice" pill
  let scrollGuard = false;
  window.addEventListener('touchstart', () => { scrollGuard = true; }, { passive: true });
  window.addEventListener('wheel', () => { scrollGuard = true; }, { passive: true });
  window.addEventListener('scroll', () => {
    if (scrollGuard && state.view === 'stream' && !audio.paused) {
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

  // Tabs
  document.querySelectorAll('[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setView(btn.dataset.view);
    });
  });

  // Search
  document.getElementById('btnSearchToggle').addEventListener('click', () => {
    const open = elSearchBar.classList.toggle('is-open');
    document.getElementById('btnSearchToggle').classList.toggle('is-active', open);
    if (open) elSearchInput.focus();
  });
  elSearchInput.addEventListener('input', () => {
    state.search = elSearchInput.value;
    elSearchClear.hidden = !state.search;
    if (state.view === 'focus' && state.search) {
      setView('stream');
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

  // Quick Screen Mode cycle button in header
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

  // Theme toggle
  document.getElementById('btnThemeToggle').addEventListener('click', () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    applyPrefsToDOM();
    savePrefs();
  });

  // Dedicated Back button + Header Title -> return straight to Episodes Index
  if (elBackToIndex) {
    elBackToIndex.addEventListener('click', () => {
      setView('episodes');
    });
  }
  document.getElementById('btnEpisodes').addEventListener('click', () => {
    if (state.view !== 'episodes') {
      setView('episodes');
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  });
  window.addEventListener('popstate', () => {
    const params = new URLSearchParams(window.location.search);
    if (!params.get('ep') || params.get('view') === 'episodes') {
      setView('episodes', { fromPopState: true });
    } else {
      setView('stream', { fromPopState: true });
    }
  });
  document.getElementById('btnChapters').addEventListener('click', () => openSheet(elSheetChapters));
  document.getElementById('btnSettings').addEventListener('click', () => openSheet(elSheetSettings));
  elBackdrop.addEventListener('click', closeSheets);
  document.querySelectorAll('[data-close-sheet]').forEach((b) => b.addEventListener('click', closeSheets));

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
    if (!state.episode) return;
    const epMeta = state.catalog?.episodes.find((e) => e.id === state.episode.id);
    if (epMeta && epMeta.srt) {
      const a = document.createElement('a');
      a.href = epMeta.srt;
      a.download = `${state.episode.id}_fa.srt`;
      a.click();
    }
  });

  // Keyboard shortcuts for desktop users
  document.addEventListener('keydown', (e) => {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;
    if (e.code === 'Space') { e.preventDefault(); elPlayBtn.click(); }
    else if (e.code === 'ArrowRight') { e.preventDefault(); document.getElementById('btnBack15').click(); }
    else if (e.code === 'ArrowLeft') { e.preventDefault(); document.getElementById('btnFwd15').click(); }
  });

  // Register Service Worker for PWA installability
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }

  // Boot
  loadStorage();
  applyPrefsToDOM();
  loadCatalog().catch((err) => {
    elEpTitle.textContent = 'خطا در بارگذاری';
    elStreamView.innerHTML = `<div class="empty-state">${escapeHtml(err.message)}</div>`;
  });
})();
