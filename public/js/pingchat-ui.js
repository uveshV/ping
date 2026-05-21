/* ═══════════════════════════════════════════════════════════
   PingChat UI — Shared JS (theme toggle, mobile nav, FAQ, scroll reveal)
   ═══════════════════════════════════════════════════════════ */

(function () {
  'use strict';

  /* ── Theme Toggle ──────────────────────────────────────── */
  function applyLightTheme() {
    document.documentElement.setAttribute('data-theme', 'light');
    localStorage.setItem('pc-theme', 'light');
  }

  applyLightTheme();

  document.addEventListener('DOMContentLoaded', () => {
    applyLightTheme();

    const menuIcons = {
      home: '<svg viewBox="0 0 24 24" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 11 9-8 9 8"/><path d="M5 10v10h5v-6h4v6h5V10"/></svg>',
      info: '<svg viewBox="0 0 24 24" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 10v6"/><path d="M12 7h.01"/></svg>',
      rules: '<svg viewBox="0 0 24 24" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 5 6v5c0 4.5 3 8.5 7 10 4-1.5 7-5.5 7-10V6l-7-3Z"/><path d="M10 12h4"/><path d="M10 16h3"/></svg>',
      safety: '<svg viewBox="0 0 24 24" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 5 6v5c0 4.5 3 8.5 7 10 4-1.5 7-5.5 7-10V6l-7-3Z"/><path d="m9 12 2 2 4-5"/></svg>',
      blog: '<svg viewBox="0 0 24 24" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4h14v16H5z"/><path d="M8 8h8"/><path d="M8 12h8"/><path d="M8 16h5"/></svg>',
      faq: '<svg viewBox="0 0 24 24" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.6 2.6 0 0 1 5 1c0 2-2.5 2.1-2.5 4"/><path d="M12 17h.01"/></svg>',
      logout: '<svg viewBox="0 0 24 24" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 17l5-5-5-5"/><path d="M15 12H3"/><path d="M21 4v16"/></svg>'
    };

    const defaultAvatarIcon = '<span class="pc-avatar-default" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21a8 8 0 0 0-16 0"/><circle cx="12" cy="8" r="4"/></svg></span>';

    document.querySelectorAll('.pc-menu-icon[data-icon]').forEach(icon => {
      icon.innerHTML = menuIcons[icon.dataset.icon] || '';
    });

    const getSessionId = () => localStorage.getItem('sessionId') || sessionStorage.getItem('sessionId');
    const getStoredName = () => localStorage.getItem('username') || sessionStorage.getItem('username') || 'User';
    const setAvatar = (container, profile) => {
      if (!container) return;
      const avatarUrl = profile?.avatarUrl || profile?.avatar_url || localStorage.getItem('avatarUrl') || '';
      container.textContent = '';
      if (avatarUrl) {
        const img = document.createElement('img');
        img.src = avatarUrl;
        img.alt = '';
        container.appendChild(img);
        return;
      }
      container.innerHTML = defaultAvatarIcon;
    };

    const syncHeaderAuth = async () => {
      const sessionId = getSessionId();
      const join = document.getElementById('pc-header-join');
      const headerAvatar = document.getElementById('pc-header-avatar');
      const menuProfile = document.getElementById('pc-menu-profile');
      const menuName = document.getElementById('pc-menu-profile-name');
      const logout = document.getElementById('pc-menu-logout');
      if (!join && !headerAvatar && !menuProfile) return;

      // Hide both auth elements while checking auth state to prevent flicker
      if (join) join.hidden = true;
      if (headerAvatar) headerAvatar.hidden = true;
      if (menuProfile) menuProfile.hidden = true;
      if (logout) logout.hidden = true;

      if (!sessionId) {
        // User is NOT logged in - show Join Free button only
        if (join) join.hidden = false;
        return;
      }

      // User IS logged in - fetch profile and show avatar
      const fallbackProfile = { username: getStoredName() };
      let profile = fallbackProfile;
      try {
        const response = await fetch('/api/profile', { headers: { Authorization: `Bearer ${sessionId}` } });
        if (response.ok) {
          const data = await response.json();
          profile = data.profile || fallbackProfile;
        }
      } catch (error) {
        profile = fallbackProfile;
      }

      const displayName = profile.name || profile.username || fallbackProfile.username;
      if (headerAvatar) {
        headerAvatar.hidden = false;
        setAvatar(headerAvatar, profile);
      }
      if (menuProfile) {
        menuProfile.hidden = false;
        setAvatar(menuProfile.querySelector('.pc-menu-profile-avatar'), profile);
      }
      if (logout) logout.hidden = false;
      if (menuName) menuName.textContent = displayName;
    };

    syncHeaderAuth();

    /* ── Mobile Menu Toggle ─────────────────────────────── */
    document.querySelectorAll('.pc-menu-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const drawerId = btn.getAttribute('aria-controls');
        const drawer = drawerId ? document.getElementById(drawerId) : null;
        const backdrop = document.querySelector('.pc-menu-backdrop');
        if (drawer) {
          const isOpen = drawer.classList.contains('open');
          drawer.classList.toggle('open', !isOpen);
          backdrop?.classList.toggle('open', !isOpen);
          btn.classList.toggle('is-open', !isOpen);
          btn.setAttribute('aria-expanded', String(!isOpen));
          btn.setAttribute('aria-label', isOpen ? 'Open menu' : 'Close menu');
          drawer.setAttribute('aria-hidden', String(isOpen));
          document.body.classList.toggle('pc-menu-lock', !isOpen);
          return;
        }

        const nav = btn.closest('.pc-header').querySelector('.pc-nav');
        if (!nav) return;
        const isOpen = nav.classList.contains('open');
        nav.classList.toggle('open');
        btn.textContent = isOpen ? '☰' : '✕';
        btn.setAttribute('aria-expanded', !isOpen);
      });
    });

    // Close mobile nav on link click
    document.querySelectorAll('.pc-nav a').forEach(link => {
      link.addEventListener('click', () => {
        const nav = link.closest('.pc-nav');
        if (nav && nav.classList.contains('open')) {
          nav.classList.remove('open');
          const btn = nav.closest('.pc-header')?.querySelector('.pc-menu-btn');
          if (btn) {
            btn.textContent = '☰';
            btn.setAttribute('aria-expanded', 'false');
          }
        }
      });
    });

    const closeRightMenu = () => {
      const drawer = document.getElementById('pc-mobile-menu');
      const btn = document.querySelector('.pc-menu-btn[aria-controls="pc-mobile-menu"]');
      document.querySelector('.pc-menu-backdrop')?.classList.remove('open');
      drawer?.classList.remove('open');
      drawer?.setAttribute('aria-hidden', 'true');
      btn?.classList.remove('is-open');
      btn?.setAttribute('aria-expanded', 'false');
      btn?.setAttribute('aria-label', 'Open menu');
      document.body.classList.remove('pc-menu-lock');
    };

    document.querySelectorAll('[data-menu-close], .pc-menu-list a, .pc-menu-profile').forEach(el => {
      el.addEventListener('click', closeRightMenu);
    });

    document.addEventListener('keydown', event => {
      if (event.key === 'Escape') closeRightMenu();
    });

    document.getElementById('pc-menu-logout')?.addEventListener('click', async () => {
      const sessionId = getSessionId();
      if (sessionId) {
        try {
          await fetch('/api/logout', {
            method: 'POST',
            headers: { Authorization: `Bearer ${sessionId}` }
          });
        } catch (error) {
          console.error('Logout error:', error);
        }
      }

      ['sessionId', 'userId', 'username', 'isGuest', 'avatarUrl'].forEach(key => {
        localStorage.removeItem(key);
        sessionStorage.removeItem(key);
      });
      closeRightMenu();
      syncHeaderAuth();
    });

    // Close mobile nav on resize to desktop
    let resizeTimer;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (window.innerWidth > 860) {
          document.querySelectorAll('.pc-nav.open').forEach(nav => {
            nav.classList.remove('open');
            const btn = nav.closest('.pc-header')?.querySelector('.pc-menu-btn');
            if (btn) {
              btn.textContent = '☰';
              btn.setAttribute('aria-expanded', 'false');
            }
          });
        }
      }, 100);
    });

    /* ── FAQ Accordion ──────────────────────────────────── */
    document.querySelectorAll('.pc-faq-item').forEach(item => {
      const header = item.querySelector('.pc-faq-q');
      if (!header) return;
      header.addEventListener('click', () => {
        const isOpen = item.classList.contains('open');
        // close all in same list
        item.closest('.pc-faq-list')?.querySelectorAll('.pc-faq-item').forEach(i => i.classList.remove('open'));
        if (!isOpen) item.classList.add('open');
      });
    });

    /* ── Scroll Reveal (IntersectionObserver) ───────────── */
    const revealElements = document.querySelectorAll('.pc-reveal');
    if (revealElements.length > 0 && 'IntersectionObserver' in window) {
      const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            entry.target.classList.add('pc-anim-fadeUp');
            observer.unobserve(entry.target);
          }
        });
      }, {
        threshold: 0.08,
        rootMargin: '0px 0px -40px 0px'
      });

      revealElements.forEach(el => observer.observe(el));
    }

    /* ── Smooth scroll for anchor links ─────────────────── */
    document.querySelectorAll('a[href^="#"]').forEach(link => {
      link.addEventListener('click', e => {
        const target = document.querySelector(link.getAttribute('href'));
        if (target) {
          e.preventDefault();
          target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    });

    /* ── Header shrink on scroll ────────────────────────── */
    const header = document.querySelector('.pc-header');
    if (header) {
      let lastScroll = 0;
      const onScroll = () => {
        const scrollY = window.scrollY;
        if (scrollY > 60) {
          header.style.boxShadow = 'var(--pc-shadow-sm)';
        } else {
          header.style.boxShadow = '';
        }
        lastScroll = scrollY;
      };
      window.addEventListener('scroll', onScroll, { passive: true });
    }

    /* ── Active nav link highlight ──────────────────────── */
    const currentPath = window.location.pathname;
    document.querySelectorAll('.pc-nav a, .pc-desktop-nav a, .pc-menu-list a').forEach(link => {
      const href = link.getAttribute('href');
      if (href === currentPath || href === window.location.hash || (href !== '/' && !href.startsWith('#') && currentPath.startsWith(href))) {
        link.classList.add('active');
      }
    });
  });
})();
