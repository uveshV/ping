/* ═══════════════════════════════════════════════════════════
   PingChat History Modal — Dynamic History Toggle System
   Real data from /api/chat-history/text and /api/chat-history/video
   ═══════════════════════════════════════════════════════════ */

(function () {
  'use strict';

  const sessionId = localStorage.getItem('sessionId') || sessionStorage.getItem('sessionId');
  if (!sessionId) return;

  const headers = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${sessionId}` });
  const api = async (url, opts = {}) => {
    try {
      const r = await fetch(url, { headers: headers(), ...opts });
      if (r.status === 401) return null;
      return r.json();
    } catch {
      return null;
    }
  };

  // ─ DOM Elements ─
  const backdrop = document.getElementById('history-modal-backdrop');
  const modal = document.getElementById('history-modal');
  const modalClose = document.getElementById('history-modal-close');
  const modalToggle = document.getElementById('history-modal-toggle');
  const tabBtns = document.querySelectorAll('.history-tab-btn');
  const historyLists = {
    video: document.getElementById('history-video-list'),
    text: document.getElementById('history-text-list')
  };

  let currentTab = 'video';
  let historyCache = { video: null, text: null };
  let toastEl = document.getElementById('fs-toast');

  // ─ Helpers ─
  function esc(value) {
    const t = document.createElement('span');
    t.textContent = value == null ? '' : String(value);
    return t.innerHTML;
  }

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

  function formatDuration(startedAt, endedAt) {
    if (!startedAt || !endedAt) return '';
    const start = new Date(startedAt);
    const end = new Date(endedAt);
    const seconds = Math.floor((end - start) / 1000);
    if (seconds < 60) return `${seconds}s`;
    const minutes = Math.floor(seconds / 60);
    return `${minutes}m`;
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

  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add('visible');
    setTimeout(() => toastEl.classList.remove('visible'), 2500);
  }

  // ─ Show/Hide Modal ─
  function openModal() {
    if (!modal || !backdrop) return;
    modal.style.display = 'flex';
    backdrop.style.display = '';
    modal.classList.remove('closing');
    backdrop.classList.remove('closing');
    // Load current tab data
    loadHistoryData(currentTab);
  }

  function closeModal() {
    if (!modal || !backdrop) return;
    modal.classList.add('closing');
    backdrop.classList.add('closing');
    setTimeout(() => {
      modal.style.display = 'none';
      backdrop.style.display = 'none';
    }, 200);
  }

  // ─ Tab Switching ─
  function switchTab(tabName) {
    if (tabName === currentTab) return;
    currentTab = tabName;

    // Update tab buttons
    tabBtns.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });

    // Update history lists
    Object.keys(historyLists).forEach((key) => {
      historyLists[key].classList.toggle('active', key === tabName);
    });

    // Load data if not cached
    loadHistoryData(tabName);
  }

  // ─ Load History Data ─
  async function loadHistoryData(type) {
    const list = historyLists[type];
    if (!list) return;

    // If already cached and has content, use cache
    if (historyCache[type] !== null && list.querySelector('.history-card')) {
      return;
    }

    // Show loading
    list.innerHTML = '<div class="history-loading"><div class="history-loading-spinner"></div>Loading...</div>';

    try {
      const endpoint = type === 'video' ? '/api/chat-history/video' : '/api/chat-history/text';
      const data = await api(endpoint);
      const history = data?.success && Array.isArray(data.history) ? data.history : [];

      historyCache[type] = history;
      renderHistory(type, history);
    } catch (error) {
      console.error('Error loading history:', error);
      list.innerHTML =
        '<div class="history-empty"><div class="history-empty-icon">⚠️</div><div class="history-empty-title">Error loading history</div><div class="history-empty-desc">Please try again</div></div>';
    }
  }

  // ─ Render History Cards ─
  function renderHistory(type, history) {
    const list = historyLists[type];
    if (!list) return;

    if (!history.length) {
      const emptyIcon = type === 'video' ? '📹' : '💬';
      const emptyTitle = type === 'video' ? 'No video chats yet' : 'No text chats yet';
      const emptyDesc =
        type === 'video'
          ? 'Your recent video chats will appear here.'
          : 'Your recent text chats will appear here.';

      list.innerHTML = `
        <div class="history-empty">
          <div class="history-empty-icon">${emptyIcon}</div>
          <div class="history-empty-title">${emptyTitle}</div>
          <div class="history-empty-desc">${emptyDesc}</div>
        </div>`;
      return;
    }

    list.innerHTML = '';
    history.forEach((item) => {
      const card = renderCard(item, type);
      list.appendChild(card);
    });
  }

  function renderCard(item, type) {
    const card = document.createElement('div');
    card.className = 'history-card';

    // Handle both direct fields and nested otherUser object
    const userId = item.other_user_id || (item.otherUser?.id) || '';
    const username = item.other_username || item.username || item.otherUser?.username || 'Anonymous';
    const avatarUrl = item.avatar_url || item.avatarUrl || item.otherUser?.avatar_url || '';
    const country = item.country || item.otherUser?.country || '';
    const city = item.city || item.otherUser?.city || '';
    const gender = item.gender || item.otherUser?.gender || '';
    const onlineStatus = item.online_status || item.otherUser?.onlineStatus;
    const timeStr = timeAgo(item.ended_at || item.started_at || item.created_at || '');
    const duration = formatDuration(item.started_at, item.ended_at);

    const locationStr = [city, country].filter(Boolean).join(', ') || '—';

    // Avatar letter
    const letter = (username || '?')[0].toUpperCase();
    const avatarHTML = avatarUrl ? `<img src="${esc(avatarUrl)}" alt="">` : esc(letter);

    const offlineClass = onlineStatus ? '' : 'offline';

    const countryIso = getCountryIso(country);
    let flagImgHTML = '';
    if (countryIso) {
      flagImgHTML = `<img src="https://hatscripts.github.io/circle-flags/flags/${esc(countryIso)}.svg" class="ht-flag-img" alt="" />`;
    } else {
      flagImgHTML = `<span class="ht-meta-icon">📍</span>`;
    }

    card.innerHTML = `
      <div class="history-card-avatar ${offlineClass}">
        ${avatarHTML}
      </div>
      <div class="history-card-info">
        <div class="history-card-name">${esc(username)}</div>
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
          ${duration ? `
            <span class="ht-meta-separator"></span>
            <span class="ht-meta-item">
              <span class="ht-duration-icon">⏱</span>
              <span class="ht-meta-text">${esc(duration)}</span>
            </span>
          ` : ''}
          <span class="ht-meta-separator"></span>
          <span class="ht-meta-item">
            <span class="ht-meta-text">${esc(timeStr)}</span>
          </span>
        </div>
      </div>
      <div class="history-card-actions">
        ${
          userId
            ? `<button class="history-card-btn history-card-btn--add add-history-btn" data-uid="${esc(userId)}" type="button">+ Add</button>`
            : ''
        }
        ${
          userId
            ? `<button class="history-card-btn history-card-btn--report report-history-btn" data-uid="${esc(userId)}" data-type="${esc(type)}" type="button"><img src="/assets/history/report.svg" class="ht-report-svg" alt="" /></button>`
            : ''
        }
      </div>
    `;

    // Add friend button
    const addBtn = card.querySelector('.add-history-btn');
    if (addBtn) {
      addBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        sendFriendRequest(Number(userId), addBtn);
      });
    }

    // Report button
    const reportBtn = card.querySelector('.report-history-btn');
    if (reportBtn) {
      reportBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openReport(Number(userId), type);
      });
    }

    return card;
  }

  // ─ Send Friend Request ─
  async function sendFriendRequest(userId, btn) {
    if (!userId || !btn) return;
    btn.disabled = true;

    const data = await api('/api/friend-request', {
      method: 'POST',
      body: JSON.stringify({ userId })
    });

    if (data?.success) {
      btn.textContent = '✓ Sent';
      btn.classList.add('sent');
      toast('Request sent!');
      return;
    }

    btn.disabled = false;
    toast(data?.error || 'Error sending request');
  }

  // ─ Open Report Modal ─
  function openReport(targetUserId, chatType) {
    if (typeof window.ReportModal !== 'undefined' && window.ReportModal?.open) {
      window.ReportModal.open(targetUserId, chatType);
      return;
    }

    // Fallback: log if ReportModal not available
    console.log('Report modal not available for user:', targetUserId, 'type:', chatType);
    alert('Report feature will be available soon');
  }

  // ─ Event Listeners ─
  if (modalToggle) {
    modalToggle.addEventListener('click', openModal);
  }

  if (modalClose) {
    modalClose.addEventListener('click', closeModal);
  }

  if (backdrop) {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeModal();
    });
  }

  tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      if (tab) switchTab(tab);
    });
  });

  // ─ Show Toggle Button ─
  if (modalToggle) {
    modalToggle.style.display = '';
  }

  // ─ Export for external use ─
  window.PCHistoryModal = {
    open: openModal,
    close: closeModal,
    switchTab
  };
})();
