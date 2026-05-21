/* ═══════════════════════════════════════════════════════════
   PingChat Auth Modal — auth-modal.js
   Omegle-style onboarding authentication flow
   Handles: Google, Apple, Facebook, Guest login
   With 18+ confirmation popup logic
   ═══════════════════════════════════════════════════════════ */

(function () {
  'use strict';

  // ── State ──────────────────────────────────────────────────
  let pendingAuthAction = null; // 'google' | 'apple' | 'facebook' | 'guest'
  let ageCheckbox = null;

  // ── DOM helpers ────────────────────────────────────────────
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => document.querySelectorAll(s);

  // ── Build auth modal HTML ──────────────────────────────────
  function createAuthModalHTML() {
    return `
    <!-- Auth Modal Backdrop -->
    <div class="auth-modal-backdrop" id="auth-modal-backdrop">
      <div class="auth-modal-card">
        <button class="auth-modal-close" id="auth-modal-close" type="button" aria-label="Close">&times;</button>

        <!-- Logo -->
        <div class="auth-modal-logo">
          <span class="auth-modal-logo-icon">P</span>
          <span class="auth-modal-logo-text">PingChat</span>
        </div>
        <p class="auth-modal-subtitle">Sign in for a world of connections and new friends</p>

        <!-- Auth Buttons -->
        <div class="auth-modal-buttons">
          <button class="auth-modal-btn auth-modal-btn--google" id="auth-btn-google" type="button">
            <span class="auth-modal-btn-icon">
              <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/>
                <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
                <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
              </svg>
            </span>
            Continue with Google
          </button>

          <button class="auth-modal-btn auth-modal-btn--apple" id="auth-btn-apple" type="button">
            <span class="auth-modal-btn-icon">
              <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" fill="#ffffff">
                <path d="M17.05 20.28c-.98.95-2.05.88-3.08.4-1.09-.5-2.08-.48-3.24 0-1.44.62-2.2.44-3.06-.4C4.24 16.7 4.89 10.96 8.6 10.7c1.22.07 2.07.7 2.78.75.97-.2 1.9-.76 2.94-.69 1.25.1 2.19.58 2.8 1.5-2.56 1.53-1.95 4.89.58 5.82-.45 1.18-.99 2.34-1.66 3.2zM12.04 10.63c-.12-2.35 1.83-4.35 4.02-4.53.3 2.63-2.38 4.6-4.02 4.53z"/>
              </svg>
            </span>
            Continue with Apple
          </button>

          <button class="auth-modal-btn auth-modal-btn--facebook" id="auth-btn-facebook" type="button">
            <span class="auth-modal-btn-icon">
              <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" fill="#ffffff">
                <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
              </svg>
            </span>
            Continue with Facebook
          </button>
        </div>

        <div class="auth-modal-divider">or</div>

        <div class="auth-modal-buttons" style="margin-bottom: 1.25rem;">
          <button class="auth-modal-btn auth-modal-btn--guest" id="auth-btn-guest" type="button">
            <span class="auth-modal-btn-icon" style="font-size: 1.2rem;">👤</span>
            Continue as Guest
          </button>
        </div>

        <!-- Bottom: 18+ checkbox + Terms -->
        <div class="auth-modal-bottom">
          <label class="auth-modal-checkbox-row">
            <input type="checkbox" class="auth-modal-checkbox" id="auth-age-checkbox" />
            <span class="auth-modal-checkbox-label">
              I'm 18+ and agree to <a href="/terms/index.html" target="_blank">Terms of Service</a> &amp; <a href="/privacy/index.html" target="_blank">Privacy Policy</a>
            </span>
          </label>
        </div>
      </div>
    </div>

    <!-- Confirmation Popup (Omegle-style) -->
    <div class="auth-confirm-backdrop" id="auth-confirm-backdrop">
      <div class="auth-confirm-card">
        <div class="auth-confirm-logo">
          <span class="auth-confirm-logo-icon">P</span>
          <span class="auth-confirm-logo-text">PingChat</span>
        </div>
        <p class="auth-confirm-text">Please read and accept the following to continue using PingChat.</p>
        <p class="auth-confirm-terms">
          I'm 18+ and agree to <a href="/terms/index.html" target="_blank">Terms of Service</a> &amp; <a href="/privacy/index.html" target="_blank">Privacy Policy</a>
        </p>
        <div class="auth-confirm-actions">
          <button class="auth-confirm-btn auth-confirm-btn--disagree" id="auth-confirm-disagree" type="button">I Disagree</button>
          <button class="auth-confirm-btn auth-confirm-btn--agree" id="auth-confirm-agree" type="button">I Agree</button>
        </div>
      </div>
    </div>`;
  }

  // ── Inject modal HTML into page ────────────────────────────
  function injectAuthModal() {
    if ($('#auth-modal-backdrop')) return;
    const container = document.createElement('div');
    container.id = 'auth-modal-container';
    container.innerHTML = createAuthModalHTML();
    document.body.appendChild(container);
    ageCheckbox = $('#auth-age-checkbox');
    bindModalEvents();
  }

  // ── Show / hide main auth modal ────────────────────────────
  function showAuthModal() {
    injectAuthModal();
    const backdrop = $('#auth-modal-backdrop');
    if (backdrop) {
      backdrop.classList.add('active');
      document.body.style.overflow = 'hidden';
    }
  }

  function hideAuthModal() {
    const backdrop = $('#auth-modal-backdrop');
    if (backdrop) {
      backdrop.classList.remove('active');
      document.body.style.overflow = '';
    }
  }

  // ── Show / hide confirmation popup ─────────────────────────
  function showConfirmPopup() {
    const backdrop = $('#auth-confirm-backdrop');
    if (backdrop) {
      backdrop.classList.add('active');
    }
  }

  function hideConfirmPopup() {
    const backdrop = $('#auth-confirm-backdrop');
    if (backdrop) {
      backdrop.classList.remove('active');
    }
    pendingAuthAction = null;
  }

  // ── Auth action handler ────────────────────────────────────
  function handleAuthAction(action) {
    // If checkbox already checked, proceed immediately
    if (ageCheckbox && ageCheckbox.checked) {
      executeAuthAction(action);
      return;
    }

    // Otherwise, show confirmation popup
    pendingAuthAction = action;
    showConfirmPopup();
  }

  // ── Execute actual auth action ─────────────────────────────
  function executeAuthAction(action) {
    switch (action) {
      case 'google':
        window.location.href = '/api/auth/google';
        break;
      case 'apple':
        // Apple OAuth — placeholder, redirects like Google would
        alert('Apple Sign In is coming soon!');
        break;
      case 'facebook':
        // Facebook OAuth — placeholder
        alert('Facebook Sign In is coming soon!');
        break;
      case 'guest':
        handleGuestLogin();
        break;
    }
  }

  // ── Guest login flow ───────────────────────────────────────
  async function handleGuestLogin() {
    try {
      const response = await fetch('/api/guest-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      });

      if (response.ok) {
        const data = await response.json();
        localStorage.setItem('sessionId', data.sessionId);
        localStorage.setItem('userId', data.userId);
        localStorage.setItem('username', data.username);
        localStorage.setItem('isGuest', 'true');
        if (data.guestId) localStorage.setItem('guestId', data.guestId);

        hideAuthModal();

        // Redirect to video (which triggers the onboarding "Set Your Chat Identity" flow)
        window.location.href = '/video';
      } else {
        const err = await response.json().catch(() => ({}));
        console.error('Guest login failed:', err.error || 'Unknown error');
        alert('Guest login failed. Please try again.');
      }
    } catch (error) {
      console.error('Guest login error:', error);
      alert('Network error. Please try again.');
    }
  }

  // ── Bind modal events ──────────────────────────────────────
  function bindModalEvents() {
    // Close button
    const closeBtn = $('#auth-modal-close');
    if (closeBtn) {
      closeBtn.addEventListener('click', hideAuthModal);
    }

    // Click outside to close main modal
    const mainBackdrop = $('#auth-modal-backdrop');
    if (mainBackdrop) {
      mainBackdrop.addEventListener('click', (e) => {
        if (e.target === mainBackdrop) {
          hideAuthModal();
        }
      });
    }

    // ESC key closes modals
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        const confirmBackdrop = $('#auth-confirm-backdrop');
        if (confirmBackdrop && confirmBackdrop.classList.contains('active')) {
          hideConfirmPopup();
          return;
        }
        if (mainBackdrop && mainBackdrop.classList.contains('active')) {
          hideAuthModal();
        }
      }
    });

    // Auth buttons
    const googleBtn = $('#auth-btn-google');
    const appleBtn = $('#auth-btn-apple');
    const facebookBtn = $('#auth-btn-facebook');
    const guestBtn = $('#auth-btn-guest');

    if (googleBtn) googleBtn.addEventListener('click', () => handleAuthAction('google'));
    if (appleBtn) appleBtn.addEventListener('click', () => handleAuthAction('apple'));
    if (facebookBtn) facebookBtn.addEventListener('click', () => handleAuthAction('facebook'));
    if (guestBtn) guestBtn.addEventListener('click', () => handleAuthAction('guest'));

    // Confirmation popup buttons
    const disagreeBtn = $('#auth-confirm-disagree');
    const agreeBtn = $('#auth-confirm-agree');

    if (disagreeBtn) {
      disagreeBtn.addEventListener('click', () => {
        hideConfirmPopup();
      });
    }

    if (agreeBtn) {
      agreeBtn.addEventListener('click', () => {
        // Check the 18+ checkbox
        if (ageCheckbox) {
          ageCheckbox.checked = true;
        }
        // Hide confirmation popup
        hideConfirmPopup();
        // Execute the pending auth action
        if (pendingAuthAction) {
          const action = pendingAuthAction;
          pendingAuthAction = null;
          executeAuthAction(action);
        }
      });
    }

    // Click outside confirmation popup to close
    const confirmBackdrop = $('#auth-confirm-backdrop');
    if (confirmBackdrop) {
      confirmBackdrop.addEventListener('click', (e) => {
        if (e.target === confirmBackdrop) {
          hideConfirmPopup();
        }
      });
    }
  }

  // ── Wire up triggers on the page ───────────────────────────
  function wireAuthTriggers() {
    // "Join Free" header button
    const joinBtn = $('#pc-header-join');
    if (joinBtn) {
      joinBtn.addEventListener('click', (e) => {
        // If user is already logged in, let the link go to /signup or /dashboard naturally
        if (localStorage.getItem('sessionId')) return;
        e.preventDefault();
        showAuthModal();
      });
    }

    // Hero "Start Video Chat" button
    const heroVideoBtn = $('#hero-start-btn');
    if (heroVideoBtn) {
      heroVideoBtn.addEventListener('click', (e) => {
        if (localStorage.getItem('sessionId')) return;
        e.preventDefault();
        showAuthModal();
      });
    }

    // Hero "Text Chat" button - find the ghost button with text chat link
    const heroTextBtn = document.querySelector('.hero-actions .pc-btn--ghost[href="/chat"]');
    if (heroTextBtn) {
      heroTextBtn.addEventListener('click', (e) => {
        if (localStorage.getItem('sessionId')) return;
        e.preventDefault();
        showAuthModal();
      });
    }

    // CTA "Start Chatting Now" button
    const ctaBtn = document.querySelector('.cta-card .pc-btn--primary');
    if (ctaBtn) {
      ctaBtn.addEventListener('click', (e) => {
        if (localStorage.getItem('sessionId')) return;
        e.preventDefault();
        showAuthModal();
      });
    }

    // Any link pointing to /login or /signup should open modal instead
    document.querySelectorAll('a[href="/login"], a[href="/signup"]').forEach((link) => {
      link.addEventListener('click', (e) => {
        if (localStorage.getItem('sessionId')) return;
        e.preventDefault();
        showAuthModal();
      });
    });
  }

  // ── Initialize ─────────────────────────────────────────────
  function init() {
    // Only inject on home page (or any page that needs the auth modal)
    wireAuthTriggers();
  }

  // Expose globally for other scripts
  window.PingChatAuth = {
    show: showAuthModal,
    hide: hideAuthModal,
    init: init
  };

  // Auto-init on DOM ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
