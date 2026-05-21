/* ═══════════════════════════════════════════════════════════
   PingChat Social Widgets — social-widgets.js
   Shared helpers for Add Friend button + Notification badge
   Used on chat, video, and profile pages
   ═══════════════════════════════════════════════════════════ */

(function () {
  'use strict';
  const getSession = () => localStorage.getItem('sessionId') || sessionStorage.getItem('sessionId');
  const headers = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${getSession()}` });

  // ── Add Friend Button ──
  window.PCSocial = {
    async addFriend(userId, btn) {
      if (!userId || !getSession()) return;
      if (btn) { btn.disabled = true; btn.textContent = '...'; }
      try {
        const r = await fetch('/api/friend-request', {
          method: 'POST', headers: headers(),
          body: JSON.stringify({ userId: Number(userId) })
        });
        const d = await r.json();
        if (d.success) {
          if (btn) { btn.textContent = '✓ Sent'; btn.classList.add('sent'); }
        } else {
          if (btn) { btn.textContent = d.error || 'Error'; btn.disabled = false; }
        }
      } catch {
        if (btn) { btn.textContent = 'Add Friend'; btn.disabled = false; }
      }
    },

    async checkFriendStatus(userId, btn) {
      if (!userId || !getSession()) return;
      try {
        const r = await fetch(`/api/friend-status/${userId}`, { headers: headers() });
        const d = await r.json();
        if (!d.success || !btn) return;
        if (d.status === 'friends') {
          btn.textContent = '✓ Friends'; btn.classList.add('friends'); btn.disabled = true;
        } else if (d.status === 'request_sent') {
          btn.textContent = '✓ Sent'; btn.classList.add('sent'); btn.disabled = true;
        } else if (d.status === 'request_received') {
          btn.textContent = 'Accept'; btn.onclick = async () => {
            await fetch(`/api/friend-request/${d.requestId}/accept`, { method: 'POST', headers: headers() });
            btn.textContent = '✓ Friends'; btn.classList.add('friends'); btn.disabled = true;
          };
        } else if (d.status === 'self') {
          btn.style.display = 'none';
        }
      } catch { /* ignore */ }
    },

    async updateBadges() {
      if (!getSession()) return;
      try {
        const r = await fetch('/api/notifications/count', { headers: headers() });
        const d = await r.json();
        if (!d.success) return;
        const total = (d.notifications || 0) + (d.friendRequests || 0) + (d.messages || 0);
        document.querySelectorAll('.pc-social-badge').forEach(b => {
          b.textContent = total || '';
          b.dataset.count = total;
        });
      } catch { /* ignore */ }
    },

    injectHeaderWidgets() {
      if (!getSession()) return;
      // Find header action containers
      const containers = document.querySelectorAll('.pc-header-actions[data-social-widgets]');
      containers.forEach(container => {
        if (container.querySelector('.pc-social-actions')) return;
        const wrap = document.createElement('div');
        wrap.className = 'pc-social-actions';
        wrap.innerHTML = `
          <a href="/friends" class="pc-social-btn" title="Friends">👥<span class="pc-social-badge" data-count="0"></span></a>`;
        container.insertBefore(wrap, container.firstChild);
      });
      this.updateBadges();
      // Poll badges every 30s
      setInterval(() => this.updateBadges(), 30000);
    }
  };

  // Auto-init on DOMContentLoaded
  document.addEventListener('DOMContentLoaded', () => {
    PCSocial.injectHeaderWidgets();
  });
})();
