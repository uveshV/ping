/* ------------------------------------------------------------
   PingChat Friend Sidebar — friends-sidebar.js
   SPA-style sidebar for video chat page.
   NO page reloads. NO socket recreation. NO video disconnect.
   Uses REST API for data + polling for real-time updates.
   ------------------------------------------------------------ */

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
    } catch { return null; }
  };

  let myUserId = null;
  let currentChatFriend = null;
  let currentChatMessageKey = '';
  let pollInterval = null;
  let chatPollInterval = null;

  // Faster chat polling keeps incoming sidebar messages near real-time.
  const SIDEBAR_POLL_MS = 20000;
  const CHAT_POLL_MS = 2500;

  // -- Helpers --
  const $ = (s, ctx) => (ctx || document).querySelector(s);
  const $$ = (s, ctx) => (ctx || document).querySelectorAll(s);
  const esc = (s) => { const t = document.createElement('span'); t.textContent = s; return t.innerHTML; };
  const truncate = (s, n) => { if (!s) return ''; return s.length > n ? esc(s.slice(0, n)) + '…' : esc(s); };

  function timeAgo(dateStr) {
    if (!dateStr) return '';
    const d = new Date(dateStr), diff = Date.now() - d.getTime();
    if (diff < 60000) return 'now';
    if (diff < 3600000) return Math.floor(diff / 60000) + 'm ago';
    if (diff < 86400000) return Math.floor(diff / 3600000) + 'h ago';
    return d.toLocaleDateString();
  }

  function chatTime(dateStr) {
    if (!dateStr) return '';
    return new Date(dateStr).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  function scrollChatToLatest(container) {
    if (!container) return;
    requestAnimationFrame(() => {
      container.scrollTop = container.scrollHeight;
    });
  }

  function latestMessageKey(messages) {
    const last = Array.isArray(messages) ? messages[messages.length - 1] : null;
    if (!last) return '';
    return String(last.id || last.created_at || last.sent_at || last.content || '');
  }

  function avatarEl(url, name, online) {
    const letter = (name || '?')[0].toUpperCase();
    return `
      <div class="fs-card-avatar">
        ${url ? `<img src="${url}" alt="">` : letter}
        <span class="fs-card-status-dot ${online ? 'online' : ''}"></span>
      </div>`;
  }

  function toast(msg) {
    const el = $('#fs-toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('visible');
    setTimeout(() => el.classList.remove('visible'), 2500);
  }

  // --- SIDEBAR TOGGLE ---
  const sidebar = $('#friend-sidebar');
  const backdrop = $('#fs-backdrop');
  const mobileToggle = $('#fs-mobile-toggle');

  function openSidebar() {
    if (!sidebar) return;
    sidebar.classList.add('open');
    backdrop?.classList.add('open');
    document.body.classList.add('fs-sidebar-open');
  }

  function closeSidebar() {
    if (!sidebar) return;
    sidebar.classList.remove('open');
    backdrop?.classList.remove('open');
    document.body.classList.remove('fs-sidebar-open');
  }

  mobileToggle?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (sidebar?.classList.contains('open')) closeSidebar();
    else openSidebar();
  });

  backdrop?.addEventListener('click', closeSidebar);

  // --- NAV ITEM CLICKS ---
  const navItems = $$('.fs-nav-item');
  const panels = $$('.fs-panel');

  navItems.forEach(item => {
    item.addEventListener('click', () => {
      const panel = item.dataset.panel;
      if (!panel) return;

      // Switch active nav
      navItems.forEach(n => n.classList.remove('active'));
      item.classList.add('active');

      // Switch panel
      panels.forEach(p => p.classList.remove('active'));
      const targetPanel = $(`#fs-panel-${panel}`);
      if (targetPanel) {
        targetPanel.classList.add('active');
        // Hide recent chats when showing a panel
        const recent = $('.fs-recent');
        if (recent) recent.style.display = 'none';
      } else {
        // Show recent chats (default: "chats" tab)
        const recent = $('.fs-recent');
        if (recent) recent.style.display = '';
        // Show chats panel if it's the chats tab
        const chatsPanel = $('#fs-panel-chats');
        if (chatsPanel && panel === 'chats') chatsPanel.classList.add('active');
      }

      // Load data
      loadPanelData(panel);
    });
  });

  function loadPanelData(panel) {
    if (panel === 'friends') loadFriends();
    else if (panel === 'requests') loadRequests();
    else if (panel === 'chats') loadRecentChats();
    else if (panel === 'text-chat-history') loadTextChatHistory();
    else if (panel === 'video-chat-history') loadVideoChatHistory();
  }

  // --- LOAD USER PROFILE ---
  async function loadProfile() {
    const data = await api('/api/profile');
    if (!data?.success) return;
    myUserId = data.profile.id;
  }

  // --- LOAD RECENT CHATS ---
  async function loadRecentChats() {
    const data = await api('/api/conversations');
    if (!data?.success) return;
    const list = $('#fs-recent-list');
    if (!list) return;
    list.innerHTML = '';
    const convos = data.conversations.slice(0, 8);
    if (!convos.length) {
      list.innerHTML = '<div class="fs-empty"><div class="fs-empty-desc">No recent chats</div></div>';
      return;
    }
    convos.forEach(c => {
      const card = document.createElement('div');
      card.className = 'fs-card';
      card.innerHTML = `
        ${avatarEl(c.avatar_url, c.username, c.online_status)}
        <div class="fs-card-info">
          <div class="fs-card-name">${esc(c.username)}</div>
          <div class="fs-card-preview">${truncate(c.last_message, 28)}</div>
        </div>
        <div class="fs-card-meta">
          <span class="fs-card-time">${timeAgo(c.last_message_time)}</span>
          ${c.unread_count > 0 ? `<span class="fs-card-unread">${c.unread_count}</span>` : ''}
        </div>`;
      card.onclick = () => openSidebarChat({
        friend_id: c.friend_id, username: c.username, avatar_url: c.avatar_url,
        online_status: c.online_status, last_seen: c.last_seen
      });
      list.appendChild(card);
    });
  }

  // --- LOAD FRIENDS ---
  async function loadFriends() {
    const data = await api('/api/friends');
    if (!data?.success) return;
    const panel = $('#fs-panel-friends');
    if (!panel) return;
    const list = panel.querySelector('.fs-panel-list');
    if (!list) return;
    list.innerHTML = '';
    if (!data.friends.length) {
      list.innerHTML = `<div class="fs-empty"><div class="fs-empty-icon">👥</div><div class="fs-empty-title">No friends yet</div><div class="fs-empty-desc">Add strangers as friends!</div></div>`;
      return;
    }
    data.friends.forEach(f => {
      const card = document.createElement('div');
      card.className = 'fs-card';
      card.dataset.friendId = f.friend_id;
      card.innerHTML = `
        ${avatarEl(f.avatar_url, f.username, f.online_status)}
        <div class="fs-card-info">
          <div class="fs-card-name">${esc(f.username)}</div>
          <div class="fs-card-preview">${f.country || ''} ${f.gender ? '· ' + f.gender : ''}</div>
        </div>
        <div class="fs-card-actions">
          <button class="fs-card-btn fs-card-btn--accept" data-action="chat">💬</button>
        </div>`;
      card.querySelector('[data-action="chat"]').onclick = (e) => { e.stopPropagation(); openSidebarChat(f); };
      card.onclick = () => openSidebarChat(f);
      list.appendChild(card);
    });
    // Update badge
    const badge = $('#fs-friends-badge');
    if (badge) badge.textContent = data.friends.length || '';
  }

  // --- LOAD REQUESTS ---
  async function loadRequests() {
    const data = await api('/api/friend-requests');
    if (!data?.success) return;
    const panel = $('#fs-panel-requests');
    if (!panel) return;
    const list = panel.querySelector('.fs-panel-list');
    if (!list) return;
    list.innerHTML = '';
    if (!data.requests.length) {
      list.innerHTML = `<div class="fs-empty"><div class="fs-empty-icon">📉</div><div class="fs-empty-title">No requests</div><div class="fs-empty-desc">Friend requests will appear here.</div></div>`;
      return;
    }
    data.requests.forEach(r => {
      const card = document.createElement('div');
      card.className = 'fs-card';
      card.innerHTML = `
        ${avatarEl(r.avatar_url, r.username, r.online_status)}
        <div class="fs-card-info">
          <div class="fs-card-name">${esc(r.username)}</div>
      <div class="fs-card-preview">${r.country || ''} · ${timeAgo(r.created_at)}</div>
        </div>
        <div class="fs-card-actions">
          <button class="fs-card-btn fs-card-btn--accept" data-action="accept">Accept</button>
          <button class="fs-card-btn fs-card-btn--reject" data-action="reject">✔</button>
        </div>`;
      card.querySelector('[data-action="accept"]').onclick = async (e) => {
        e.stopPropagation();
        const d = await api(`/api/friend-request/${r.id}/accept`, { method: 'POST' });
        if (d?.success) { card.remove(); toast('Friend added!'); loadFriends(); updateBadges(); }
      };
      card.querySelector('[data-action="reject"]').onclick = async (e) => {
        e.stopPropagation();
        const d = await api(`/api/friend-request/${r.id}/reject`, { method: 'POST' });
        if (d?.success) { card.remove(); updateBadges(); }
      };
      list.appendChild(card);
    });
    const badge = $('#fs-requests-badge');
    if (badge) badge.textContent = data.requests.length || '';
  }

  // --- LOAD CONVERSATIONS ---
  // --- SIDEBAR CHAT PANEL ---
  async function openSidebarChat(friend) {
    currentChatFriend = friend;
    const chatPanel = $('#fs-chat-panel');
    if (!chatPanel) return;
    chatPanel.classList.add('open');

    // Set header
    const nameEl = chatPanel.querySelector('.fs-chat-header-name');
    const statusEl = chatPanel.querySelector('.fs-chat-header-status');
    const avatarDiv = chatPanel.querySelector('.fs-card-avatar');
    if (nameEl) nameEl.textContent = friend.username;
    if (statusEl) {
      statusEl.textContent = friend.online_status ? 'Online' : 'Offline';
      statusEl.className = 'fs-chat-header-status' + (friend.online_status ? ' online' : '');
    }
    if (avatarDiv) {
      if (friend.avatar_url) avatarDiv.innerHTML = `<img src="${friend.avatar_url}" alt=""><span class="fs-card-status-dot ${friend.online_status ? 'online' : ''}"></span>`;
      else avatarDiv.innerHTML = `${(friend.username || '?')[0].toUpperCase()}<span class="fs-card-status-dot ${friend.online_status ? 'online' : ''}"></span>`;
    }

    // Populate user details card
    const detailUser = $('#fs-detail-username');
    const detailGender = $('#fs-detail-gender');
    const detailCountry = $('#fs-detail-country');
    const detailStatus = $('#fs-detail-status');
    if (detailUser) detailUser.textContent = friend.username || '—';
    if (detailGender) detailGender.textContent = friend.gender || '—';
    if (detailCountry) detailCountry.textContent = friend.country || '—';
    if (detailStatus) {
      detailStatus.textContent = friend.online_status ? '● Online' : '○ Offline';
      detailStatus.className = 'fs-detail-value ' + (friend.online_status ? 'online' : 'offline');
    }

    // Wire action buttons
    const addBtn = $('#fs-chat-add-friend');
    const blockBtn = $('#fs-chat-block-user');
    if (addBtn && friend.friend_id) {
      // Check friend status
      const statusData = await api(`/api/friend-status/${friend.friend_id}`);
      if (statusData?.status === 'friends') {
        addBtn.textContent = '✔ Friends';
        addBtn.classList.add('sent');
        addBtn.disabled = true;
      } else if (statusData?.status === 'request_sent') {
        addBtn.textContent = '✔ Sent';
        addBtn.classList.add('sent');
        addBtn.disabled = true;
      } else {
        addBtn.textContent = '+ Add';
        addBtn.classList.remove('sent');
        addBtn.disabled = false;
        addBtn.onclick = async () => {
          const d = await api('/api/friend-request', { method: 'POST', body: JSON.stringify({ userId: friend.friend_id }) });
          if (d?.success) { addBtn.textContent = '✔ Sent'; addBtn.classList.add('sent'); addBtn.disabled = true; toast('Friend request sent!'); }
        };
      }
    }
    if (blockBtn && friend.friend_id) {
      blockBtn.textContent = '🚫';
      blockBtn.title = 'Block User';
      blockBtn.className = 'fs-action-btn fs-action-block';
      blockBtn.onclick = async () => {
        if (!confirm(`Block ${friend.username}?`)) return;
        const d = await api('/api/block-user', { method: 'POST', body: JSON.stringify({ userId: friend.friend_id }) });
        if (d?.success) { toast(`${friend.username} blocked`); closeSidebarChat(); loadFriends(); }
      };
    }

    // Load messages
    const data = await api(`/api/friends/${friend.friend_id}/messages`);
    const container = chatPanel.querySelector('.fs-chat-messages');
    if (!container) return;
    container.innerHTML = '';
    if (data?.success && data.messages) {
      data.messages.forEach(m => {
        const isOwn = m.sender_id === myUserId;
        const div = document.createElement('div');
        div.className = `fs-msg fs-msg--${isOwn ? 'own' : 'other'}`;
        div.innerHTML = `
          <div class="fs-msg-bubble">${esc(typeof m.content === 'string' ? m.content : JSON.stringify(m.content))}</div>
          <div class="fs-msg-time">${chatTime(m.created_at)}</div>`;
        container.appendChild(div);
      });
      currentChatMessageKey = latestMessageKey(data.messages);
      scrollChatToLatest(container);
    }

    // Mark as read
    await api('/api/messages/mark-read', { method: 'POST', body: JSON.stringify({ senderId: friend.friend_id }) });

    // Focus input
    const input = chatPanel.querySelector('.fs-chat-input input');
    if (input) input.focus();

    // Ensure fast polling starts immediately when a chat opens.
    startChatPolling();
  }

  function closeSidebarChat() {
    currentChatFriend = null;
    currentChatMessageKey = '';
    if (chatPollInterval) {
      clearInterval(chatPollInterval);
      chatPollInterval = null;
    }
    const chatPanel = $('#fs-chat-panel');
    if (chatPanel) chatPanel.classList.remove('open');
  }

  async function refreshOpenChatMessages() {
    if (!currentChatFriend) return;
    const chatPanel = $('#fs-chat-panel');
    if (!chatPanel?.classList.contains('open')) return;

    const data = await api(`/api/friends/${currentChatFriend.friend_id}/messages`);
    if (!data?.success) return;
    const container = chatPanel.querySelector('.fs-chat-messages');
    if (!container) return;
    const nextMessageKey = latestMessageKey(data.messages);
    const hasNewMessage = nextMessageKey && nextMessageKey !== currentChatMessageKey;
    container.innerHTML = '';
    data.messages.forEach(m => {
      const isOwn = m.sender_id === myUserId;
      const div = document.createElement('div');
      div.className = `fs-msg fs-msg--${isOwn ? 'own' : 'other'}`;
      div.innerHTML = `
        <div class="fs-msg-bubble">${esc(typeof m.content === 'string' ? m.content : JSON.stringify(m.content))}</div>
        <div class="fs-msg-time">${chatTime(m.created_at)}</div>`;
      container.appendChild(div);
    });
    currentChatMessageKey = nextMessageKey;
    if (hasNewMessage) {
      scrollChatToLatest(container);
      await api('/api/messages/mark-read', { method: 'POST', body: JSON.stringify({ senderId: currentChatFriend.friend_id }) });
      updateBadges();
    }
  }

  function startChatPolling() {
    if (chatPollInterval) {
      clearInterval(chatPollInterval);
      chatPollInterval = null;
    }
    // Pull once immediately so users don't wait for first interval tick.
    refreshOpenChatMessages();
    chatPollInterval = setInterval(refreshOpenChatMessages, CHAT_POLL_MS);
  }

  // Chat back button
  document.addEventListener('click', (e) => {
    if (e.target.closest('.fs-chat-back')) closeSidebarChat();
  });

  // Send message in sidebar chat
  async function sendSidebarMessage() {
    const chatPanel = $('#fs-chat-panel');
    if (!chatPanel || !currentChatFriend) return;
    const input = chatPanel.querySelector('.fs-chat-input input');
    const content = input?.value.trim();
    if (!content) return;
    input.value = '';

    const data = await api(`/api/friends/${currentChatFriend.friend_id}/messages`, {
      method: 'POST',
      body: JSON.stringify({ content, messageType: 'text' })
    });
    if (data?.success) {
      const container = chatPanel.querySelector('.fs-chat-messages');
      if (container) {
        const div = document.createElement('div');
        div.className = 'fs-msg fs-msg--own';
        div.innerHTML = `
          <div class="fs-msg-bubble">${esc(content)}</div>
          <div class="fs-msg-time">${chatTime(new Date().toISOString())}</div>`;
        container.appendChild(div);
        currentChatMessageKey = `local-${Date.now()}`;
        scrollChatToLatest(container);
      }
      // Sync server state right away so message status/order remains correct.
      refreshOpenChatMessages();
      updateBadges();
    }
  }

  document.addEventListener('click', (e) => {
    if (e.target.closest('.fs-chat-send-btn')) sendSidebarMessage();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.closest('.fs-chat-input input')) {
      e.preventDefault();
      sendSidebarMessage();
    }
  });

  // --- BADGE UPDATES ---
  async function updateBadges() {
    const data = await api('/api/notifications/count');
    if (!data?.success) return;
    const reqBadge = $('#fs-requests-badge');
    const chatsBadge = $('#fs-chats-badge');
    if (reqBadge) reqBadge.textContent = data.friendRequests || '';
    if (chatsBadge) {
      const total = (data.messages || 0);
      chatsBadge.textContent = total || '';
    }
  }

  // --- INIT ---
  async function init() {
    await loadProfile();
    loadRecentChats();
    updateBadges();

    // Poll for heavier sidebar updates.
    pollInterval = setInterval(() => {
      updateBadges();
      // If a panel is active, refresh it
      const activeNav = $('.fs-nav-item.active');
      if (activeNav) {
        const panel = activeNav.dataset.panel;
        if (panel === 'chats') loadRecentChats();
      }
    }, SIDEBAR_POLL_MS);
  }

  // --- TEXT CHAT HISTORY ---
  async function loadTextChatHistory() {
    const list = $('#fs-text-chat-list');
    if (!list) return;
    await window.PCFriendsHistory?.loadHistory({
      type: 'text',
      api,
      list,
      variant: 'fs',
      limit: 15,
      toast,
      loadingHTML: '<div class="fs-empty"><div class="fs-empty-desc">Loading...</div></div>'
    });
  }

  // VIDEO CHAT HISTORY SHARED WITH FRIENDS PAGE
  async function loadVideoChatHistory() {
    const list = $('#fs-video-chat-list');
    if (!list) return;
    await window.PCFriendsHistory?.loadHistory({
      type: 'video',
      api,
      list,
      variant: 'fs',
      limit: 15,
      toast,
      loadingHTML: '<div class="fs-empty"><div class="fs-empty-desc">Loading...</div></div>'
    });
  }

  // --- DESKTOP PEER LABEL SYNC ---
  function syncPeerLabels() {
    const genderSrc = $('#desktop-peer-gender');
    const flagSrc = $('#desktop-peer-flag');
    const placeSrc = $('#desktop-peer-place');
    const genderDst = $('#peer-label-gender');
    const flagDst = $('#peer-label-flag');
    const placeDst = $('#peer-label-place');
    if (genderDst && genderSrc) genderDst.innerHTML = genderSrc.innerHTML;
    if (flagDst && flagSrc) flagDst.innerHTML = flagSrc.innerHTML;
    if (placeDst && placeSrc) placeDst.textContent = placeSrc.textContent;
  }

  const peerInfoEl = $('#desktop-peer-info');
  if (peerInfoEl) {
    const observer = new MutationObserver(syncPeerLabels);
    observer.observe(peerInfoEl, { childList: true, subtree: true, characterData: true });
    const bodyObserver = new MutationObserver(syncPeerLabels);
    bodyObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  }

  // Wait for DOM
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

