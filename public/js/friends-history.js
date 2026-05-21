(function () {
  'use strict';

  const emptyCopy = {
    text: {
      icon: '📝',
      title: 'No text chats yet',
      desc: 'Your recent stranger text chats will appear here.'
    },
    video: {
      icon: '📹',
      title: 'No video chats yet',
      desc: 'Your recent stranger video chats will appear here.'
    }
  };

  function esc(value) {
    const t = document.createElement('span');
    t.textContent = value == null ? '' : String(value);
    return t.innerHTML;
  }

  function truncate(value, max) {
    const text = value == null ? '' : String(value);
    return text.length > max ? esc(text.slice(0, max)) + '...' : esc(text);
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

  function resolveEl(target) {
    return typeof target === 'string' ? document.querySelector(target) : target;
  }

  function userIdFor(item) {
    return item.other_user_id || item.friend_id || item.user_id || item.id || '';
  }

  function usernameFor(item) {
    return item.other_username || item.username || 'Anonymous';
  }

  function timeFor(item) {
    return item.last_message_time || item.started_at || item.created_at || item.ended_at || '';
  }

  function typeLabel(type) {
    return type === 'video' ? 'Video Chat' : 'Text Chat';
  }

  function statusLabel(item) {
    return item.online_status ? 'Online' : 'Offline';
  }

  function avatarHTML(item, variant) {
    const name = usernameFor(item);
    const letter = (name || '?')[0].toUpperCase();
    const url = item.avatar_url || item.avatarUrl || '';
    const dotClass = variant === 'fs' ? 'fs-card-status-dot' : 'fr-avatar-status';
    const avatarClass = variant === 'fs' ? 'fs-card-avatar' : 'fr-avatar';
    return `
      <div class="${avatarClass}">
        ${url ? `<img src="${esc(url)}" alt="">` : esc(letter)}
        <span class="${dotClass} ${item.online_status ? 'online' : ''}" title="${statusLabel(item)}"></span>
      </div>`;
  }

  function historyMeta(item, type) {
    const parts = [];
    if (item.country) parts.push(item.country);
    if (item.gender) parts.push(item.gender);
    parts.push(typeLabel(type));
    if (type === 'text' && item.last_message) parts.push(String(item.last_message).slice(0, 24));
    return parts.map(esc).join(' · ');
  }

  async function sendFriendRequest(api, userId, btn, toast) {
    if (!userId || !btn) return;
    btn.disabled = true;
    const data = await api('/api/friend-request', {
      method: 'POST',
      body: JSON.stringify({ userId })
    });
    if (data?.success) {
      btn.textContent = 'Sent';
      btn.classList.add('sent');
      toast?.('Request sent!', 'success');
      return;
    }
    btn.disabled = false;
    toast?.(data?.error || 'Error', 'error');
  }

  function renderCard(item, type, options) {
    const variant = options.variant === 'fs' ? 'fs' : 'fr';
    const card = document.createElement('div');
    const uid = userIdFor(item);
    const timeText = timeAgo(timeFor(item));
    const statusText = statusLabel(item);

    if (variant === 'fs') {
      card.className = 'fs-card fs-history-card';
      card.innerHTML = `
        ${avatarHTML(item, variant)}
        <div class="fs-card-info">
          <div class="fs-card-name">${esc(usernameFor(item))}</div>
          <div class="fs-card-preview">${historyMeta(item, type)}</div>
        </div>
        <div class="fs-card-meta fs-history-meta">
          <span class="fs-card-time">${esc(timeText)}</span>
          <span class="fs-history-status ${item.online_status ? 'online' : 'offline'}">${esc(statusText)}</span>
          ${uid ? `<button class="fs-card-btn fs-card-btn--add add-history-btn" data-uid="${esc(uid)}" type="button">Add Friend</button>` : ''}
        </div>`;
    } else {
      card.className = 'fr-history-card';
      card.innerHTML = `
        ${avatarHTML(item, variant)}
        <div class="fr-history-preview">
          <div class="fr-history-name">${esc(usernameFor(item))}</div>
          <div class="fr-history-msg">${historyMeta(item, type)}</div>
        </div>
        <div class="fr-history-actions">
          <span class="fr-history-time">${esc(timeText)}</span>
          <span class="fr-history-status ${item.online_status ? 'online' : 'offline'}">${esc(statusText)}</span>
          ${uid ? `<button class="fr-card-btn fr-card-btn--add add-history-btn" data-uid="${esc(uid)}" type="button">Add Friend</button>` : ''}
        </div>`;
    }

    const addBtn = card.querySelector('.add-history-btn');
    if (addBtn) {
      addBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        sendFriendRequest(options.api, Number(uid), addBtn, options.toast);
      });
    }
    return card;
  }

  function setEmpty(empty, type, variant) {
    if (!empty) return;
    const copy = emptyCopy[type] || emptyCopy.text;
    empty.style.display = '';
    if (variant === 'fs') {
      empty.innerHTML = `<div class="fs-empty-icon">${copy.icon}</div><div class="fs-empty-title">${copy.title}</div><div class="fs-empty-desc">${copy.desc}</div>`;
    }
  }

  async function loadHistory(options) {
    const type = options.type === 'video' ? 'video' : 'text';
    const list = resolveEl(options.list);
    const empty = resolveEl(options.empty);
    if (!list || !options.api) return;

    list.innerHTML = options.loadingHTML || '';
    if (empty) empty.style.display = 'none';

    const data = await options.api(`/api/chat-history/${type}`);
    const history = data?.success && Array.isArray(data.history) ? data.history : [];
    list.innerHTML = '';

    if (!history.length) {
      if (empty) {
        setEmpty(empty, type, options.variant);
      } else {
        const holder = document.createElement('div');
        holder.className = 'fs-empty';
        setEmpty(holder, type, 'fs');
        list.appendChild(holder);
      }
      return;
    }

    if (empty) empty.style.display = 'none';
    history.slice(0, options.limit || history.length).forEach((item) => {
      list.appendChild(renderCard(item, type, options));
    });
  }

  window.PCFriendsHistory = {
    loadHistory,
    renderCard,
    timeAgo
  };
})();
