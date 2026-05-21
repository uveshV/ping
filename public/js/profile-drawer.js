(function () {
  'use strict';
  const S = () => localStorage.getItem('sessionId') || sessionStorage.getItem('sessionId');
  const H = () => ({ Authorization: 'Bearer ' + S(), 'Content-Type': 'application/json' });
  const api = {
    async get(u) { const r = await fetch(u, { headers: H() }); return r.json() },
    async put(u, b) { return (await fetch(u, { method: 'PUT', headers: H(), body: JSON.stringify(b) })).json() },
    async post(u, b) { return (await fetch(u, { method: 'POST', headers: H(), body: JSON.stringify(b) })).json() },
    async del(u) { return (await fetch(u, { method: 'DELETE', headers: H() })).json() }
  };
  function esc(s) { const d = document.createElement('div'); d.textContent = s || ''; return d.innerHTML; }
  function flag(c) { c = String(c || '').trim(); if (/^[a-z]{2}$/i.test(c)) return c.toUpperCase().replace(/./g, ch => String.fromCodePoint(127397 + ch.charCodeAt(0))); return '🌐'; }
  function timeAgo(d) { if (!d) return '—'; const s = Math.floor((Date.now() - new Date(d)) / 1000); if (s < 60) return 'Just now'; if (s < 3600) return Math.floor(s / 60) + 'm ago'; if (s < 86400) return Math.floor(s / 3600) + 'h ago'; return new Date(d).toLocaleDateString(); }

  let profile = null, drawer = null, backdrop = null, stack = ['main'], settings = {};
  function loadSettings() { try { settings = JSON.parse(localStorage.getItem('pd_settings') || '{}'); } catch (e) { settings = {}; } }
  function saveSettings() { localStorage.setItem('pd_settings', JSON.stringify(settings)); }
  function getSetting(k, def) { return settings[k] !== undefined ? settings[k] : def; }
  function setSetting(k, v) { settings[k] = v; saveSettings(); }

  function injectHTML() {
    if (document.getElementById('pd-backdrop')) return;
    const w = document.createElement('div');
    w.innerHTML = `<div id="pd-backdrop" class="pd-backdrop"></div>
<div id="pd-drawer" class="pd-drawer" role="dialog" aria-label="Profile">
<div class="pd-header"><div class="pd-header-title" id="pd-title">Profile</div>
<button class="pd-close" id="pd-close" aria-label="Close">&times;</button></div>
<div class="pd-body" id="pd-body"></div></div>`;
    document.body.appendChild(w);
    backdrop = document.getElementById('pd-backdrop');
    drawer = document.getElementById('pd-drawer');
    backdrop.onclick = close;
    document.getElementById('pd-close').onclick = close;
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && drawer.classList.contains('open')) close(); });
  }

  function open(panel) {
    injectHTML(); loadSettings();
    stack = [panel || 'main'];
    loadProfile().then(() => render());
    backdrop.classList.add('open'); drawer.classList.add('open');
  }
  function close() {
    if (!backdrop) return;
    backdrop.classList.remove('open'); drawer.classList.remove('open');
  }
  function nav(panel) { stack.push(panel); render(); }
  function back() { if (stack.length > 1) stack.pop(); render(); }

  async function loadProfile() {
    try { const d = await api.get('/api/profile'); if (d.success) profile = d.profile; }
    catch (e) { profile = profile || { username: 'User' }; }
  }

  function render() {
    const panel = stack[stack.length - 1];
    const title = document.getElementById('pd-title');
    const body = document.getElementById('pd-body');
    const titles = {
      main: 'Profile', edit: 'Edit Profile', friends: 'Friends', account: 'Account & Security',
      privacy: 'Privacy Settings', notifs: 'Notifications', chatprefs: 'Chat Preferences', premium: 'Premium',
      reconnect: 'Reconnect', blocklist: 'Blocklist', help: 'Help & Support', deleteacc: 'Delete Account'
    };
    const showBack = stack.length > 1;
    title.innerHTML = (showBack ? `<button class="pd-header-back" id="pd-back">‹</button>` : '') + esc(titles[panel] || 'Profile');
    if (showBack) document.getElementById('pd-back').onclick = back;
    const renderers = {
      main: renderMain, edit: renderEdit, friends: renderFriends, account: renderAccount,
      privacy: renderPrivacy, notifs: renderNotifs, chatprefs: renderChatPrefs, premium: renderPremium,
      reconnect: renderReconnect, blocklist: renderBlocklist, help: renderHelp, deleteacc: renderDelete
    };
    body.innerHTML = '';
    (renderers[panel] || renderMain)(body);
  }

  function renderMain(el) {
    const p = profile || {};
    const fl = flag(p.country);
    const initial = (p.username || 'U').charAt(0).toUpperCase();
    const avatarInner = p.avatarUrl ? `<img src="${esc(p.avatarUrl)}" alt="">` : `${initial}`;
    el.innerHTML = `<div class="pd-hero">
<div class="pd-avatar-wrap"><div class="pd-avatar">${avatarInner}</div>
<div class="pd-online-badge"></div><div class="pd-avatar-upload" title="Change photo"><img src="profile/camera.svg" style="width:14px;height:14px;"></div></div>
<div class="pd-username">${esc(p.username || 'User')}</div>
<div class="pd-location"><img src="profile/globe.svg" style="width:16px;height:16px;margin-right:6px;vertical-align:-3px;">${esc(p.country || 'Unknown')}</div>
<div class="pd-meta-row"><span>Member since ${p.createdAt ? new Date(p.createdAt).toLocaleDateString() : '—'}</span>
<span class="pd-uid-copy" title="Copy ID" onclick="navigator.clipboard.writeText('${p.id || ''}')">ID: ${p.id || '—'} <img src="profile/copy.svg" style="width:14px;height:14px;margin-left:4px;vertical-align:-2px;"></span></div></div>
<div class="pd-stats"><div class="pd-stat"><span class="pd-stat-val">${p.loveCount || 0}</span><span class="pd-stat-lbl">Loves</span></div>
<div class="pd-stat"><span class="pd-stat-val" id="pd-friends-count">—</span><span class="pd-stat-lbl">Friends</span></div>
<div class="pd-stat"><span class="pd-stat-val">0</span><span class="pd-stat-lbl">Chats</span></div></div>
<div class="pd-nav-cards" id="pd-nav-cards"></div>`;
    api.get('/api/friends/count').then(d => { const c = document.getElementById('pd-friends-count'); if (c && d.success) c.textContent = d.count || 0; }).catch(() => { });
    const cards = [
      { icon: '<img src="profile/edit profile.svg" style="width:20px;height:20px;">', color: 'purple', label: 'Edit Profile', desc: 'Update your info', panel: 'edit' },
      { icon: '<img src="profile/Friends.svg" style="width:20px;height:20px;">', color: 'blue', label: 'Friends', desc: 'Manage friends', panel: 'friends' },
      { icon: '<img src="profile/account & security.svg" style="width:20px;height:20px;">', color: 'green', label: 'Account & Security', desc: 'Manage your account', panel: 'account' },
      { icon: '<img src="profile/privacy settings.svg" style="width:20px;height:20px;">', color: 'purple', label: 'Privacy Settings', desc: 'Control your visibility', panel: 'privacy' },
      { icon: '<img src="profile/notifications.svg" style="width:20px;height:20px;">', color: 'amber', label: 'Notifications', desc: 'Notification preferences', panel: 'notifs' },
      { icon: '<img src="profile/chat preferences.svg" style="width:20px;height:20px;">', color: 'blue', label: 'Chat Preferences', desc: 'Matching & chat settings', panel: 'chatprefs' },
      { icon: '<img src="profile/premium upgrade.svg" style="width:20px;height:20px;">', color: 'amber', label: 'Premium / Upgrade', desc: 'Unlock all features', panel: 'premium' },
      { icon: '<img src="profile/reconnect settings.svg" style="width:20px;height:20px;">', color: 'green', label: 'Reconnect Settings', desc: 'Reconnect preferences', panel: 'reconnect' },
      { icon: '<img src="profile/blocklist.svg" style="width:20px;height:20px;">', color: 'red', label: 'Blocklist', desc: 'Blocked users', panel: 'blocklist' },
      { icon: '<img src="profile/help support.svg" style="width:20px;height:20px;">', color: 'gray', label: 'Help & Support', desc: 'Get help', panel: 'help' },
      { icon: '<img src="profile/community.svg" style="width:20px;height:20px;">', color: 'gray', label: 'Community Guidelines', desc: 'Read our rules', link: '/guidelines' },
      { icon: '<img src="profile/terms.svg" style="width:20px;height:20px;">', color: 'gray', label: 'Terms of Service', desc: 'Legal terms', link: '/terms' },
      { icon: '<img src="profile/privacy.svg" style="width:20px;height:20px;">', color: 'gray', label: 'Privacy Policy', desc: 'Your data', link: '/privacy' },
      { icon: '<img src="profile/logout.svg" style="width:20px;height:20px;">', color: 'red', label: 'Logout', desc: 'Sign out', action: 'logout' }
    ];
    const container = document.getElementById('pd-nav-cards');
    cards.forEach((c, i) => {
      if (i === 10) container.insertAdjacentHTML('beforeend', '<div class="pd-nav-divider"></div>');
      const div = document.createElement('div'); div.className = 'pd-nav-card';
      div.innerHTML = `<div class="pd-nav-icon ${c.color}">${c.icon}</div>
<div class="pd-nav-info"><div class="pd-nav-label">${c.label}</div><div class="pd-nav-desc">${c.desc}</div></div>
<span class="pd-nav-arrow">›</span>`;
      div.onclick = () => {
        if (c.panel) nav(c.panel);
        else if (c.link) { window.open(c.link, '_blank'); }
        else if (c.action === 'logout') { doLogout(); }
      };
      container.appendChild(div);
    });
  }

  function renderEdit(el) {
    const p = profile || {};
    const genders = ['male', 'female', 'other'];
    el.innerHTML = `<div class="pd-section"><div class="pd-section-title">Profile Photo</div>
<div class="pd-hero" style="padding-bottom:12px"><div class="pd-avatar-wrap"><div class="pd-avatar">${p.avatarUrl ? `<img src="${esc(p.avatarUrl)}" alt="">` : (p.username || 'U').charAt(0).toUpperCase()}</div>
<div class="pd-avatar-upload" title="Change photo"><img src="profile/camera.svg" style="width:14px;height:14px;"></div></div></div></div>
<div class="pd-section"><div class="pd-section-title">Gender</div>
<div class="pd-gender-group" id="pd-edit-gender">${genders.map(g => `<button class="pd-gender-btn ${p.gender === g ? 'active' : ''}" data-g="${g}"><span>${g === 'male' ? '♂' : g === 'female' ? '♀' : '⚧'}</span>${g.charAt(0).toUpperCase() + g.slice(1)}</button>`).join('')}</div></div>
<div class="pd-section"><div class="pd-section-title">Age</div>
<div class="pd-field"><select class="pd-select" id="pd-edit-age"><option value="">Select age</option>${Array.from({ length: 82 }, (_, i) => i + 18).map(a => `<option value="${a}" ${p.age == a ? 'selected' : ''}>${a}</option>`).join('')}</select></div></div>
<div class="pd-section"><div class="pd-section-title">Bio</div>
<div class="pd-field"><textarea class="pd-textarea" id="pd-edit-bio" placeholder="Tell others about you...">${esc(p.bio || '')}</textarea></div></div>
<div class="pd-section"><div class="pd-section-title">Interests</div>
<div class="pd-field"><input class="pd-input" id="pd-edit-interests" placeholder="music, gaming, travel..." value="${esc((p.interests || []).join(', '))}"></div></div>
<button class="pd-btn pd-btn-primary pd-btn-block" id="pd-save-profile">Save Changes</button>`;
    el.querySelectorAll('#pd-edit-gender .pd-gender-btn').forEach(b => {
      b.onclick = () => { el.querySelectorAll('#pd-edit-gender .pd-gender-btn').forEach(x => x.classList.remove('active')); b.classList.add('active'); };
    });
    document.getElementById('pd-save-profile').onclick = async () => {
      const gender = el.querySelector('#pd-edit-gender .active')?.dataset.g || '';
      const age = parseInt(document.getElementById('pd-edit-age').value) || null;
      const bio = document.getElementById('pd-edit-bio').value.trim();
      const interests = document.getElementById('pd-edit-interests').value.split(',').map(s => s.trim()).filter(Boolean);
      try { await api.put('/api/profile', { gender, age, bio, interests }); await loadProfile(); back(); } catch (e) { alert('Failed to save'); }
    };
  }

  function renderFriends(el) {
    el.innerHTML = `<div class="pd-tabs"><button class="pd-tab active" data-t="list">Friends</button>
<button class="pd-tab" data-t="requests">Requests</button></div>
<div class="pd-search"><span class="pd-search-icon">🔍</span><input placeholder="Search friends..." id="pd-friend-search"></div>
<div id="pd-friends-list"></div>`;
    let tab = 'list';
    el.querySelectorAll('.pd-tab').forEach(t => {
      t.onclick = () => {
        el.querySelectorAll('.pd-tab').forEach(x => x.classList.remove('active')); t.classList.add('active');
        tab = t.dataset.t; loadTab();
      };
    });
    document.getElementById('pd-friend-search').oninput = e => filterFriends(e.target.value);
    loadTab();
    async function loadTab() {
      const list = document.getElementById('pd-friends-list');
      list.innerHTML = '<div class="pd-empty"><span class="pd-empty-icon">⏳</span>Loading...</div>';
      try {
        if (tab === 'list') {
          const d = await api.get('/api/friends');
          if (!d.friends?.length) { list.innerHTML = '<div class="pd-empty"><span class="pd-empty-icon">👥</span>No friends yet</div>'; return; }
          list.innerHTML = ''; d.friends.forEach(f => {
            const card = document.createElement('div'); card.className = 'pd-user-card'; card.dataset.name = (f.username || '').toLowerCase();
            card.innerHTML = `<div class="pd-user-avatar">${f.avatar_url ? `<img src="${esc(f.avatar_url)}" alt="">` : (f.username || '?').charAt(0).toUpperCase()}${f.online_status ? '<div class="pd-user-online"></div>' : ''}</div>
<div class="pd-user-info"><div class="pd-user-name">${esc(f.username)}</div><div class="pd-user-sub">${f.online_status ? 'Online' : timeAgo(f.last_seen)}</div></div>
<div class="pd-user-actions"><button class="pd-btn pd-btn-ghost pd-btn-sm" onclick="event.stopPropagation()">Message</button></div>`;
            list.appendChild(card);
          });
        }
        else {
          const d = await api.get('/api/friend-requests');
          if (!d.requests?.length) { list.innerHTML = '<div class="pd-empty"><span class="pd-empty-icon">📩</span>No pending requests</div>'; return; }
          list.innerHTML = ''; d.requests.forEach(r => {
            const card = document.createElement('div'); card.className = 'pd-user-card';
            card.innerHTML = `<div class="pd-user-avatar">${(r.username || '?').charAt(0).toUpperCase()}</div>
<div class="pd-user-info"><div class="pd-user-name">${esc(r.username)}</div><div class="pd-user-sub">${timeAgo(r.created_at)}</div></div>
<div class="pd-user-actions"><button class="pd-btn pd-btn-primary pd-btn-sm pd-accept" data-id="${r.id}">Accept</button>
<button class="pd-btn pd-btn-ghost pd-btn-sm pd-reject" data-id="${r.id}">✕</button></div>`;
            card.querySelector('.pd-accept').onclick = async (e) => { e.stopPropagation(); await api.post('/api/friend-request/' + r.id + '/accept'); loadTab(); };
            card.querySelector('.pd-reject').onclick = async (e) => { e.stopPropagation(); await api.post('/api/friend-request/' + r.id + '/reject'); loadTab(); };
            list.appendChild(card);
          });
        }
      } catch (e) { list.innerHTML = '<div class="pd-empty"><span class="pd-empty-icon">⚠️</span>Failed to load</div>'; }
    }
    function filterFriends(q) {
      q = q.toLowerCase();
      document.querySelectorAll('#pd-friends-list .pd-user-card').forEach(c => {
        c.style.display = !q || c.dataset.name?.includes(q) ? '' : 'none';
      });
    }
  }

  function renderAccount(el) {
    const p = profile || {};
    el.innerHTML = `<div class="pd-section"><div class="pd-section-title">Account Info</div>
<div class="pd-info-card"><div class="pd-info-card-title">Email</div><div class="pd-info-card-value">${esc(p.email || 'Not set (Guest)')}</div></div>
<div class="pd-info-card"><div class="pd-info-card-title">Account Type</div><div class="pd-info-card-value">${p.isGuest ? 'Guest Account' : 'Registered Account'}</div></div>
<div class="pd-info-card"><div class="pd-info-card-title">Username</div><div class="pd-info-card-value">${esc(p.username || '—')}</div></div></div>
<div class="pd-section"><div class="pd-section-title">Connected Accounts</div>
<div class="pd-info-card"><div class="pd-info-card-title">Google</div><div class="pd-info-card-value">${p.email ? 'Connected ✅' : 'Not connected'}</div></div>
<div class="pd-info-card"><div class="pd-info-card-title">Apple</div><div class="pd-info-card-value">Not connected</div></div></div>
<div class="pd-section"><div class="pd-section-title">Security</div>
<div class="pd-info-card"><div class="pd-info-card-title">Two-Factor Auth</div><div class="pd-info-card-value">Not enabled · Coming soon</div></div>
<div class="pd-info-card"><div class="pd-info-card-title">Active Sessions</div><div class="pd-info-card-value">1 active session (this device)</div></div></div>
<div class="pd-section"><div class="pd-section-title">Danger Zone</div>
<button class="pd-btn pd-btn-danger pd-btn-block" id="pd-del-account">🗑️ Delete Account</button></div>`;
    document.getElementById('pd-del-account').onclick = () => nav('deleteacc');
  }

  function renderPrivacy(el) {
    const toggles = [
      { k: 'showCountry', l: 'Show Country', d: 'Show your country to strangers', def: true },
      { k: 'showGender', l: 'Show Gender', d: 'Show your gender to strangers', def: true },
      { k: 'allowFriendReq', l: 'Allow Friend Requests', d: 'Let others send you friend requests', def: true },
      { k: 'allowMessages', l: 'Allow Messages', d: 'Receive messages from friends', def: true },
      { k: 'showOnline', l: 'Show Online Status', d: 'Show when you are online', def: true }
    ];
    el.innerHTML = `<div class="pd-section"><div class="pd-section-title">Privacy Controls</div>
${toggles.map(t => `<div class="pd-toggle-row"><div class="pd-toggle-info"><div class="pd-toggle-label">${t.l}</div>
<div class="pd-toggle-desc">${t.d}</div></div>
<button class="pd-toggle ${getSetting(t.k, t.def) ? 'on' : ''}" data-k="${t.k}" data-def="${t.def}"></button></div>`).join('')}</div>`;
    el.querySelectorAll('.pd-toggle').forEach(b => {
      b.onclick = () => {
        b.classList.toggle('on'); setSetting(b.dataset.k, b.classList.contains('on'));
      };
    });
  }

  function renderNotifs(el) {
    const toggles = [
      { k: 'notifMessages', l: 'Message Notifications', d: 'New message alerts', def: true },
      { k: 'notifFriends', l: 'Friend Request Notifications', d: 'Friend request alerts', def: true },
      { k: 'notifSounds', l: 'Sound Effects', d: 'Play sounds for events', def: true },
      { k: 'notifDesktop', l: 'Desktop Notifications', d: 'Browser push notifications', def: false }
    ];
    el.innerHTML = `<div class="pd-section"><div class="pd-section-title">Notification Preferences</div>
${toggles.map(t => `<div class="pd-toggle-row"><div class="pd-toggle-info"><div class="pd-toggle-label">${t.l}</div>
<div class="pd-toggle-desc">${t.d}</div></div>
<button class="pd-toggle ${getSetting(t.k, t.def) ? 'on' : ''}" data-k="${t.k}"></button></div>`).join('')}</div>`;
    el.querySelectorAll('.pd-toggle').forEach(b => {
      b.onclick = () => {
        b.classList.toggle('on'); setSetting(b.dataset.k, b.classList.contains('on'));
      };
    });
  }

  function renderChatPrefs(el) {
    el.innerHTML = `<div class="pd-section"><div class="pd-section-title">Chat Matching</div>
<div class="pd-field"><label class="pd-label">Preferred Gender</label>
<select class="pd-select" id="pd-pref-gender"><option value="everyone">Everyone</option><option value="male">Male</option><option value="female">Female</option></select></div>
<div class="pd-field"><label class="pd-label">Preferred Language</label>
<select class="pd-select" id="pd-pref-lang"><option value="any">Any</option><option value="en">English</option><option value="es">Spanish</option><option value="fr">French</option><option value="de">German</option><option value="pt">Portuguese</option><option value="hi">Hindi</option><option value="ar">Arabic</option></select></div></div>
<div class="pd-section"><div class="pd-section-title">Filters</div>
<div class="pd-toggle-row"><div class="pd-toggle-info"><div class="pd-toggle-label">NSFW Filter</div><div class="pd-toggle-desc">Block inappropriate content</div></div>
<button class="pd-toggle ${getSetting('nsfwFilter', true) ? 'on' : ''}" id="pd-nsfw-toggle"></button></div>
<div class="pd-toggle-row"><div class="pd-toggle-info"><div class="pd-toggle-label">Sound Effects</div><div class="pd-toggle-desc">Chat notification sounds</div></div>
<button class="pd-toggle ${getSetting('chatSounds', true) ? 'on' : ''}" id="pd-sound-toggle"></button></div></div>`;
    const pg = document.getElementById('pd-pref-gender'); pg.value = getSetting('prefGender', 'everyone');
    pg.onchange = () => setSetting('prefGender', pg.value);
    const pl = document.getElementById('pd-pref-lang'); pl.value = getSetting('prefLang', 'any');
    pl.onchange = () => setSetting('prefLang', pl.value);
    document.getElementById('pd-nsfw-toggle').onclick = function () { this.classList.toggle('on'); setSetting('nsfwFilter', this.classList.contains('on')); };
    document.getElementById('pd-sound-toggle').onclick = function () { this.classList.toggle('on'); setSetting('chatSounds', this.classList.contains('on')); };
  }

  function renderPremium(el) {
    el.innerHTML = `<div class="pd-empty" style="padding:40px 16px">
<span class="pd-empty-icon">👑</span><h3 style="margin:8px 0 4px;font-size:1.1rem;color:var(--pd-text)">Upgrade to Premium</h3>
<p style="color:var(--pd-text-sec);font-size:0.85rem;margin-bottom:20px;line-height:1.5">Unlock gender filters, country filters, ad-free experience, priority matching and more!</p>
<button class="pd-btn pd-btn-primary pd-btn-block" style="background:linear-gradient(135deg,#f59e0b,#ef4444)">Coming Soon</button></div>`;
  }

  function renderReconnect(el) {
    el.innerHTML = `<div class="pd-section"><div class="pd-section-title">Reconnect Preferences</div>
<div class="pd-toggle-row"><div class="pd-toggle-info"><div class="pd-toggle-label">Auto-Reconnect</div><div class="pd-toggle-desc">Automatically reconnect to previous stranger</div></div>
<button class="pd-toggle ${getSetting('autoReconnect', false) ? 'on' : ''}" id="pd-auto-recon"></button></div>
<div class="pd-toggle-row"><div class="pd-toggle-info"><div class="pd-toggle-label">Keep Recent Strangers</div><div class="pd-toggle-desc">Save last 5 stranger sessions temporarily</div></div>
<button class="pd-toggle ${getSetting('keepRecent', true) ? 'on' : ''}" id="pd-keep-recent"></button></div></div>
<div class="pd-section"><div class="pd-section-title">Recent Strangers</div>
<div class="pd-empty"><span class="pd-empty-icon">🔄</span>No recent strangers</div></div>`;
    document.getElementById('pd-auto-recon').onclick = function () { this.classList.toggle('on'); setSetting('autoReconnect', this.classList.contains('on')); };
    document.getElementById('pd-keep-recent').onclick = function () { this.classList.toggle('on'); setSetting('keepRecent', this.classList.contains('on')); };
  }

  function renderBlocklist(el) {
    el.innerHTML = `<div id="pd-blocked-list"><div class="pd-empty"><span class="pd-empty-icon">⏳</span>Loading...</div></div>`;
    api.get('/api/blocklist').then(d => {
      const list = document.getElementById('pd-blocked-list');
      if (!d.blocked?.length) { list.innerHTML = '<div class="pd-empty"><span class="pd-empty-icon">🚫</span>No blocked users</div>'; return; }
      list.innerHTML = ''; d.blocked.forEach(u => {
        const card = document.createElement('div'); card.className = 'pd-user-card';
        card.innerHTML = `<div class="pd-user-avatar">${(u.username || '?').charAt(0).toUpperCase()}</div>
<div class="pd-user-info"><div class="pd-user-name">${esc(u.username || 'User #' + u.blocked_user_id)}</div>
<div class="pd-user-sub">Blocked ${timeAgo(u.created_at)}</div></div>
<div class="pd-user-actions"><button class="pd-btn pd-btn-ghost pd-btn-sm pd-unblock" data-id="${u.blocked_user_id}">Unblock</button></div>`;
        card.querySelector('.pd-unblock').onclick = async (e) => {
          e.stopPropagation(); await api.post('/api/unblock-user', { userId: u.blocked_user_id }); renderBlocklist(el);
        };
        list.appendChild(card);
      });
    }).catch(() => { document.getElementById('pd-blocked-list').innerHTML = '<div class="pd-empty"><span class="pd-empty-icon">⚠️</span>Failed to load</div>'; });
  }

  function renderHelp(el) {
    el.innerHTML = `<div class="pd-section"><div class="pd-section-title">About</div>
<div class="pd-info-card"><div class="pd-info-card-title">PingChat</div><div class="pd-info-card-value">Version 2.0 · Premium Edition</div></div></div>`;
  }

  function renderDelete(el) {
    el.innerHTML = `<div style="text-align:center;padding:20px 0">
<div style="font-size:3rem;margin-bottom:12px">⚠️</div>
<h3 style="font-size:1.15rem;font-weight:700;margin-bottom:8px;color:var(--pd-danger)">Delete Your Account</h3>
<p style="font-size:0.85rem;color:var(--pd-text-sec);line-height:1.5;margin-bottom:20px">This action is <strong>permanent</strong> and cannot be undone. All your data, friends, chat history, and settings will be permanently deleted.</p>
<div class="pd-field"><label class="pd-label">Type DELETE to confirm</label>
<input class="pd-input" id="pd-del-confirm" placeholder="Type DELETE"></div>
<button class="pd-btn pd-btn-danger pd-btn-block" id="pd-del-final" disabled>Permanently Delete Account</button>
<button class="pd-btn pd-btn-ghost pd-btn-block" style="margin-top:8px" onclick="window.PingProfile.back()">Cancel</button></div>`;
    const inp = document.getElementById('pd-del-confirm');
    const btn = document.getElementById('pd-del-final');
    inp.oninput = () => { btn.disabled = inp.value !== 'DELETE'; };
    btn.onclick = async () => {
      try { await api.post('/api/logout', {}); localStorage.clear(); sessionStorage.clear(); window.location.href = '/'; }
      catch (e) { alert('Failed to delete account'); }
    };
  }

  async function doLogout() {
    try { await api.post('/api/logout', {}); } catch (e) { }
    localStorage.clear(); sessionStorage.clear(); window.location.href = '/';
  }

  window.PingProfile = { open, close, nav, back };
})();
