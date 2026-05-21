/*
   PingChat Friends System — friends.js
   -------------------------------
*/
import { createSocket } from './socket.js'

const $ = s => document.querySelector(s)
const $$ = s => document.querySelectorAll(s)
const sessionId = localStorage.getItem('sessionId') || sessionStorage.getItem('sessionId')
const headers = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${sessionId}` })
const api = async (url, opts = {}) => {
  const r = await fetch(url, { headers: headers(), ...opts })
  if (r.status === 401) { localStorage.clear(); location.href = '/login'; return null }
  return r.json()
}

let ws = null
let currentChatFriend = null
let myUserId = null
let typingTimeout = null

// -- Toast --
function toast(msg, type = '') {
  const el = $('#fr-toast')
  el.textContent = msg
  el.className = 'fr-toast ' + type + ' visible'
  setTimeout(() => el.classList.remove('visible'), 2500)
}

// -- Time formatting --
function timeAgo(dateStr) {
  if (!dateStr) return ''
  const d = new Date(dateStr), now = Date.now(), diff = now - d.getTime()
  if (diff < 60000) return 'now'
  if (diff < 3600000) return Math.floor(diff / 60000) + 'm ago'
  if (diff < 86400000) return Math.floor(diff / 3600000) + 'h ago'
  return d.toLocaleDateString()
}

function chatTime(dateStr) {
  if (!dateStr) return ''
  const d = new Date(dateStr)
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

function scrollChatToLatest(container) {
  if (!container) return
  requestAnimationFrame(() => {
    container.scrollTop = container.scrollHeight
  })
}

// -- Avatar helper --
function avatarHTML(url, name, online) {
  const letter = (name || '?')[0].toUpperCase()
  const img = url ? `<img src="${url}" alt="">` : letter
  const dot = `<span class="fr-avatar-status ${online ? 'online' : ''}"></span>`
  return `<div class="fr-avatar">${img}${dot}</div>`
}

// --- TAB NAVIGATION ---
const tabs = $$('#fr-tabs .fr-tab')
const panels = $$('.fr-panel')

tabs.forEach(tab => {
  tab.addEventListener('click', () => {
    tabs.forEach(t => t.classList.remove('active'))
    tab.classList.add('active')
    panels.forEach(p => p.classList.remove('active'))
    const panel = $(`#panel-${tab.dataset.tab}`)
    if (panel) panel.classList.add('active')
    loadTabData(tab.dataset.tab)
  })
})

// Request sub-tabs
$$('#fr-req-subtabs .fr-tab').forEach(st => {
  st.addEventListener('click', () => {
    $$('#fr-req-subtabs .fr-tab').forEach(t => t.classList.remove('active'))
    st.classList.add('active')
    const isReceived = st.dataset.subtab === 'received'
    $('#requests-received').style.display = isReceived ? '' : 'none'
    $('#requests-sent').style.display = isReceived ? 'none' : ''
  })
})

function loadTabData(tab) {
  if (tab === 'friends') loadFriends()
  else if (tab === 'requests') { loadRequests(); loadSentRequests() }
  else if (tab === 'messages') loadConversations()
  else if (tab === 'text-history') loadHistory('text')
  else if (tab === 'video-history') loadHistory('video')
}

// --- SEARCH ---
$('#fr-search')?.addEventListener('input', (e) => {
  const q = e.target.value.toLowerCase()
  const activePanel = $('.fr-panel.active')
  if (!activePanel) return
  activePanel.querySelectorAll('.fr-card, .fr-history-card').forEach(card => {
    const name = card.querySelector('.fr-card-name, .fr-history-name')?.textContent?.toLowerCase() || ''
    card.style.display = name.includes(q) ? '' : 'none'
  })
})

// --- LOAD FRIENDS ---
async function loadFriends() {
  const data = await api('/api/friends')
  if (!data?.success) return
  const list = $('#friends-list')
  const empty = $('#friends-empty')
  list.innerHTML = ''
  if (!data.friends.length) { empty.style.display = ''; return }
  empty.style.display = 'none'
  data.friends.forEach(f => {
    const card = document.createElement('div')
    card.className = 'fr-card'
    card.dataset.friendId = f.friend_id
    card.innerHTML = `
      ${avatarHTML(f.avatar_url, f.username, f.online_status)}
      <div class="fr-card-info">
        <div class="fr-card-name">${esc(f.username)}</div>
        <div class="fr-card-meta">
          ${f.country || ''} ${f.gender ? '· ' + f.gender : ''}
          ${!f.online_status && f.last_seen ? '· ' + timeAgo(f.last_seen) : ''}
        </div>
      </div>
      <div class="fr-card-actions">
        <button class="fr-card-btn fr-card-btn--chat" data-action="chat">💬</button>
        <button class="fr-card-btn fr-card-btn--remove" data-action="remove" title="Remove">✖</button>
      </div>`
    card.querySelector('[data-action="chat"]').onclick = (e) => { e.stopPropagation(); openChat(f) }
    card.querySelector('[data-action="remove"]').onclick = (e) => { e.stopPropagation(); removeFriend(f.friend_id, f.username) }
    card.onclick = () => openChat(f)
    list.appendChild(card)
  })
}

// --- LOAD REQUESTS ---
async function loadRequests() {
  const data = await api('/api/friend-requests')
  if (!data?.success) return
  const list = $('#requests-received')
  list.innerHTML = ''
  const badge = $('#fr-req-badge')
  if (badge) badge.textContent = data.requests.length || ''
  if (!data.requests.length) {
    $('#requests-empty').style.display = ($('#requests-sent')?.children.length === 0) ? '' : 'none'
    return
  }
  $('#requests-empty').style.display = 'none'
  data.requests.forEach(r => {
    const card = document.createElement('div')
    card.className = 'fr-card'
    card.innerHTML = `
      ${avatarHTML(r.avatar_url, r.username, r.online_status)}
      <div class="fr-card-info">
        <div class="fr-card-name">${esc(r.username)}</div>
        <div class="fr-card-meta">${r.country || ''} ${r.gender ? '· ' + r.gender : ''} · ${timeAgo(r.created_at)}</div>
      </div>
      <div class="fr-card-actions">
        <button class="fr-card-btn fr-card-btn--accept" data-action="accept">Accept</button>
        <button class="fr-card-btn fr-card-btn--reject" data-action="reject">✖</button>
      </div>`
    card.querySelector('[data-action="accept"]').onclick = () => acceptRequest(r.id, card)
    card.querySelector('[data-action="reject"]').onclick = () => rejectRequest(r.id, card)
    list.appendChild(card)
  })
}

async function loadSentRequests() {
  const data = await api('/api/friend-requests/sent')
  if (!data?.success) return
  const list = $('#requests-sent')
  list.innerHTML = ''
  data.requests.forEach(r => {
    const card = document.createElement('div')
    card.className = 'fr-card'
    card.innerHTML = `
      ${avatarHTML(r.avatar_url, r.username, r.online_status)}
      <div class="fr-card-info">
        <div class="fr-card-name">${esc(r.username)}</div>
        <div class="fr-card-meta">${r.country || ''} · Pending · ${timeAgo(r.created_at)}</div>
      </div>
      <div class="fr-card-actions">
        <button class="fr-card-btn fr-card-btn--reject" data-action="cancel">Cancel</button>
      </div>`
    card.querySelector('[data-action="cancel"]').onclick = () => cancelRequest(r.id, card)
    list.appendChild(card)
  })
}

async function acceptRequest(id, card) {
  const data = await api(`/api/friend-request/${id}/accept`, { method: 'POST' })
  if (data?.success) { card.remove(); toast('Friend added!', 'success'); loadFriends() }
  else toast(data?.error || 'Error', 'error')
}

async function rejectRequest(id, card) {
  const data = await api(`/api/friend-request/${id}/reject`, { method: 'POST' })
  if (data?.success) card.remove()
  else toast(data?.error || 'Error', 'error')
}

async function cancelRequest(id, card) {
  const data = await api(`/api/friend-request/${id}/cancel`, { method: 'POST' })
  if (data?.success) card.remove()
  else toast(data?.error || 'Error', 'error')
}

async function removeFriend(friendId, name) {
  if (!confirm(`Remove ${name} from friends?`)) return
  const data = await api(`/api/friends/${friendId}`, { method: 'DELETE' })
  if (data?.success) { toast('Friend removed', 'success'); loadFriends(); closeChat() }
  else toast(data?.error || 'Error', 'error')
}

// --- LOAD CONVERSATIONS ---
async function loadConversations() {
  const data = await api('/api/conversations')
  if (!data?.success) return
  const list = $('#conversations-list')
  const empty = $('#conversations-empty')
  list.innerHTML = ''
  if (!data.conversations.length) { empty.style.display = ''; return }
  empty.style.display = 'none'
  data.conversations.forEach(c => {
    const card = document.createElement('div')
    card.className = 'fr-card'
    card.innerHTML = `
      ${avatarHTML(c.avatar_url, c.username, c.online_status)}
      <div class="fr-card-info">
        <div class="fr-card-name">${esc(c.username)}</div>
        <div class="fr-card-meta">${truncate(c.last_message, 40)}</div>
      </div>
      <div style="display:flex;flex-direction:column;align-items:flex-end;gap:3px;">
        <span class="fr-card-time">${timeAgo(c.last_message_time)}</span>
        ${c.unread_count > 0 ? `<span class="fr-card-unread">${c.unread_count}</span>` : ''}
      </div>`
    card.onclick = () => openChat({
      friend_id: c.friend_id, username: c.username, avatar_url: c.avatar_url,
      online_status: c.online_status, country: c.country, gender: c.gender, last_seen: c.last_seen
    })
    list.appendChild(card)
  })
}

// --- LOAD HISTORY ---
async function loadHistory(type) {
  const listId = type === 'text' ? '#text-history-list' : '#video-history-list'
  const emptyId = type === 'text' ? '#text-history-empty' : '#video-history-empty'
  await window.PCFriendsHistory?.loadHistory({
    type,
    api,
    list: listId,
    empty: emptyId,
    variant: 'fr',
    toast
  })
}

async function sendFriendRequestFromBtn(btn, userId) {
  btn.disabled = true
  const data = await api('/api/friend-request', { method: 'POST', body: JSON.stringify({ userId }) })
  if (data?.success) { btn.textContent = 'Sent ✓'; btn.classList.add('sent'); toast('Request sent!', 'success') }
  else { btn.disabled = false; toast(data?.error || 'Error', 'error') }
}

// --- PRIVATE CHAT ---
async function openChat(friend) {
  currentChatFriend = friend
  const main = $('#fr-main')
  const empty = $('#fr-chat-empty')
  const active = $('#fr-chat-active')

  empty.style.display = 'none'
  active.style.display = 'flex'
  main.classList.add('open')

  // Header
  const avatarEl = $('#fr-chat-avatar')
  if (friend.avatar_url) avatarEl.innerHTML = `<img src="${friend.avatar_url}" alt=""><span class="fr-avatar-status ${friend.online_status ? 'online' : ''}" id="fr-chat-status-dot"></span>`
  else avatarEl.innerHTML = `${(friend.username || '?')[0].toUpperCase()}<span class="fr-avatar-status ${friend.online_status ? 'online' : ''}" id="fr-chat-status-dot"></span>`
  $('#fr-chat-name').textContent = friend.username
  $('#fr-chat-status').textContent = friend.online_status ? 'Online' : (friend.last_seen ? 'Last seen ' + timeAgo(friend.last_seen) : 'Offline')
  $('#fr-chat-status').className = 'fr-chat-header-status' + (friend.online_status ? ' online' : '')

  // Highlight active card
  $$('.fr-card.active').forEach(c => c.classList.remove('active'))
  const card = $(`.fr-card[data-friend-id="${friend.friend_id}"]`)
  if (card) card.classList.add('active')

  // Load messages
  await loadMessages(friend.friend_id)

  // Mark as read
  await api('/api/messages/mark-read', { method: 'POST', body: JSON.stringify({ senderId: friend.friend_id }) })
  $('#fr-chat-msg').focus()
}

async function loadMessages(friendId) {
  const data = await api(`/api/friends/${friendId}/messages`)
  if (!data?.success) return
  const container = $('#fr-chat-messages')
  container.innerHTML = ''
  let lastDate = ''
  data.messages.forEach(m => {
    const d = new Date(m.created_at).toLocaleDateString()
    if (d !== lastDate) {
      lastDate = d
      const sep = document.createElement('div')
      sep.className = 'fr-msg-date'
      sep.textContent = d
      container.appendChild(sep)
    }
    appendMessage(m)
  })
  scrollChatToLatest(container)
}

function appendMessage(m) {
  const container = $('#fr-chat-messages')
  const isOwn = m.sender_id === myUserId
  const div = document.createElement('div')
  div.className = `fr-msg fr-msg--${isOwn ? 'own' : 'other'}`
  div.innerHTML = `
    <div class="fr-msg-bubble">${esc(typeof m.content === 'string' ? m.content : JSON.stringify(m.content))}</div>
    <div class="fr-msg-time">${chatTime(m.created_at)}${isOwn && m.is_read ? ' <span class="fr-msg-read">✓✓</span>' : ''}</div>`
  container.appendChild(div)
  scrollChatToLatest(container)
}

function closeChat() {
  currentChatFriend = null
  $('#fr-main').classList.remove('open')
  $('#fr-chat-empty').style.display = ''
  $('#fr-chat-active').style.display = 'none'
  $$('.fr-card.active').forEach(c => c.classList.remove('active'))
}

// Chat back button
$('#fr-chat-back')?.addEventListener('click', closeChat)
$('#fr-chat-remove')?.addEventListener('click', () => {
  if (currentChatFriend) removeFriend(currentChatFriend.friend_id, currentChatFriend.username)
})

// Send message
async function sendMessage() {
  const input = $('#fr-chat-msg')
  const content = input.value.trim()
  if (!content || !currentChatFriend) return
  input.value = ''

  const data = await api(`/api/friends/${currentChatFriend.friend_id}/messages`, {
    method: 'POST',
    body: JSON.stringify({ content, messageType: 'text' })
  })
  if (data?.success) {
    appendMessage({ sender_id: myUserId, content, created_at: new Date().toISOString(), is_read: false })
    if (ws) ws.emit('friendTyping', { friendId: currentChatFriend.friend_id, isTyping: false })
  }
}

$('#fr-chat-send')?.addEventListener('click', sendMessage)
$('#fr-chat-msg')?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); sendMessage(); return }
  if (ws && currentChatFriend) {
    ws.emit('friendTyping', { friendId: currentChatFriend.friend_id, isTyping: true })
    clearTimeout(typingTimeout)
    typingTimeout = setTimeout(() => {
      ws.emit('friendTyping', { friendId: currentChatFriend.friend_id, isTyping: false })
    }, 1500)
  }
})

// --- NOTIFICATIONS ---
let notifOpen = false

$('#fr-notif-btn')?.addEventListener('click', (e) => {
  e.stopPropagation()
  notifOpen = !notifOpen
  $('#fr-notif-panel').classList.toggle('open', notifOpen)
  if (notifOpen) loadNotifications()
})

document.addEventListener('click', (e) => {
  if (notifOpen && !$('#fr-notif-panel').contains(e.target) && e.target !== $('#fr-notif-btn')) {
    notifOpen = false
    $('#fr-notif-panel').classList.remove('open')
  }
})

$('#fr-notif-mark-all')?.addEventListener('click', async () => {
  await api('/api/notifications/read', { method: 'POST', body: JSON.stringify({}) })
  loadNotifications()
  updateBadges()
})

async function loadNotifications() {
  const data = await api('/api/notifications')
  if (!data?.success) return
  const list = $('#fr-notif-list')
  list.innerHTML = ''
  if (!data.notifications.length) {
    list.innerHTML = '<div class="fr-empty" style="padding:2rem;"><div class="fr-empty-icon">🔔</div><div class="fr-empty-desc">No notifications</div></div>'
    return
  }
  data.notifications.slice(0, 30).forEach(n => {
    const item = document.createElement('div')
    item.className = 'fr-notif-item' + (n.is_read ? '' : ' unread')
    item.innerHTML = `
      ${avatarHTML(n.from_avatar_url, n.from_username, false)}
      <div class="fr-notif-content">
        <div class="fr-notif-text">${esc(n.content || '')}</div>
        <div class="fr-notif-time">${timeAgo(n.created_at)}</div>
      </div>`
    list.appendChild(item)
  })
}

async function updateBadges() {
  const data = await api('/api/notifications/count')
  if (!data?.success) return
  const total = (data.notifications || 0) + (data.friendRequests || 0)
  const nb = $('#fr-notif-badge')
  if (nb) { nb.textContent = total || ''; nb.dataset.count = total }
  const rb = $('#fr-req-badge')
  if (rb) rb.textContent = data.friendRequests || ''
  const mb = $('#fr-msg-badge')
  if (mb) mb.textContent = data.messages || ''
}

// --- REALTIME SOCKET ---
async function initSocket() {
  ws = await createSocket()

  ws.register('friendRequestReceived', () => { loadRequests(); updateBadges(); toast('New friend request!') })
  ws.register('friendRequestAccepted', (d) => { loadFriends(); updateBadges(); toast(`${d.username} accepted your request!`, 'success') })

  ws.register('friendMessage', (d) => {
    updateBadges()
    if (currentChatFriend && d.senderId === currentChatFriend.friend_id) {
      appendMessage({ sender_id: d.senderId, content: d.content, created_at: d.createdAt, is_read: false })
      api('/api/messages/mark-read', { method: 'POST', body: JSON.stringify({ senderId: d.senderId }) })
    } else {
      toast(`${d.senderUsername}: ${String(d.content).slice(0, 40)}`)
    }
    loadConversations()
  })

  ws.register('friendTyping', (d) => {
    const typing = $('#fr-chat-typing')
    if (!typing || !currentChatFriend || d.userId !== currentChatFriend.friend_id) return
    typing.textContent = `${currentChatFriend.username} is typing...`
    typing.classList.toggle('visible', d.isTyping)
  })

  ws.register('friendOnline', (d) => {
    updateFriendOnlineStatus(d.userId, true)
    if (currentChatFriend?.friend_id === d.userId) {
      $('#fr-chat-status').textContent = 'Online'
      $('#fr-chat-status').classList.add('online')
      $('#fr-chat-status-dot')?.classList.add('online')
    }
  })

  ws.register('friendOffline', (d) => {
    updateFriendOnlineStatus(d.userId, false)
    if (currentChatFriend?.friend_id === d.userId) {
      $('#fr-chat-status').textContent = 'Offline'
      $('#fr-chat-status').classList.remove('online')
      $('#fr-chat-status-dot')?.classList.remove('online')
    }
  })
}

function updateFriendOnlineStatus(userId, online) {
  $$(`.fr-card[data-friend-id="${userId}"] .fr-avatar-status`).forEach(dot => {
    dot.classList.toggle('online', online)
  })
}

// -- Helpers --
function esc(s) { const t = document.createElement('span'); t.textContent = s; return t.innerHTML }
function truncate(s, n) { if (!s) return ''; return s.length > n ? esc(s.slice(0, n)) + '…' : esc(s) }

// --- INIT ---
async function init() {
  const profile = await api('/api/profile')
  if (profile?.success) myUserId = profile.profile.id

  await initSocket()
  loadFriends()
  updateBadges()
}

init()
