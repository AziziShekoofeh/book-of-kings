/* ==========================================================================
   Book of Kings — Shahnameh Story Arcs & Minimalist Atmospheric SVG Covers
   Zero external image dependencies; crisp at any DPR in Light & Dark modes.
   ========================================================================== */

(function (global) {
  'use strict';

  const STORY_ARCS = [
    {
      id: 'pishdadian',
      title: 'آفرینش و پیشدادیان',
      subtitle: 'آغاز کتاب، گیومرت، هوشنگ، طهمورث و جمشید',
      episodes: ['ep001', 'ep002'],
    },
    {
      id: 'zahak-fereydoon',
      title: 'ضحاک و فریدون',
      subtitle: 'کاوه آهنگر، دماوند، سلم و تور و ایرج، کین‌خواهی',
      episodes: ['ep003', 'ep004', 'ep005', 'ep006', 'ep007'],
    },
    {
      id: 'zal-rudabeh',
      title: 'زال و رودابه',
      subtitle: 'سیمرغ و البرزکوه، دیدار در کابل و پیوند زال و رودابه',
      episodes: ['ep008', 'ep009', 'ep010', 'ep011'],
    },
    {
      id: 'rostam-rise',
      title: 'پهلوانی رستم',
      subtitle: 'تولد رستم، حمله افراسیاب، گزیدن رخش و کیقباد',
      episodes: ['ep012', 'ep013', 'ep014', 'ep015', 'ep016'],
    },
    {
      id: 'haft-khan',
      title: 'کیکاووس و هفت‌خان',
      subtitle: 'نبرد مازندران، هفت‌خان رستم، هاماوران، پرواز کاووس و هفت یل',
      episodes: ['ep017', 'ep018', 'ep019', 'ep020', 'ep021'],
    },
    {
      id: 'rostam-sohrab',
      title: 'رستم و سهراب',
      subtitle: 'سمنگان و تهمینه، گردآفرید، نبرد پدر و پسر و سوگ سهراب',
      episodes: ['ep022', 'ep023', 'ep024', 'ep025'],
    },
  ];

  // Episode -> cover motif + concise card label
  const EPISODE_ART = {
    ep001: { motif: 'cosmos', short: 'مقدمه و گیومرت' },
    ep002: { motif: 'fire', short: 'هوشنگ، طهمورث و جمشید' },
    ep003: { motif: 'kaveh', short: 'ضحاک، فریدون و کاوه' },
    ep004: { motif: 'damavand', short: 'نبرد فریدون و ضحاک' },
    ep005: { motif: 'crown', short: 'پادشاهی فریدون' },
    ep006: { motif: 'three', short: 'نبرد پسران فریدون' },
    ep007: { motif: 'vengeance', short: 'کین‌خواهی ایرج' },
    ep008: { motif: 'simorgh', short: 'منوچهر و تولد زال' },
    ep009: { motif: 'rudabeh', short: 'شروع زال و رودابه' },
    ep010: { motif: 'arch', short: 'ادامهٔ زال و رودابه' },
    ep011: { motif: 'shamsa', short: 'پایان زال و رودابه' },
    ep012: { motif: 'rostam', short: 'تولد رستم' },
    ep013: { motif: 'horizon', short: 'حملهٔ افراسیاب' },
    ep014: { motif: 'dusk', short: 'پیروزی افراسیاب' },
    ep015: { motif: 'rakhsh', short: 'مقدمهٔ رستم و افراسیاب' },
    ep016: { motif: 'clash', short: 'نبرد رستم و افراسیاب' },
    ep017: { motif: 'mazandaran', short: 'شروع نبرد مازندران' },
    ep018: { motif: 'seven', short: 'هفت خان رستم' },
    ep019: { motif: 'div', short: 'پایان نبرد مازندران' },
    ep020: { motif: 'hamavaran', short: 'نبرد هاماوران' },
    ep021: { motif: 'eagles', short: 'پرواز کاووس و هفت گردان' },
    ep022: { motif: 'samangan', short: 'شروع رستم و سهراب' },
    ep023: { motif: 'banner', short: 'فرستادن رستم به جنگ سهراب' },
    ep024: { motif: 'duel', short: 'نبرد اول رستم و سهراب' },
    ep025: { motif: 'elegy', short: 'پایان رستم و سهراب' },
  };

  function svgWrap(bgTop, bgBot, body, uid) {
    return `<svg class="ep-cover-svg" viewBox="0 0 160 140" preserveAspectRatio="xMidYMid slice" aria-hidden="true">` +
      `<defs><linearGradient id="${uid}" x1="0" y1="0" x2="0" y2="1">` +
      `<stop offset="0%" stop-color="${bgTop}"/><stop offset="100%" stop-color="${bgBot}"/>` +
      `</linearGradient></defs><rect width="160" height="140" fill="url(#${uid})"/>${body}</svg>`;
  }

  let seq = 0;
  function renderCoverSvg(epId) {
    const info = EPISODE_ART[epId] || { motif: 'shamsa', short: '' };
    const uid = `cg${++seq}`;
    switch (info.motif) {
      case 'cosmos':
        return svgWrap('#1f2a33', '#10151a',
          `<circle cx="80" cy="64" r="34" fill="#e6cfa0" fill-opacity="0.14"/>` +
          `<circle cx="80" cy="64" r="18" fill="#ebd6a7" fill-opacity="0.88"/>` +
          `<circle cx="88" cy="60" r="16" fill="#182128"/>` +
          `<circle cx="42" cy="36" r="1.8" fill="#efe2c4"/><circle cx="122" cy="44" r="1.5" fill="#efe2c4"/><circle cx="112" cy="96" r="1.4" fill="#efe2c4"/>` +
          `<path d="M0 116 Q80 98 160 116 L160 140 L0 140Z" fill="#0d1115"/>`, uid);
      case 'fire':
        return svgWrap('#2e241a', '#14100b',
          `<circle cx="80" cy="66" r="34" fill="#e0a958" fill-opacity="0.18"/>` +
          `<path d="M80 30 C94 52, 104 68, 97 88 C92 100, 68 100, 63 88 C56 68, 66 52, 80 30Z" fill="#e7b86a" fill-opacity="0.9"/>` +
          `<path d="M80 56 C87 68, 91 78, 86 88 C83 94, 77 94, 74 88 C69 78, 73 68, 80 56Z" fill="#2c2116"/>` +
          `<path d="M0 114 Q80 100 160 114 L160 140 L0 140Z" fill="#110e0a"/>`, uid);
      case 'kaveh':
        return svgWrap('#291f1a', '#130e0c',
          `<rect x="42" y="22" width="76" height="76" fill="#d89d58" fill-opacity="0.13"/>` +
          `<line x1="80" y1="18" x2="80" y2="124" stroke="#e4b46b" stroke-width="3"/>` +
          `<path d="M80 28 L122 44 L80 64 Z" fill="#cb7b3e" fill-opacity="0.88"/>` +
          `<circle cx="80" cy="22" r="5.5" fill="#f2cf88"/>`, uid);
      case 'damavand':
        return svgWrap('#3a2520', '#181110',
          `<circle cx="116" cy="38" r="18" fill="#e8ba8c" fill-opacity="0.85"/>` +
          `<path d="M-8 140 L64 46 L112 108 L134 80 L170 140 Z" fill="#1a1311"/>` +
          `<path d="M64 46 L78 65 L66 61 L55 70 Z" fill="#efe2d0" fill-opacity="0.6"/>`, uid);
      case 'crown':
        return svgWrap('#2a261d', '#14120e',
          `<circle cx="80" cy="64" r="38" fill="#e4be6d" fill-opacity="0.12"/>` +
          `<path d="M40 92 L48 52 L66 72 L80 42 L94 72 L112 52 L120 92 Z" fill="#e3ba66" fill-opacity="0.88"/>` +
          `<rect x="40" y="96" width="80" height="8" rx="3" fill="#c79740"/>`, uid);
      case 'three':
        return svgWrap('#282522', '#131210',
          `<rect x="26" y="34" width="28" height="74" rx="14" fill="#d8b989" fill-opacity="0.22"/>` +
          `<rect x="66" y="24" width="28" height="84" rx="14" fill="#e9c892" fill-opacity="0.72"/>` +
          `<rect x="106" y="34" width="28" height="74" rx="14" fill="#d8b989" fill-opacity="0.22"/>` +
          `<rect x="0" y="108" width="160" height="32" fill="#100f0d"/>`, uid);
      case 'vengeance':
        return svgWrap('#331f1f', '#150e0f',
          `<circle cx="80" cy="52" r="24" fill="#df8b6b" fill-opacity="0.8"/>` +
          `<path d="M0 104 Q44 82 80 102 T160 98 L160 140 L0 140Z" fill="#181011"/>` +
          `<line x1="80" y1="68" x2="80" y2="128" stroke="#f0d2b4" stroke-width="2.5" stroke-opacity="0.7"/>`, uid);
      case 'simorgh':
        return svgWrap('#21303b', '#10171d',
          `<circle cx="80" cy="52" r="34" fill="#dfd0a8" fill-opacity="0.14"/>` +
          `<path d="M20 72 C50 42, 72 52, 80 68 C88 52, 110 42, 140 72 C110 66, 94 78, 80 96 C66 78, 50 66, 20 72Z" fill="#ebd5a7" fill-opacity="0.88"/>` +
          `<path d="M0 116 Q80 100 160 116 L160 140 L0 140Z" fill="#0d1318"/>`, uid);
      case 'rudabeh':
        return svgWrap('#2d2129', '#161015',
          `<rect x="52" y="22" width="56" height="76" rx="28" fill="#e7b290" fill-opacity="0.22"/>` +
          `<rect x="64" y="34" width="32" height="52" rx="16" fill="#f1c6a5" fill-opacity="0.78"/>` +
          `<path d="M80 86 C72 102, 88 114, 78 134" stroke="#181116" stroke-width="4" fill="none"/>`, uid);
      case 'arch':
        return svgWrap('#282a23', '#121411',
          `<path d="M44 128 L44 64 Q44 32 80 24 Q116 32 116 64 L116 128 Z" fill="#e2cca0" fill-opacity="0.2"/>` +
          `<path d="M58 128 L58 72 Q58 46 80 40 Q102 46 102 72 L102 128 Z" fill="#ebd6ac" fill-opacity="0.76"/>` +
          `<circle cx="80" cy="108" r="10" fill="#181b16"/>`, uid);
      case 'shamsa':
        return svgWrap('#1d2e3d', '#101820',
          `<g transform="translate(80 68)" fill="none" stroke="#e5bd6e" stroke-width="2.6">` +
          `<rect x="-30" y="-30" width="60" height="60" rx="5"/>` +
          `<rect x="-30" y="-30" width="60" height="60" rx="5" transform="rotate(45)"/></g>` +
          `<circle cx="80" cy="68" r="14" fill="#e5bd6e" fill-opacity="0.82"/>`, uid);
      case 'rostam':
        return svgWrap('#302a1f', '#14120d',
          `<circle cx="80" cy="68" r="42" fill="#e2b45c" fill-opacity="0.16"/>` +
          `<polygon points="80,24 114,68 80,112 46,68" fill="none" stroke="#e5b862" stroke-width="3"/>` +
          `<circle cx="80" cy="68" r="11" fill="#e5b862"/>`, uid);
      case 'horizon':
        return svgWrap('#362c22', '#17130f',
          `<rect x="0" y="96" width="160" height="44" fill="#120f0c"/>` +
          `<circle cx="80" cy="96" r="28" fill="#e5b57c" fill-opacity="0.72"/>` +
          `<rect x="0" y="96" width="160" height="44" fill="#15110e" fill-opacity="0.92"/>` +
          `<g fill="#2d241c"><rect x="48" y="76" width="5" height="20" rx="2"/><rect x="64" y="72" width="5" height="24" rx="2"/><rect x="80" y="70" width="5" height="26" rx="2"/><rect x="96" y="74" width="5" height="22" rx="2"/><rect x="110" y="77" width="5" height="19" rx="2"/></g>`, uid);
      case 'dusk':
        return svgWrap('#2c2224', '#130f11',
          `<path d="M0 78 Q52 54 96 76 T160 66 L160 140 L0 140Z" fill="#1b1517"/>` +
          `<path d="M0 104 Q70 86 160 106 L160 140 L0 140Z" fill="#100d0e"/>` +
          `<circle cx="48" cy="42" r="14" fill="#df9b7a" fill-opacity="0.8"/>`, uid);
      case 'rakhsh':
        return svgWrap('#33291d', '#15110c',
          `<circle cx="80" cy="62" r="34" fill="#e8bf76" fill-opacity="0.18"/>` +
          `<path d="M44 104 C50 76, 66 56, 86 48 C96 44, 108 50, 114 60 C102 62, 96 70, 96 86 L96 108 L44 104Z" fill="#e8c37f" fill-opacity="0.86"/>` +
          `<rect x="0" y="106" width="160" height="34" fill="#130f0b"/>`, uid);
      case 'clash':
        return svgWrap('#2b201b', '#130e0c',
          `<line x1="36" y1="108" x2="124" y2="30" stroke="#e5b96c" stroke-width="3.2" stroke-linecap="round"/>` +
          `<line x1="124" y1="108" x2="36" y2="30" stroke="#c98552" stroke-width="3.2" stroke-linecap="round"/>` +
          `<circle cx="80" cy="69" r="12" fill="#f0d394" fill-opacity="0.85"/>`, uid);
      case 'mazandaran':
        return svgWrap('#1e2d29', '#0f1715',
          `<circle cx="80" cy="44" r="20" fill="#d8e0c8" fill-opacity="0.72"/>` +
          `<path d="M0 140 L26 78 L54 140 Z M44 140 L80 62 L116 140 Z M104 140 L134 80 L160 140 Z" fill="#101816"/>`, uid);
      case 'seven':
        return svgWrap('#28231d', '#13110e',
          `<circle cx="80" cy="68" r="44" fill="none" stroke="#e0b566" stroke-width="1.5" stroke-opacity="0.35"/>` +
          `<g fill="#e8c174">` +
          `<circle cx="80" cy="24" r="4.5"/><circle cx="114" cy="40" r="4.5"/><circle cx="122" cy="78" r="4.5"/>` +
          `<circle cx="100" cy="108" r="4.5"/><circle cx="60" cy="108" r="4.5"/><circle cx="38" cy="78" r="4.5"/><circle cx="46" cy="40" r="4.5"/>` +
          `</g><circle cx="80" cy="68" r="14" fill="#e8c174" fill-opacity="0.88"/>`, uid);
      case 'div':
        return svgWrap('#1c2026', '#0d1014',
          `<path d="M28 140 C28 54, 132 54, 132 140 Z" fill="#090c0f"/>` +
          `<circle cx="66" cy="84" r="7.5" fill="#ebd28c"/>` +
          `<circle cx="94" cy="84" r="7.5" fill="#ebd28c"/>`, uid);
      case 'eagles':
        return svgWrap('#22303c', '#101820',
          `<circle cx="80" cy="40" r="24" fill="#ecd7a8" fill-opacity="0.16"/>` +
          `<path d="M24 56 Q52 34 80 54 Q108 34 136 56 Q106 48 80 68 Q54 48 24 56 Z" fill="#ebd5a6" fill-opacity="0.86"/>` +
          `<rect x="64" y="70" width="32" height="18" rx="4" fill="#d3a862" fill-opacity="0.82"/>` +
          `<path d="M0 116 Q80 100 160 116 L160 140 L0 140Z" fill="#0d131a"/>`, uid);
      case 'samangan':
        return svgWrap('#272231', '#120f18',
          `<circle cx="110" cy="40" r="14" fill="#f0d9a8" fill-opacity="0.85"/>` +
          `<circle cx="116" cy="36" r="12" fill="#231e2c"/>` +
          `<path d="M46 128 L46 66 Q46 38 80 30 Q114 38 114 66 L114 128 Z" fill="#e2c29b" fill-opacity="0.18"/>` +
          `<circle cx="80" cy="84" r="15" fill="none" stroke="#eac684" stroke-width="2.4"/>` +
          `<circle cx="80" cy="84" r="6" fill="#eac684" fill-opacity="0.85"/>`, uid);
      case 'banner':
        return svgWrap('#2f241c', '#15100d',
          `<path d="M0 112 Q80 96 160 112 L160 140 L0 140Z" fill="#100d0a"/>` +
          `<line x1="62" y1="22" x2="62" y2="118" stroke="#e8c37c" stroke-width="3"/>` +
          `<path d="M62 28 L120 42 L106 56 L120 70 L62 74 Z" fill="#c97d48" fill-opacity="0.88"/>` +
          `<circle cx="62" cy="20" r="4.5" fill="#f2d699"/>`, uid);
      case 'duel':
        return svgWrap('#331e1c', '#150d0c',
          `<circle cx="80" cy="68" r="38" fill="#e09a68" fill-opacity="0.15"/>` +
          `<path d="M36 106 L80 34 L124 106" fill="none" stroke="#ebb978" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>` +
          `<line x1="48" y1="84" x2="112" y2="54" stroke="#d47b54" stroke-width="3" stroke-linecap="round"/>` +
          `<circle cx="80" cy="69" r="9" fill="#f3d6a2"/>`, uid);
      case 'elegy':
        return svgWrap('#212228', '#0e0f13',
          `<circle cx="80" cy="60" r="32" fill="#d9c6a0" fill-opacity="0.12"/>` +
          `<circle cx="80" cy="60" r="14" fill="none" stroke="#e5c88c" stroke-width="2.4"/>` +
          `<path d="M68 60 L92 60" stroke="#181920" stroke-width="3"/>` +
          `<path d="M0 108 Q80 92 160 108 L160 140 L0 140Z" fill="#0b0c0f"/>`, uid);
      case 'hamavaran':
      default:
        return svgWrap('#1f2c38', '#0f161d',
          `<circle cx="80" cy="52" r="22" fill="#ecd5a4" fill-opacity="0.86"/>` +
          `<path d="M0 96 Q40 84 80 96 T160 96 L160 140 L0 140Z" fill="#141e27"/>` +
          `<path d="M0 114 Q40 104 80 114 T160 114 L160 140 L0 140Z" fill="#0c1218"/>`, uid);
    }
  }

  function getArcForEpisode(epId) {
    return STORY_ARCS.find((a) => a.episodes.includes(epId)) || null;
  }

  function getShortTitle(ep) {
    const info = EPISODE_ART[ep.id];
    if (info && info.short) return info.short;
    const parts = String(ep.title || '').split(':');
    return (parts[1] || parts[0] || '').trim();
  }

  global.FerdowsiCovers = {
    STORY_ARCS,
    EPISODE_ART,
    renderCoverSvg,
    getArcForEpisode,
    getShortTitle,
  };
})(window);
