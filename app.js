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

  const state = {
    catalog: null,
    episode: null,
    items: [],
    chapters: [],
    view: 'stream', // 'stream' | 'focus' | 'bookmarks'
    filter: 'all',  // 'all' | 'v' | 'c'
    font: 'md',     // 'sm' | 'md' | 'lg'
    theme: 'light',
    showMeaning: false,
    speed: 1,
    manualOffset: 0,
    autoOffset: 0,  // Auto-compensates if Acast dynamic pre-roll length changes
    search: '',
    activeId: null,
    autoFollow: true,
    isScrubbing: false,
    lastSaveTs: 0,
    bookmarks: {},  // { [epId]: number[] }
    progress: {},   // { [epId]: { time, duration, updatedAt } }
  };

  // DOM References
  const audio = document.getElementById('audioPlayer');
  const elPodcastName = document.getElementById('podcastName');
  const elEpTitle = document.getElementById('episodeTitle');
  const elCurrentChap = document.getElementById('currentChapterName');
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
    toastTimer = setTimeout(() => elToast.classList.remove('is-visible'), 2000);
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
      }));
    } catch (_) {}
  }

  function saveProgress(force) {
    if (!state.episode) return;
    const now = Date.now();
    if (!force && now - state.lastSaveTs < 2000) return;
    state.lastSaveTs = now;
    const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : state.episode.expectedDuration;
    state.progress[state.episode.id] = {
      time: Math.max(0, audio.currentTime || 0),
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

  // ---------- Time Mapping (with Auto Pre-Roll Compensation) ----------
  function itemToAudioTime(itemTime) {
    return Math.max(0, itemTime + state.autoOffset - state.manualOffset);
  }
  function audioToItemTime(audioTime) {
    return audioTime - state.autoOffset + state.manualOffset;
  }
  function displayClockForItem(itemTime) {
    // Show episode-relative clock (00:00 at actual episode start) when >= episodeStart
    const epStart = state.episode ? state.episode.episodeStart : 0;
    if (itemTime >= epStart - 1) return fmtClock(itemTime - epStart);
    return `معرفی ${fmtClock(itemTime)}`;
  }

  // ---------- Data Loading ----------
  async function loadCatalog() {
    const res = await fetch('episodes/index.json');
    if (!res.ok) throw new Error('فهرست قسمت‌ها بارگذاری نشد');
    state.catalog = await res.json();
    elPodcastName.textContent = state.catalog.podcast.title;
    renderEpisodesSheet();

    // Pick requested ?ep= or last listened or first episode
    const params = new URLSearchParams(window.location.search);
    const reqId = params.get('ep');
    let target = state.catalog.episodes.find((e) => e.id === reqId);
    if (!target) {
      // Pick most recently listened episode if any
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
    if (target) await loadEpisode(target);
  }

  async function loadEpisode(epMeta) {
    elStatus.textContent = 'در حال بارگذاری متن...';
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
    elStatus.textContent = '';

    // Bind audio stream
    audio.src = ep.audioUrl;
    audio.playbackRate = state.speed;

    // Restore saved position (or default cleanly to episodeStart, skipping Acast pre-roll!)
    const saved = state.progress[ep.id];
    const initialTime = (saved && saved.time > 5 && saved.time < ep.expectedDuration - 10)
      ? saved.time
      : (ep.episodeStart || 0);

    const setInitialPos = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 30) {
        const diff = audio.duration - ep.expectedDuration;
        state.autoOffset = Math.abs(diff) > 5 ? diff : 0;
        elScrubber.max = String(Math.floor(audio.duration));
      } else {
        elScrubber.max = String(Math.floor(ep.expectedDuration));
      }
      const clamped = Math.min(Math.max(0, initialTime), Number(elScrubber.max) - 1);
      try { audio.currentTime = clamped; } catch (_) {}
      updateTimeUI();
      syncActiveCue(true);
      updateMediaSession();
    };

    if (audio.readyState >= 1) {
      setInitialPos();
    } else {
      audio.addEventListener('loadedmetadata', setInitialPos, { once: true });
    }

    // Show helpful resume notice if returning mid-episode
    if (saved && saved.time > (ep.episodeStart || 0) + 15) {
      const epClock = fmtClock(Math.max(0, saved.time - (ep.episodeStart || 0)));
      showNotice(`ادامه از دقیقهٔ ${toFa(epClock)} (جایی که دفعهٔ قبل متوقف کردید)`, 'پخش از همین‌جا', () => {
        hideNotice();
        playAudio();
      });
    } else {
      hideNotice();
    }

    renderChaptersSheet();
    renderEpisodesSheet();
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

  // ---------- Rendering ----------
  function getFilteredItems() {
    const q = normSearch(state.search);
    const epId = state.episode ? state.episode.id : '';
    const marks = state.bookmarks[epId] || [];

    return state.items.filter((it) => {
      if (state.view === 'bookmarks') {
        if (!marks.includes(it.id)) return false;
      } else {
        // Hide Acast preroll items in stream unless user is currently listening inside preroll
        if (it.t === 'p' && audioToItemTime(audio.currentTime || 0) >= (state.episode?.episodeStart || 0) - 2) {
          return false;
        }
        if (state.filter === 'v' && it.t !== 'v') return false;
        if (state.filter === 'c' && it.t === 'v') return false;
      }
      if (q && !it._norm.includes(q)) return false;
      return true;
    });
  }

  function renderStream() {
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
    elCurrentChap.textContent = cur.t === 'p' ? 'معرفی ابتدایی' : (ch ? ch.short : 'مقدمه پادکست');

    // If listening inside Acast preroll, offer one-tap skip to episode start
    if (cur.t === 'p' && state.episode && state.episode.episodeStart > 10) {
      showNotice('در حال پخش معرفی ابتدایی سایت ماجرای ایران', 'پرش به آغاز قسمت ←', () => {
        hideNotice();
        seekAndPlay(itemToAudioTime(state.episode.episodeStart));
      });
    } else if (!elNotice.classList.contains('is-hidden') && elNoticeText.textContent.includes('معرفی ابتدایی')) {
      hideNotice();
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
      btn.addEventListener('click', () => {
        closeSheets();
        if (!state.episode || state.episode.id !== ep.id) loadEpisode(ep);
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
    const p = audio.play();
    if (p && typeof p.catch === 'function') {
      p.catch(() => {
        elStatus.textContent = 'برای شروع، دوباره روی پخش بزنید';
      });
    }
  }

  function seekAndPlay(targetAudioSec) {
    const maxD = Number.isFinite(audio.duration) && audio.duration > 0
      ? audio.duration
      : (state.episode ? state.episode.expectedDuration : 4642);
    const clamped = Math.max(0, Math.min(maxD - 0.5, targetAudioSec));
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
    const cur = audio.currentTime || 0;
    const dur = Number.isFinite(audio.duration) && audio.duration > 0
      ? audio.duration
      : (state.episode ? state.episode.expectedDuration : 0);
    if (!state.isScrubbing) {
      elScrubber.max = String(Math.max(1, Math.floor(dur)));
      elScrubber.value = String(Math.floor(cur));
    }
    const epStart = state.episode ? state.episode.episodeStart + state.autoOffset : 0;
    elElapsed.textContent = cur >= epStart - 1 ? fmtClock(cur - epStart) : fmtClock(cur);
    elRemaining.textContent = `-${fmtClock(Math.max(0, dur - cur))}`;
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
        audio.currentTime = Math.max(0, audio.currentTime - 15);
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
  });
  audio.addEventListener('pause', () => {
    updatePlayGlyph();
    saveProgress(true);
  });
  audio.addEventListener('waiting', () => { elStatus.textContent = 'در حال بافر صدا...'; });
  audio.addEventListener('playing', () => { elStatus.textContent = ''; });
  audio.addEventListener('error', () => {
    elStatus.textContent = 'خطا در اتصال به فایل صوتی پادکست';
    elStatus.classList.add('is-error');
  });
  audio.addEventListener('timeupdate', () => {
    updateTimeUI();
    applyActiveHighlight(true);
    saveProgress(false);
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
    audio.currentTime = Math.max(0, (audio.currentTime || 0) - 15);
    updateTimeUI();
    syncActiveCue(true);
  });
  document.getElementById('btnFwd15').addEventListener('click', () => {
    const dur = audio.duration || (state.episode?.expectedDuration || 4642);
    audio.currentTime = Math.min(dur - 0.5, (audio.currentTime || 0) + 15);
    updateTimeUI();
    syncActiveCue(true);
  });

  elScrubber.addEventListener('pointerdown', () => { state.isScrubbing = true; });
  elScrubber.addEventListener('input', () => {
    const val = Number(elScrubber.value);
    const epStart = state.episode ? state.episode.episodeStart + state.autoOffset : 0;
    elElapsed.textContent = val >= epStart - 1 ? fmtClock(val - epStart) : fmtClock(val);
  });
  elScrubber.addEventListener('change', () => {
    state.isScrubbing = false;
    audio.currentTime = Number(elScrubber.value);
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
      state.view = btn.dataset.view;
      document.querySelectorAll('[data-view]').forEach((b) => {
        const act = b.dataset.view === state.view;
        b.classList.toggle('is-active', act);
        b.setAttribute('aria-selected', String(act));
      });
      renderStream();
      if (state.view === 'stream') {
        scrollGuard = false;
        state.autoFollow = true;
        elBackToLive.classList.remove('is-visible');
        syncActiveCue(true);
      }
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
      document.getElementById('tabStream').click();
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

  // Theme toggle
  document.getElementById('btnThemeToggle').addEventListener('click', () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    applyPrefsToDOM();
    savePrefs();
  });

  // Sheets
  document.getElementById('btnEpisodes').addEventListener('click', () => {
    renderEpisodesSheet();
    openSheet(elSheetEpisodes);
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
    const startT = itemToAudioTime(state.episode.episodeStart || 0);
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
