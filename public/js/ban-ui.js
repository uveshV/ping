const CONTROL_SELECTORS = [
  '#start-chat-card-btn',
  '#top-start-stop-btn',
  '#desk-start-btn',
  '#desk-stop-btn',
  '#desk-next-btn',
  '#desk-back-btn',
  '#skip-btn',
  '#reconnect-btn',
  '#pause-btn',
  '#resume-btn',
  '#desktop-gender-filter',
  '#desktop-country-filter',
  '#matching-gender',
  '#matching-country',
  '#top-girls-btn',
  '#back-btn',
  '#next-btn',
  '#reconnect-match-btn',
  '#skip-match-btn'
];

let countdownInterval = null;

export function disableMatchingControls() {
  CONTROL_SELECTORS.forEach(selector => {
    const els = document.querySelectorAll(selector);
    els.forEach(el => {
      el.disabled = true;
      el.classList.add('ban-disabled');
      el.style.pointerEvents = 'none';
      el.style.opacity = '0.5';
    });
  });
}

export function enableMatchingControls() {
  CONTROL_SELECTORS.forEach(selector => {
    const els = document.querySelectorAll(selector);
    els.forEach(el => {
      el.disabled = false;
      el.classList.remove('ban-disabled');
      el.style.pointerEvents = '';
      el.style.opacity = '';
    });
  });
}

export function showBanBanner(banData) {
  // Clear any existing banner first
  hideBanBanner();

  // Make sure ban-banner.css is loaded
  if (!document.getElementById('ban-banner-style')) {
    const link = document.createElement('link');
    link.id = 'ban-banner-style';
    link.rel = 'stylesheet';
    link.href = '/css/ban-banner.css';
    document.head.appendChild(link);
  }

  const banner = document.createElement('div');
  banner.id = 'ban-notification-banner';
  banner.className = 'ban-card-overlay';

  const isPerma = banData.banType === 'perma_ban';

  banner.innerHTML = `
    <div class="ban-card">
      <div class="ban-card-accent"></div>
      <button class="ban-card-close" id="ban-card-close-btn" aria-label="Close warning">✕</button>
      <div class="ban-card-body">
        <div class="ban-card-icon-wrap">
          <svg class="ban-card-icon" viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
            <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
          </svg>
        </div>
        <h3 class="ban-card-title">${isPerma ? 'Matchmaking Disabled' : 'Matchmaking Restricted'}</h3>
        <p class="ban-card-message">${banData.message || 'Your account has been restricted from matchmaking.'}</p>
        <div class="ban-card-meta">
          <div class="ban-card-reason-label">Reason</div>
          <div class="ban-card-reason-value">${banData.reason || 'Violation of Guidelines'}</div>
          ${!isPerma && banData.expires ? `
            <div class="ban-card-timer-label">Expires</div>
            <div class="ban-card-timer-value"><span id="ban-countdown-clock">--:--:--</span></div>
          ` : `
            <div class="ban-card-timer-label">Duration</div>
            <div class="ban-card-timer-value">Permanent</div>
          `}
        </div>
      </div>
    </div>
  `;

  // Append to the #main container if it exists, otherwise to body
  const mainContainer = document.getElementById('main');
  if (mainContainer) {
    mainContainer.appendChild(banner);
  } else {
    document.body.prepend(banner);
  }

  // Set up close button
  const closeBtn = banner.querySelector('#ban-card-close-btn');
  if (closeBtn) {
    closeBtn.addEventListener('click', () => {
      hideBanBanner();
    });
  }

  // Disable matching controls
  disableMatchingControls();

  // If temp ban, start countdown timer
  if (!isPerma && banData.expires) {
    startBanCountdown(banData.expires);
  }
}

export function hideBanBanner() {
  if (countdownInterval) {
    clearInterval(countdownInterval);
    countdownInterval = null;
  }
  const banner = document.getElementById('ban-notification-banner');
  if (banner) {
    banner.remove();
  }
  enableMatchingControls();
}

function startBanCountdown(expiresAt) {
  if (countdownInterval) {
    clearInterval(countdownInterval);
  }

  const expiryTime = new Date(expiresAt).getTime();

  function updateClock() {
    const now = Date.now();
    const diff = expiryTime - now;

    if (diff <= 0) {
      clearInterval(countdownInterval);
      countdownInterval = null;
      hideBanBanner();
      // Dispatch an event to allow pages to react to ban expiration (e.g. reload or reconnect)
      window.dispatchEvent(new CustomEvent('banExpired'));
      return;
    }

    const clockEl = document.getElementById('ban-countdown-clock');
    if (clockEl) {
      const hours = Math.floor(diff / 3600000);
      const minutes = Math.floor((diff % 3600000) / 60000);
      const seconds = Math.floor((diff % 60000) / 1000);

      const hStr = hours > 0 ? `${hours}h ` : '';
      const mStr = minutes > 0 || hours > 0 ? `${minutes}m ` : '';
      const sStr = `${seconds}s`;

      clockEl.textContent = `${hStr}${mStr}${sStr}`;
    }
  }

  updateClock();
  countdownInterval = setInterval(updateClock, 1000);
}

export async function checkAndApplyBanState(sessionId, applyUI = false) {
  if (!sessionId) return { banned: false };
  try {
    const res = await fetch('/api/ban-status', {
      headers: { 'Authorization': `Bearer ${sessionId}` }
    });
    if (!res.ok) {
      if (res.status === 403) {
        const data = await res.json();
        if (data?.banned) {
          if (applyUI) showBanBanner(data);
          return { banned: true, ...data };
        }
      }
      return { banned: false };
    }
    const data = await res.json();
    if (data?.banned) {
      if (applyUI) showBanBanner(data);
      return { banned: true, ...data };
    }
    return { banned: false };
  } catch (e) {
    console.error('Failed to perform pre-flight ban check:', e);
    return { banned: false };
  }
}

export function handleModerationEvent(data, onAction) {
  if (data.action === 'banned') {
    window._banState = data;
    showBanBanner(data);
    if (onAction && typeof onAction.onBanned === 'function') {
      onAction.onBanned(data);
    }
  } else if (data.action === 'unbanned') {
    window._banState = null;
    hideBanBanner();
    if (onAction && typeof onAction.onUnbanned === 'function') {
      onAction.onUnbanned();
    }
  } else if (data.action === 'warning') {
    if (onAction && typeof onAction.onWarning === 'function') {
      onAction.onWarning(data.message);
    }
  }
}
