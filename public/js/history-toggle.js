/* ═══════════════════════════════════════════════════════════════
   History Toggle — Dynamic History Panel
   NEW standalone system — does NOT modify or replace the sidebar.
   Uses REAL /api/chat-history/text and /api/chat-history/video data.
   ═══════════════════════════════════════════════════════════════ */

(function () {
  'use strict';

  const sessionId = localStorage.getItem('sessionId') || sessionStorage.getItem('sessionId');
  if (!sessionId) return;

  const headers = () => ({
    'Content-Type': 'application/json',
    Authorization: `Bearer ${sessionId}`
  });

  const api = async (url, opts = {}) => {
    try {
      const r = await fetch(url, { headers: headers(), ...opts });
      if (r.status === 401) return null;
      return r.json();
    } catch { return null; }
  };

  // ── Helpers ──
  const esc = (v) => {
    const t = document.createElement('span');
    t.textContent = v == null ? '' : String(v);
    return t.innerHTML;
  };

  function timeAgo(dateStr) {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    const diff = Date.now() - d.getTime();
    if (Number.isNaN(d.getTime())) return '';
    if (diff < 60000) return 'now';
    if (diff < 3600000) return Math.floor(diff / 60000) + 'm ago';
    if (diff < 86400000) return Math.floor(diff / 3600000) + 'h ago';
    return d.toLocaleDateString();
  }

  function calcDuration(startedAt, endedAt) {
    if (!startedAt) return '';
    const start = new Date(startedAt).getTime();
    const end = endedAt ? new Date(endedAt).getTime() : Date.now();
    if (Number.isNaN(start)) return '';
    const secs = Math.floor((end - start) / 1000);
    if (secs < 60) return secs + 's';
    if (secs < 3600) return Math.floor(secs / 60) + 'm ' + (secs % 60) + 's';
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    return h + 'h ' + m + 'm';
  }

  function genderIcon(g) {
    const k = String(g || '').toLowerCase();
    if (k === 'male') return '♂';
    if (k === 'female') return '♀';
    return '⚧';
  }

  function genderLabel(g) {
    const k = String(g || '').toLowerCase();
    if (k === 'male') return 'Male';
    if (k === 'female') return 'Female';
    if (k === 'other') return 'Other';
    return g || '—';
  }

  const countryToIso = {
    'afghanistan': 'af', 'albania': 'al', 'algeria': 'dz', 'andorra': 'ad', 'angola': 'ao', 'antigua and barbuda': 'ag',
    'argentina': 'ar', 'armenia': 'am', 'australia': 'au', 'austria': 'at', 'azerbaijan': 'az', 'bahamas': 'bs',
    'bahrain': 'bh', 'bangladesh': 'bd', 'barbados': 'bb', 'belarus': 'by', 'belgium': 'be', 'belize': 'bz',
    'benin': 'bj', 'bhutan': 'bt', 'bolivia': 'bo', 'bosnia and herzegovina': 'ba', 'botswana': 'bw', 'brazil': 'br',
    'brunei': 'bn', 'bulgaria': 'bg', 'burkina faso': 'bf', 'burundi': 'bi', 'cambodia': 'kh', 'cameroon': 'cm',
    'canada': 'ca', 'cape verde': 'cv', 'central african republic': 'cf', 'chad': 'td', 'chile': 'cl', 'china': 'cn',
    'colombia': 'co', 'comoros': 'km', 'congo': 'cg', 'costa rica': 'cr', 'croatia': 'hr', 'cuba': 'cu',
    'cyprus': 'cy', 'czech republic': 'cz', 'denmark': 'dk', 'djibouti': 'dj', 'dominica': 'dm', 'dominican republic': 'do',
    'ecuador': 'ec', 'egypt': 'eg', 'el salvador': 'sv', 'equatorial guinea': 'gq', 'eritrea': 'er', 'estonia': 'ee',
    'eswatini': 'sz', 'ethiopia': 'et', 'fiji': 'fj', 'finland': 'fi', 'france': 'fr', 'gabon': 'ga',
    'gambia': 'gm', 'georgia': 'ge', 'germany': 'de', 'ghana': 'gh', 'greece': 'gr', 'grenada': 'gd',
    'guatemala': 'gt', 'guinea': 'gn', 'guinea-bissau': 'gw', 'guyana': 'gy', 'haiti': 'ht', 'honduras': 'hn',
    'hungary': 'hu', 'iceland': 'is', 'india': 'in', 'indonesia': 'id', 'iran': 'ir', 'iraq': 'iq',
    'ireland': 'ie', 'israel': 'il', 'italy': 'it', 'jamaica': 'jm', 'japan': 'jp', 'jordan': 'jo',
    'kazakhstan': 'kz', 'kenya': 'ke', 'kiribati': 'ki', 'north korea': 'kp', 'south korea': 'kr', 'kuwait': 'kw',
    'kyrgyzstan': 'kg', 'laos': 'la', 'latvia': 'lv', 'lebanon': 'lb', 'lesotho': 'ls', 'liberia': 'lr',
    'libya': 'ly', 'liechtenstein': 'li', 'lithuania': 'lt', 'luxembourg': 'lu', 'madagascar': 'mg', 'malawi': 'mw',
    'malaysia': 'my', 'maldives': 'mv', 'mali': 'ml', 'malta': 'mt', 'marshall islands': 'mh', 'mauritania': 'mr',
    'mauritius': 'mu', 'mexico': 'mx', 'micronesia': 'fm', 'moldova': 'md', 'monaco': 'mc', 'mongolia': 'mn',
    'montenegro': 'me', 'morocco': 'ma', 'mozambique': 'mz', 'myanmar': 'mm', 'namibia': 'na', 'nauru': 'nr',
    'nepal': 'np', 'netherlands': 'nl', 'new zealand': 'nz', 'nicaragua': 'ni', 'niger': 'ne', 'nigeria': 'ng',
    'north macedonia': 'mk', 'norway': 'no', 'oman': 'om', 'pakistan': 'pk', 'palau': 'pw', 'panama': 'pa',
    'papua new guinea': 'pg', 'paraguay': 'py', 'peru': 'pe', 'philippines': 'ph', 'poland': 'pl', 'portugal': 'pt',
    'qatar': 'qa', 'romania': 'ro', 'russia': 'ru', 'rwanda': 'rw', 'saint kitts and nevis': 'kn', 'saint lucia': 'lc',
    'saint vincent': 'vc', 'samoa': 'ws', 'san marino': 'sm', 'sao tome and principe': 'st', 'saudi arabia': 'sa',
    'senegal': 'sn', 'serbia': 'rs', 'seychelles': 'sc', 'sierra leone': 'sl', 'singapore': 'sg', 'slovakia': 'sk',
    'slovenia': 'si', 'solomon islands': 'sb', 'somalia': 'so', 'south africa': 'za', 'spain': 'es', 'sri lanka': 'lk',
    'sudan': 'sd', 'suriname': 'sr', 'sweden': 'se', 'switzerland': 'ch', 'syria': 'sy', 'taiwan': 'tw',
    'tajikistan': 'tj', 'tanzania': 'tz', 'thailand': 'th', 'timor-leste': 'tl', 'togo': 'tg', 'tonga': 'to',
    'trinidad and tobago': 'tt', 'tunisia': 'tn', 'turkey': 'tr', 'turkmenistan': 'tm', 'tuvalu': 'tv', 'uganda': 'ug',
    'ukraine': 'ua', 'united arab emirates': 'ae', 'united kingdom': 'gb', 'uk': 'gb', 'united states': 'us', 'usa': 'us',
    'uruguay': 'uy', 'uzbekistan': 'uz', 'vanuatu': 'vu', 'vatican city': 'va', 'venezuela': 've', 'vietnam': 'vn',
    'yemen': 'ye', 'zambia': 'zm', 'zimbabwe': 'zw'
  };

  function getCountryIso(c) {
    const s = String(c || '').trim().toLowerCase();
    if (!s) return '';
    if (/^[a-z]{2}$/i.test(s)) return s.toLowerCase();
    return countryToIso[s] || '';
  }

  // ── State ──
  let isOpen = false;
  let activeTab = 'video'; // 'video' | 'text'
  let cachedVideo = null;
  let cachedText = null;

  // ── DOM Elements ──
  let backdrop, panel, toggleBtn;
  let videoTabBtn, textTabBtn, videoCount, textCount;
  let contentArea;

  // ── Build Toggle Button ──
  function createToggleButton() {
    toggleBtn = document.createElement('button');
    toggleBtn.className = 'ht-toggle-btn';
    toggleBtn.id = 'ht-toggle-btn';
    toggleBtn.title = 'Chat History';
    toggleBtn.type = 'button';
    toggleBtn.innerHTML = `
      <span class="ht-toggle-icon">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="10"/>
          <polyline points="12 6 12 12 16 14"/>
        </svg>
      </span>`;
    toggleBtn.addEventListener('click', () => {
      if (isOpen) close();
      else open();
    });
    document.body.appendChild(toggleBtn);
  }

  // ── Build Panel ──
  function createPanel() {
    backdrop = document.createElement('div');
    backdrop.className = 'ht-backdrop';
    backdrop.id = 'ht-backdrop';
    backdrop.addEventListener('click', close);

    panel = document.createElement('div');
    panel.className = 'ht-panel';
    panel.id = 'ht-panel';

    panel.innerHTML = `
      <div class="ht-header">
        <div class="ht-header-title">
          <img src="/assets/history/time.svg" class="ht-title-svg" alt="" />
          <span>Chat History</span>
        </div>
        <button class="ht-close-btn" id="ht-close-btn" type="button" title="Close">✕</button>
      </div>
      <div class="ht-tabs">
        <button class="ht-tab active" id="ht-tab-video" type="button" data-tab="video">
          <img src="/assets/history/video.svg" class="ht-tab-svg" alt="" />
          <span>Video History</span>
          <span class="ht-tab-count" id="ht-count-video">—</span>
        </button>
        <button class="ht-tab" id="ht-tab-text" type="button" data-tab="text">
          <img src="/assets/history/chat.svg" class="ht-tab-svg" alt="" />
          <span>Chat History</span>
          <span class="ht-tab-count" id="ht-count-text">—</span>
        </button>
      </div>
      <div class="ht-content" id="ht-content"></div>
    `;

    document.body.appendChild(backdrop);
    document.body.appendChild(panel);

    // Wire up close button
    panel.querySelector('#ht-close-btn').addEventListener('click', close);

    // Wire up tabs
    videoTabBtn = panel.querySelector('#ht-tab-video');
    textTabBtn = panel.querySelector('#ht-tab-text');
    videoCount = panel.querySelector('#ht-count-video');
    textCount = panel.querySelector('#ht-count-text');
    contentArea = panel.querySelector('#ht-content');

    videoTabBtn.addEventListener('click', () => switchTab('video'));
    textTabBtn.addEventListener('click', () => switchTab('text'));
  }

  // ── Open / Close ──
  function open() {
    if (isOpen) return;
    isOpen = true;
    backdrop.classList.add('open');
    panel.classList.add('open');
    // Load both counts, then active tab data
    loadBothCounts();
    loadTab(activeTab);
  }

  // ── Close ──
  function close() {
    if (!isOpen) return;
    isOpen = false;
    backdrop.classList.remove('open');
    panel.classList.remove('open');
  }

  function switchTab(tab) {
    if (tab === activeTab) return;
    activeTab = tab;
    videoTabBtn.classList.toggle('active', tab === 'video');
    textTabBtn.classList.toggle('active', tab === 'text');
    loadTab(tab);
  }

  // ── Load Counts ──
  async function loadBothCounts() {
    const [vRes, tRes] = await Promise.all([
      api('/api/chat-history/video'),
      api('/api/chat-history/text')
    ]);
    const vHistory = vRes?.success && Array.isArray(vRes.history) ? vRes.history : [];
    const tHistory = tRes?.success && Array.isArray(tRes.history) ? tRes.history : [];
    cachedVideo = vHistory;
    cachedText = tHistory;
    videoCount.textContent = vHistory.length || '0';
    textCount.textContent = tHistory.length || '0';
  }

  // ── Load Tab ──
  async function loadTab(type) {
    contentArea.innerHTML = `
      <div class="ht-loading">
        <div class="ht-spinner"></div>
        <div class="ht-loading-text">Loading ${type === 'video' ? 'video' : 'chat'} history...</div>
      </div>`;

    let history;
    if (type === 'video' && cachedVideo) {
      history = cachedVideo;
    } else if (type === 'text' && cachedText) {
      history = cachedText;
    } else {
      const data = await api(`/api/chat-history/${type}`);
      history = data?.success && Array.isArray(data.history) ? data.history : [];
      if (type === 'video') cachedVideo = history;
      else cachedText = history;
    }

    renderHistory(history, type);
  }

  // ── Render History List ──
  function renderHistory(history, type) {
    contentArea.innerHTML = '';

    if (!history.length) {
      const emptyInfo = type === 'video'
        ? { icon: '📹', title: 'No video chats yet', desc: 'Your recent video chat sessions will appear here.' }
        : { icon: '💬', title: 'No text chats yet', desc: 'Your recent text chat sessions will appear here.' };
      contentArea.innerHTML = `
        <div class="ht-empty">
          <div class="ht-empty-icon">${emptyInfo.icon}</div>
          <div class="ht-empty-title">${emptyInfo.title}</div>
          <div class="ht-empty-desc">${emptyInfo.desc}</div>
        </div>`;
      return;
    }

    history.forEach((item) => {
      contentArea.appendChild(createHistoryCard(item, type));
    });
  }

  // ── Build History Card ──
  function createHistoryCard(item, type) {
    const card = document.createElement('div');
    card.className = 'ht-card';

    const uid = item.other_user_id || item.friend_id || item.user_id || item.id || '';
    const username = item.other_username || item.username || 'Anonymous';
    const avatarUrl = item.avatar_url || item.avatarUrl || '';
    const country = item.country || '';
    const city = item.city || '';
    const gender = item.gender || '';
    const isOnline = !!item.online_status;
    const timeSrc = item.started_at || item.last_message_time || item.created_at || item.ended_at || '';
    const letter = (username || '?')[0].toUpperCase();
    const locationStr = [city, country].filter(Boolean).join(', ') || '—';
    const dur = calcDuration(item.started_at, item.ended_at);

    const countryIso = getCountryIso(country);
    let flagImgHTML = '';
    if (countryIso) {
      flagImgHTML = `<img src="https://hatscripts.github.io/circle-flags/flags/${esc(countryIso)}.svg" class="ht-flag-img" alt="" />`;
    } else {
      flagImgHTML = `<span class="ht-meta-icon">📍</span>`;
    }

    card.innerHTML = `
      <div class="ht-avatar">
        ${avatarUrl ? `<img src="${esc(avatarUrl)}" alt="">` : esc(letter)}
        <span class="ht-avatar-status ${isOnline ? 'online' : ''}"></span>
      </div>
      <div class="ht-info">
        <div class="ht-name">${esc(username)}</div>
        <div class="ht-meta-row">
          <span class="ht-meta-item">
            ${flagImgHTML}
            <span class="ht-meta-text">${esc(locationStr)}</span>
          </span>
          <span class="ht-meta-separator"></span>
          <span class="ht-meta-item">
            <span class="ht-gender-icon ${esc(gender.toLowerCase())}">${genderIcon(gender)}</span>
            <span class="ht-meta-text">${esc(genderLabel(gender))}</span>
          </span>
          ${dur ? `
            <span class="ht-meta-separator"></span>
            <span class="ht-meta-item">
              <span class="ht-duration-icon">⏱</span>
              <span class="ht-meta-text">${esc(dur)}</span>
            </span>
          ` : ''}
          <span class="ht-meta-separator"></span>
          <span class="ht-meta-item">
            <span class="ht-meta-text">${esc(timeAgo(timeSrc))}</span>
          </span>
        </div>
      </div>
      <div class="ht-actions">
        <button class="ht-action-btn ht-add-btn" data-uid="${esc(String(uid))}" type="button">
          <span>👤</span> Add Friend
        </button>
        <button class="ht-action-btn ht-report-btn" data-uid="${esc(String(uid))}" data-type="${esc(type)}" type="button">
          <img src="/assets/history/report.svg" class="ht-report-svg" alt="" /> Report
        </button>
      </div>
    `;

    // ── Wire Add Friend ──
    const addBtn = card.querySelector('.ht-add-btn');
    if (addBtn && uid) {
      addBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        sendFriendRequest(uid, addBtn);
      });
    }

    // ── Wire Report ──
    const reportBtn = card.querySelector('.ht-report-btn');
    if (reportBtn && uid) {
      reportBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openReport(uid, type);
      });
    }

    return card;
  }

  // ── Add Friend ──
  async function sendFriendRequest(userId, btn) {
    if (!userId || !btn) return;
    btn.disabled = true;
    btn.innerHTML = '<span>⏳</span> Sending...';

    const data = await api('/api/friend-request', {
      method: 'POST',
      body: JSON.stringify({ userId: Number(userId) })
    });

    if (data?.success) {
      btn.innerHTML = '<span>✓</span> Sent';
      btn.classList.add('sent');
    } else {
      const errMsg = data?.error || 'Failed';
      btn.innerHTML = `<span>👤</span> ${errMsg}`;
      btn.disabled = false;
      // If already friends or already sent
      if (errMsg.toLowerCase().includes('already')) {
        btn.innerHTML = '<span>✓</span> Already sent';
        btn.classList.add('sent');
      }
    }
  }

  // ── Report User — uses existing ReportModal ──
  function openReport(userId, type) {
    if (!userId) return;
    const chatType = type === 'video' ? 'video' : 'text';
    if (window.ReportModal) {
      window.ReportModal.open(Number(userId), chatType);
    } else {
      alert('Report system unavailable.');
    }
  }

  // ── Init ──
  function init() {
    createToggleButton();
    createPanel();
  }

  // Wait for DOM
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // Expose for external use if needed
  window.HistoryToggle = { open, close, refresh: () => { cachedVideo = null; cachedText = null; if (isOpen) loadTab(activeTab); } };
})();
