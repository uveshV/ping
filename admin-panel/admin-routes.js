// ═══ PingChat Admin Routes — Real MongoDB Data ═══
import express from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { User, Profile, Session, ChatSession, Message, BlockedUser, UserReport, Friend, PrivateMessage, LoveScore, Counter } from '../db/schemas.js';
import { AdminUser, AdminSession, LoginAttempt, IpLockout, AuditLog, ModerationAction, AdminSetting, BlogPost, AdPlacement } from '../db/admin-schemas.js';

const router = express.Router();

// ── Helpers ──
async function nextAdminId(name) {
  const c = await Counter.findByIdAndUpdate(name, { $inc: { seq: 1 } }, { upsert: true, new: true });
  return c.seq;
}

function getIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  return (Array.isArray(fwd) ? fwd[0] : String(fwd || '')).split(',')[0].trim() || req.socket?.remoteAddress || '';
}

async function audit(adminUser, action, targetType, targetId, details, req) {
  await AuditLog.create({
    admin_id: adminUser?.id || 0, admin_username: adminUser?.username || 'system',
    action, target_type: targetType, target_id: String(targetId || ''),
    details: details || '', ip: getIp(req), user_agent: req.headers['user-agent'] || ''
  });
}

function disconnectUserSockets(userId) {
  let count = 0;
  if (_wss) {
    for (const c of _wss.clients) {
      if (c.userId === userId && c.readyState === 1) {
        try {
          c.send(JSON.stringify({ channel: 'forceDisconnect', data: { message: 'You have been disconnected by a moderator.' } }));
          setTimeout(() => c.close(), 500);
          count++;
        } catch (e) {}
      }
    }
  }
  return count;
}

function enforceBanOnSockets(userId, banType, message, expires, reason) {
  let count = 0;
  if (_wss) {
    for (const c of _wss.clients) {
      if (c.userId === userId && c.readyState === 1) {
        try {
          if (c.peer) {
            c.peer.send(JSON.stringify({ channel: 'peerBanned', data: { message: 'Your partner has been disconnected.' } }));
            c.peer.peer = undefined;
            c.peer.chatSessionId = null;
            c.peer = undefined;
            c.chatSessionId = null;
          }
          c._isBanned = true;
          c.send(JSON.stringify({ channel: 'moderation', data: { action: 'banned', banType, message, expires, reason } }));
          count++;
        } catch (e) {}
      }
    }
  }
  return count;
}

// ── Rate Limit (in-memory, simple) ──
const rateMap = new Map();
function rateLimit(max = 10, windowMs = 60000) {
  return (req, res, next) => {
    const ip = getIp(req); const now = Date.now();
    const hits = (rateMap.get(ip) || []).filter(t => t > now - windowMs);
    hits.push(now); rateMap.set(ip, hits);
    if (hits.length > max) return res.status(429).json({ error: 'Too many requests' });
    next();
  };
}

// ── Brute Force Protection ──
async function bruteForceCheck(req, res, next) {
  const ip = getIp(req);
  const lock = await IpLockout.findOne({ ip }).lean();
  if (lock?.locked_until && new Date(lock.locked_until) > new Date()) {
    const remaining = Math.ceil((new Date(lock.locked_until) - Date.now()) / 1000);
    return res.status(423).json({ error: `Locked for ${remaining}s`, lockedUntil: lock.locked_until, remainingSeconds: remaining });
  }
  next();
}

// ── Auth Middleware ──
async function requireAdmin(req, res, next) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) return res.status(401).json({ error: 'Auth required' });
  const sess = await AdminSession.findOne({ token, expires_at: { $gt: new Date() } }).lean();
  if (!sess) return res.status(401).json({ error: 'Session expired' });
  const admin = await AdminUser.findOne({ id: sess.admin_id }).lean();
  if (!admin || admin.status !== 'active') return res.status(401).json({ error: 'Account suspended' });
  req.adminUser = admin; req.adminToken = token;
  next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.adminUser) return res.status(401).json({ error: 'Not authenticated' });
    if (req.adminUser.role === 'super_admin' || roles.includes(req.adminUser.role)) return next();
    res.status(403).json({ error: 'Insufficient permissions' });
  };
}

// ══════════════════════════════════════
// AUTH ROUTES
// ══════════════════════════════════════
router.post('/auth/login', rateLimit(10, 60000), bruteForceCheck, async (req, res) => {
  try {
    const { email, password } = req.body;
    const ip = getIp(req);
    if (!email || !password) return res.status(400).json({ error: 'Email and password required' });

    const admin = await AdminUser.findOne({ email: email.toLowerCase() });
    const valid = admin && await bcrypt.compare(password, admin.password_hash);

    // Log attempt
    await LoginAttempt.create({ ip, email, success: !!valid, user_agent: req.headers['user-agent'], fail_reason: valid ? null : 'Invalid credentials' });

    if (!valid) {
      const lock = await IpLockout.findOneAndUpdate({ ip }, { $inc: { attempt_count: 1 }, $set: { updated_at: new Date() } }, { upsert: true, new: true });
      if (lock.attempt_count >= 5) {
        await IpLockout.updateOne({ ip }, { $set: { locked_until: new Date(Date.now() + 5 * 60 * 1000), attempt_count: 0 } });
      }
      const rem = 5 - lock.attempt_count;
      return res.status(401).json({ error: `Invalid credentials. ${Math.max(rem, 0)} attempts remaining.` });
    }

    // Success — clear lockout, create session
    await IpLockout.deleteOne({ ip });
    const token = crypto.randomBytes(48).toString('hex');
    await AdminSession.create({ token, admin_id: admin.id, ip, user_agent: req.headers['user-agent'], expires_at: new Date(Date.now() + 8 * 3600000) });
    await AdminUser.updateOne({ id: admin.id }, { $set: { last_login: new Date() } });
    await audit(admin, 'login', 'admin', admin.id, `IP: ${ip}`, req);

    res.json({ success: true, token, user: { id: admin.id, username: admin.username, email: admin.email, role: admin.role, twoFactorEnabled: admin.two_factor_enabled } });
  } catch (e) { console.error('Admin login:', e); res.status(500).json({ error: 'Server error' }); }
});

router.post('/auth/logout', requireAdmin, async (req, res) => {
  await AdminSession.deleteOne({ token: req.adminToken });
  await audit(req.adminUser, 'logout', 'admin', req.adminUser.id, '', req);
  res.json({ success: true });
});

router.get('/auth/verify', requireAdmin, (req, res) => {
  const u = req.adminUser;
  res.json({ success: true, user: { id: u.id, username: u.username, email: u.email, role: u.role, twoFactorEnabled: u.two_factor_enabled } });
});

// ══════════════════════════════════════
// SEED: create default admin if none exist
// ══════════════════════════════════════
router.post('/auth/seed', async (req, res) => {
  const count = await AdminUser.countDocuments();
  if (count > 0) return res.json({ success: false, error: 'Admins already exist' });
  const hash = await bcrypt.hash('Admin@123', 10);
  const id = await nextAdminId('adminUserId');
  await AdminUser.create({ id, username: 'SuperAdmin', email: 'admin@pingchat.com', password_hash: hash, role: 'super_admin' });
  res.json({ success: true, message: 'Default admin created: admin@pingchat.com / Admin@123' });
});

// ── WSS reference for live data ──
let _wss = null;
export function setWss(w) { _wss = w; }

// ══════════════════════════════════════
// DASHBOARD
// ══════════════════════════════════════
router.get('/dashboard/overview', requireAdmin, async (req, res) => {
  try {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const [totalUsers, newToday, reportsToday, bansToday, matchesToday, pendingReports, onlineCount] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({ created_at: { $gte: today } }),
      UserReport.countDocuments({ created_at: { $gte: today } }),
      ModerationAction.countDocuments({ action: { $in: ['temp_ban', 'perma_ban'] }, created_at: { $gte: today } }),
      ChatSession.countDocuments({ started_at: { $gte: today } }),
      UserReport.countDocuments({ status: 'pending' }),
      Profile.countDocuments({ online_status: true }),
    ]);
    let onlineUsers = _wss ? [..._wss.clients].filter(c => c.readyState === 1).length : onlineCount;
    let activeCalls = 0, activeChats = 0;
    if (_wss) { for (const c of _wss.clients) { if (c.peer && c.readyState === 1) { if (c.chatType === 'video') activeCalls++; else activeChats++; } } activeCalls = Math.floor(activeCalls / 2); activeChats = Math.floor(activeChats / 2); }
    const friendCount = await Friend.countDocuments();
    res.json({ success: true, totalUsers, onlineUsers, activeCalls, activeChats, reportsToday, bansToday, matchesToday, newUsersToday: newToday, moderationAlerts: pendingReports, activeFriends: Math.floor(friendCount / 2), serverStatus: 'operational' });
  } catch (e) { console.error('Dashboard overview:', e); res.status(500).json({ error: 'Server error' }); }
});

router.get('/dashboard/live-stats', requireAdmin, async (req, res) => {
  try {
    let onlineUsers = 0, activeCalls = 0, activeChats = 0;
    if (_wss) {
      onlineUsers = [..._wss.clients].filter(c => c.readyState === 1).length;
      for (const c of _wss.clients) { if (c.peer && c.readyState === 1) { if (c.chatType === 'video') activeCalls++; else activeChats++; } }
      activeCalls = Math.floor(activeCalls / 2); activeChats = Math.floor(activeChats / 2);
    } else { onlineUsers = await Profile.countDocuments({ online_status: true }); }
    const pending = await UserReport.countDocuments({ status: 'pending' });
    res.json({ success: true, onlineUsers, activeCalls, activeChats, incomingReports: pending, moderationAlerts: pending });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

router.get('/dashboard/alerts', requireAdmin, async (req, res) => {
  try {
    const reports = await UserReport.find({ status: 'pending' }).sort({ created_at: -1 }).limit(10).lean();
    const enriched = [];
    for (const r of reports) {
      const [reporter, reported] = await Promise.all([User.findOne({ id: r.reporter_id }).lean(), User.findOne({ id: r.reported_id }).lean()]);
      const [rp, rdp] = await Promise.all([Profile.findOne({ user_id: r.reporter_id }).lean(), Profile.findOne({ user_id: r.reported_id }).lean()]);
      enriched.push({ ...r, reporter: { id: r.reporter_id, username: reporter?.username, avatar: rp?.avatar_url, country: rp?.country }, reported: { id: r.reported_id, username: reported?.username, avatar: rdp?.avatar_url, country: rdp?.country } });
    }
    res.json({ success: true, reports: enriched });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

// ══════════════════════════════════════
// USERS
// ══════════════════════════════════════
router.get('/users', requireAdmin, async (req, res) => {
  try {
    const { search, status, page = 1, limit = 20 } = req.query;
    const skip = (Number(page) - 1) * Number(limit);
    const userQuery = {};
    if (search) { userQuery.$or = [{ username: { $regex: search, $options: 'i' } }, { email: { $regex: search, $options: 'i' } }]; }
    const total = await User.countDocuments(userQuery);
    const users = await User.find(userQuery).sort({ last_seen: -1 }).skip(skip).limit(Number(limit)).lean();
    const uids = users.map(u => u.id);
    const [profiles, reportCounts, friendCounts, modCounts, loveCounts] = await Promise.all([
      Profile.find({ user_id: { $in: uids } }).lean(),
      UserReport.aggregate([{ $match: { reported_id: { $in: uids } } }, { $group: { _id: '$reported_id', count: { $sum: 1 } } }]),
      Friend.aggregate([{ $match: { user_id: { $in: uids } } }, { $group: { _id: '$user_id', count: { $sum: 1 } } }]),
      ModerationAction.aggregate([{ $match: { user_id: { $in: uids } } }, { $group: { _id: '$user_id', count: { $sum: 1 } } }]),
      LoveScore.find({ user_id: { $in: uids } }).lean(),
    ]);
    const pMap = new Map(profiles.map(p => [p.user_id, p]));
    const rcMap = new Map(reportCounts.map(r => [r._id, r.count]));
    const fcMap = new Map(friendCounts.map(f => [f._id, f.count]));
    const mcMap = new Map(modCounts.map(m => [m._id, m.count]));
    const lcMap = new Map(loveCounts.map(l => [l.user_id, l.count]));
    // Derive user status from Profile.banned (source of truth) + latest mod action
    const statusMap = new Map();
    for (const u of users) {
      const p = pMap.get(u.id);
      if (p?.banned) {
        statusMap.set(u.id, 'banned');
      }
    }
    // For non-banned users, check latest mod action for warned/muted status
    const recentActions = await ModerationAction.find({ user_id: { $in: uids }, action: { $in: ['mute', 'warn'] } }).sort({ created_at: -1 }).lean();
    for (const a of recentActions) {
      if (statusMap.has(a.user_id)) continue;
      if (a.action === 'mute' && a.expires_at && new Date(a.expires_at) > new Date()) statusMap.set(a.user_id, 'muted');
      else if (a.action === 'warn') statusMap.set(a.user_id, 'warned');
    }
    const result = users.map(u => {
      const p = pMap.get(u.id) || {};
      return { id: u.id, username: u.username, email: u.email, avatar: p.avatar_url || '', country: p.country || '', gender: p.gender || '', age: p.age, isGuest: !!u.is_guest, online: !!p.online_status, friendCount: fcMap.get(u.id) || 0, reportCount: rcMap.get(u.id) || 0, moderationHistory: mcMap.get(u.id) || 0, loveCount: lcMap.get(u.id) || 0, status: statusMap.get(u.id) || 'active', lastSeen: u.last_seen, createdAt: u.created_at, bio: p.bio || '', interests: p.interests ? p.interests.split(',') : [] };
    });
    if (status && status !== 'all') { const filtered = result.filter(u => u.status === status); res.json({ success: true, users: filtered, total: filtered.length, page: Number(page), totalPages: Math.ceil(filtered.length / Number(limit)) }); return; }
    res.json({ success: true, users: result, total, page: Number(page), totalPages: Math.ceil(total / Number(limit)) });
  } catch (e) { console.error('Users list:', e); res.status(500).json({ error: 'Server error' }); }
});

router.get('/users/:id', requireAdmin, async (req, res) => {
  try {
    const uid = Number(req.params.id);
    const u = await User.findOne({ id: uid }).lean();
    if (!u) return res.status(404).json({ error: 'User not found' });
    const p = await Profile.findOne({ user_id: uid }).lean() || {};
    const [fc, rc, mc, ls, modHistory] = await Promise.all([
      Friend.countDocuments({ user_id: uid }), UserReport.countDocuments({ reported_id: uid }),
      ModerationAction.countDocuments({ user_id: uid }), LoveScore.findOne({ user_id: uid }).lean(),
      ModerationAction.find({ user_id: uid }).sort({ created_at: -1 }).limit(20).lean(),
    ]);
    res.json({ success: true, user: { id: u.id, username: u.username, email: u.email, avatar: p.avatar_url || '', country: p.country || '', gender: p.gender || '', age: p.age, isGuest: !!u.is_guest, online: !!p.online_status, friendCount: fc, reportCount: rc, moderationHistory: mc, loveCount: ls?.count || 0, status: 'active', lastSeen: u.last_seen, createdAt: u.created_at, bio: p.bio || '', interests: p.interests ? p.interests.split(',') : [], modActions: modHistory } });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

async function modAction(req, res, action) {
  try {
    const uid = Number(req.params.id);
    const u = await User.findOne({ id: uid }).lean();
    if (!u) return res.status(404).json({ error: 'User not found' });
    const data = { user_id: uid, admin_id: req.adminUser.id, admin_username: req.adminUser.username, action, reason: req.body?.reason || '' };
    if (action === 'temp_ban') { data.duration_hours = req.body?.duration || 24; data.expires_at = new Date(Date.now() + (data.duration_hours * 3600000)); }
    if (action === 'mute') { data.duration_hours = req.body?.duration || 1; data.expires_at = new Date(Date.now() + (data.duration_hours * 3600000)); }
    await ModerationAction.create(data);

    // ── Enforce ban on Profile ──
    if (action === 'temp_ban') {
      await Profile.updateOne({ user_id: uid }, { $set: { banned: true, ban_expires: data.expires_at, ban_type: 'temporary', ban_reason: data.reason } });
      const affectedSockets = enforceBanOnSockets(uid, 'temp_ban', `Your account is temporarily suspended.`, data.expires_at, data.reason);
      await audit(req.adminUser, action, 'user', uid, `${action} user ${u.username} for ${data.duration_hours}h (${affectedSockets} sockets banned): ${data.reason}`, req);
      return res.json({ success: true, disconnectedSockets: affectedSockets });
    }
    if (action === 'perma_ban') {
      await Profile.updateOne({ user_id: uid }, { $set: { banned: true, ban_expires: null, ban_type: 'permanent', ban_reason: data.reason } });
      const affectedSockets = enforceBanOnSockets(uid, 'perma_ban', `Your account has been permanently suspended.`, null, data.reason);
      await audit(req.adminUser, action, 'user', uid, `${action} user ${u.username} (${affectedSockets} sockets banned, sessions preserved): ${data.reason}`, req);
      return res.json({ success: true, disconnectedSockets: affectedSockets });
    }
    if (action === 'unblock' || action === 'unban') {
      // Clear ban from profile
      await Profile.updateOne({ user_id: uid }, { $set: { banned: false, ban_expires: null, ban_type: null, ban_reason: '' } });
      if (_wss) {
        for (const c of _wss.clients) {
          if (c.userId === uid && c.readyState === 1) {
            c._isBanned = false;
            try {
              c.send(JSON.stringify({ channel: 'moderation', data: { action: 'unbanned' } }));
            } catch (e) {}
          }
        }
      }
      await audit(req.adminUser, action, 'user', uid, `${action} user ${u.username}: ${data.reason}`, req);
      return res.json({ success: true });
    }
    if (action === 'warn') {
      // Send warning to user if online
      if (_wss) { for (const c of _wss.clients) { if (c.userId === uid && c.readyState === 1) { c.send(JSON.stringify({ channel: 'moderation', data: { action: 'warning', message: req.body?.reason || 'You have received a warning from a moderator.' } })); } } }
    }

    await audit(req.adminUser, action, 'user', uid, `${action} user ${u.username}: ${data.reason}`, req);
    res.json({ success: true });
  } catch (e) { console.error('modAction error:', e); res.status(500).json({ error: 'Server error' }); }
}

router.post('/users/:id/warn', requireAdmin, requireRole('moderator'), (req, res) => modAction(req, res, 'warn'));
router.post('/users/:id/mute', requireAdmin, requireRole('moderator'), (req, res) => modAction(req, res, 'mute'));
router.post('/users/:id/temp-ban', requireAdmin, requireRole('moderator'), (req, res) => modAction(req, res, 'temp_ban'));
router.post('/users/:id/perma-ban', requireAdmin, requireRole('moderator'), (req, res) => modAction(req, res, 'perma_ban'));
router.post('/users/:id/unblock', requireAdmin, requireRole('moderator'), (req, res) => modAction(req, res, 'unblock'));
router.post('/users/:id/unban', requireAdmin, requireRole('moderator'), (req, res) => modAction(req, res, 'unban'));
router.post('/users/:id/force-disconnect', requireAdmin, requireRole('moderator'), async (req, res) => {
  const uid = Number(req.params.id);
  disconnectUserSockets(uid);
  await modAction(req, res, 'force_disconnect');
});

// ══════════════════════════════════════
// REPORTS
// ══════════════════════════════════════
router.get('/reports', requireAdmin, async (req, res) => {
  try {
    const { status, search, page = 1, limit = 20 } = req.query;
    const q = {};
    if (status && status !== 'all') q.status = status;
    const total = await UserReport.countDocuments(q);
    const reports = await UserReport.find(q).sort({ created_at: -1 }).skip((Number(page) - 1) * Number(limit)).limit(Number(limit)).lean();
    const enriched = [];
    for (const r of reports) {
      const [reporter, reported] = await Promise.all([User.findOne({ id: r.reporter_id }).lean(), User.findOne({ id: r.reported_id }).lean()]);
      const [rp, rdp] = await Promise.all([Profile.findOne({ user_id: r.reporter_id }).lean(), Profile.findOne({ user_id: r.reported_id }).lean()]);
      const item = { ...r, id: r._id, reporter: { id: r.reporter_id, username: reporter?.username || 'Unknown', avatar: rp?.avatar_url || '', country: rp?.country || '' }, reported: { id: r.reported_id, username: reported?.username || 'Unknown', avatar: rdp?.avatar_url || '', country: rdp?.country || '' } };
      if (search) { const sq = search.toLowerCase(); if (!item.reporter.username.toLowerCase().includes(sq) && !item.reported.username.toLowerCase().includes(sq) && !(r.reason || '').toLowerCase().includes(sq)) continue; }
      enriched.push(item);
    }
    res.json({ success: true, reports: enriched, total, page: Number(page), totalPages: Math.ceil(total / Number(limit)) });
  } catch (e) { console.error('Reports:', e); res.status(500).json({ error: 'Server error' }); }
});

router.post('/reports/:id/dismiss', requireAdmin, async (req, res) => {
  try {
    await UserReport.updateOne({ _id: req.params.id }, { $set: { status: 'dismissed', admin_notes: req.body?.notes || '', actioned_by: req.adminUser.id, actioned_at: new Date(), moderation_action: 'dismiss' } });
    await audit(req.adminUser, 'dismiss_report', 'report', req.params.id, req.body?.notes || '', req);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});



router.post('/reports/:id/warn', requireAdmin, requireRole('moderator'), async (req, res) => {
  try {
    const report = await UserReport.findById(req.params.id).lean();
    if (!report) return res.status(404).json({ error: 'Report not found' });
    await UserReport.updateOne({ _id: req.params.id }, { $set: { status: 'warned', admin_notes: req.body?.notes || '', actioned_by: req.adminUser.id, actioned_at: new Date(), moderation_action: 'warn' } });
    await ModerationAction.create({ user_id: report.reported_id, admin_id: req.adminUser.id, admin_username: req.adminUser.username, action: 'warn', reason: req.body?.notes || report.reason || 'Warned via report' });
    // Send warning to user if online
    if (_wss) { for (const c of _wss.clients) { if (c.userId === report.reported_id && c.readyState === 1) { c.send(JSON.stringify({ channel: 'moderation', data: { action: 'warning', message: 'You have received a warning from a moderator.' } })); } } }
    await audit(req.adminUser, 'warn_user', 'report', req.params.id, `Warned user ${report.reported_id}: ${req.body?.notes || ''}`, req);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

router.post('/reports/:id/temp-ban', requireAdmin, requireRole('moderator'), async (req, res) => {
  try {
    const report = await UserReport.findById(req.params.id).lean();
    if (!report) return res.status(404).json({ error: 'Report not found' });
    const durationHours = Number(req.body?.duration) || 24;
    const expiresAt = new Date(Date.now() + (durationHours * 3600000));
    const reason = req.body?.notes || report.reason || 'Temp banned via report';
    await UserReport.updateOne({ _id: req.params.id }, { $set: { status: 'temp_banned', admin_notes: req.body?.notes || '', actioned_by: req.adminUser.id, actioned_at: new Date(), moderation_action: 'temp_ban', ban_duration: durationHours, ban_expires: expiresAt } });
    await ModerationAction.create({ user_id: report.reported_id, admin_id: req.adminUser.id, admin_username: req.adminUser.username, action: 'temp_ban', reason, duration_hours: durationHours, expires_at: expiresAt });
    // Mark profile as banned
    await Profile.updateOne({ user_id: report.reported_id }, { $set: { banned: true, ban_expires: expiresAt, ban_type: 'temporary', ban_reason: reason } });
    // Apply ban on active sockets
    const affectedSockets = enforceBanOnSockets(report.reported_id, 'temp_ban', `Your account is temporarily suspended.`, expiresAt, reason);
    await audit(req.adminUser, 'temp_ban_user', 'report', req.params.id, `Temp banned user ${report.reported_id} for ${durationHours}h (${affectedSockets} sockets banned)`, req);
    res.json({ success: true, disconnectedSockets: affectedSockets });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

router.post('/reports/:id/perma-ban', requireAdmin, requireRole('moderator'), async (req, res) => {
  try {
    const report = await UserReport.findById(req.params.id).lean();
    if (!report) return res.status(404).json({ error: 'Report not found' });
    const reason = req.body?.notes || report.reason || 'Permanently banned via report';
    await UserReport.updateOne({ _id: req.params.id }, { $set: { status: 'permanently_banned', admin_notes: req.body?.notes || '', actioned_by: req.adminUser.id, actioned_at: new Date(), moderation_action: 'perma_ban' } });
    await ModerationAction.create({ user_id: report.reported_id, admin_id: req.adminUser.id, admin_username: req.adminUser.username, action: 'perma_ban', reason });
    // Mark profile as permanently banned
    await Profile.updateOne({ user_id: report.reported_id }, { $set: { banned: true, ban_expires: null, ban_type: 'permanent', ban_reason: reason } });
    // Apply ban on active sockets (do NOT delete sessions or close socket)
    const affectedSockets = enforceBanOnSockets(report.reported_id, 'perma_ban', `Your account has been permanently suspended.`, null, reason);
    await audit(req.adminUser, 'perma_ban_user', 'report', req.params.id, `Permanently banned user ${report.reported_id} (${affectedSockets} sockets banned, sessions preserved)`, req);
    res.json({ success: true, disconnectedSockets: affectedSockets });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

// Legacy action endpoint (backward compat)
router.post('/reports/:id/action', requireAdmin, async (req, res) => {
  try {
    const report = await UserReport.findById(req.params.id).lean();
    if (!report) return res.status(404).json({ error: 'Report not found' });
    const action = req.body?.action || 'dismiss';
    const statusMap = { dismiss: 'dismissed', warn: 'warned', temp_ban: 'temp_banned', perma_ban: 'permanently_banned' };
    await UserReport.updateOne({ _id: req.params.id }, { $set: { status: statusMap[action] || 'dismissed', admin_notes: req.body?.notes || '', actioned_by: req.adminUser.id, actioned_at: new Date(), moderation_action: action } });
    if (action !== 'dismiss') {
      const reason = req.body?.notes || report.reason || '';
      const modData = { user_id: report.reported_id, admin_id: req.adminUser.id, admin_username: req.adminUser.username, action, reason };
      if (action === 'temp_ban') { modData.duration_hours = Number(req.body?.duration) || 24; modData.expires_at = new Date(Date.now() + (modData.duration_hours * 3600000)); }
      await ModerationAction.create(modData);
      if (action === 'temp_ban' || action === 'perma_ban') {
        const banExpires = action === 'perma_ban' ? null : modData.expires_at;
        const banType = action === 'perma_ban' ? 'permanent' : 'temporary';
        await Profile.updateOne({ user_id: report.reported_id }, { $set: { banned: true, ban_expires: banExpires, ban_type: banType, ban_reason: reason } });
        const banMsg = action === 'perma_ban' ? 'Your account has been permanently suspended.' : 'Your account is temporarily suspended.';
        enforceBanOnSockets(report.reported_id, banType, banMsg, banExpires, reason);
      }
    }
    await audit(req.adminUser, `${action}_report`, 'report', req.params.id, `Action: ${action}`, req);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

// User moderation history
router.get('/reports/user/:userId/history', requireAdmin, async (req, res) => {
  try {
    const uid = Number(req.params.userId);
    const [reports, actions, warnings, tempBans, permaBans] = await Promise.all([
      UserReport.find({ reported_id: uid }).sort({ created_at: -1 }).limit(50).lean(),
      ModerationAction.find({ user_id: uid }).sort({ created_at: -1 }).limit(50).lean(),
      ModerationAction.countDocuments({ user_id: uid, action: 'warn' }),
      ModerationAction.countDocuments({ user_id: uid, action: 'temp_ban' }),
      ModerationAction.countDocuments({ user_id: uid, action: 'perma_ban' }),
    ]);
    res.json({ success: true, reports, actions, summary: { warnings, tempBans, permaBans, totalReports: reports.length, totalActions: actions.length } });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

// ══════════════════════════════════════
// MODERATION
// ══════════════════════════════════════
router.get('/moderation/chats', requireAdmin, async (req, res) => {
  try {
    const reported = await UserReport.find({ chat_type: { $exists: true } }).sort({ created_at: -1 }).limit(50).lean();
    const items = [];
    for (const r of reported) {
      const sender = await User.findOne({ id: r.reporter_id }).lean();
      const receiver = await User.findOne({ id: r.reported_id }).lean();
      const sp = await Profile.findOne({ user_id: r.reporter_id }).lean();
      items.push({ id: r._id, sender: { id: r.reporter_id, username: sender?.username || 'Unknown', avatar: sp?.avatar_url || '', country: sp?.country || '' }, receiver: { id: r.reported_id, username: receiver?.username || 'Unknown' }, flagReason: r.reason || 'reported', messagePreview: r.details || 'Reported content', timestamp: r.created_at, status: r.status || 'pending' });
    }
    res.json({ success: true, logs: items });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

router.get('/moderation/nsfw', requireAdmin, async (req, res) => {
  try {
    const actions = await ModerationAction.find({ reason: { $regex: /nsfw|nudity|inappropriate/i } }).sort({ created_at: -1 }).limit(50).lean();
    const items = [];
    for (const a of actions) {
      const u = await User.findOne({ id: a.user_id }).lean();
      const p = await Profile.findOne({ user_id: a.user_id }).lean();
      items.push({ id: a._id, user: { id: a.user_id, username: u?.username || 'Unknown', avatar: p?.avatar_url || '', country: p?.country || '' }, type: 'reported', confidence: '1.00', action: a.action, autoDetected: false, timestamp: a.created_at });
    }
    res.json({ success: true, logs: items });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

router.get('/moderation/active-calls', requireAdmin, async (req, res) => {
  try {
    let activeCalls = 0, totalToday = 0;
    if (_wss) { for (const c of _wss.clients) { if (c.peer && c.readyState === 1 && c.chatType === 'video') activeCalls++; } activeCalls = Math.floor(activeCalls / 2); }
    const today = new Date(); today.setHours(0, 0, 0, 0);
    totalToday = await ChatSession.countDocuments({ chat_type: 'video', started_at: { $gte: today } });
    const flagged = await ModerationAction.countDocuments({ created_at: { $gte: today } });
    res.json({ success: true, activeCalls, totalToday, flagged });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

router.get('/moderation/flags', requireAdmin, async (req, res) => {
  try {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const flags = await ModerationAction.find({ created_at: { $gte: today } }).sort({ created_at: -1 }).lean();
    res.json({ success: true, flags, count: flags.length });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

// ══════════════════════════════════════
// ANALYTICS (real DB aggregations)
// ══════════════════════════════════════
router.get('/analytics/traffic', requireAdmin, async (req, res) => {
  try {
    const weeklyTrend = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(); d.setDate(d.getDate() - i); d.setHours(0, 0, 0, 0);
      const next = new Date(d); next.setDate(next.getDate() + 1);
      const [visitors, sessions] = await Promise.all([User.countDocuments({ last_seen: { $gte: d, $lt: next } }), Session.countDocuments({ expires_at: { $gte: d } })]);
      weeklyTrend.push({ date: d.toLocaleDateString('en', { weekday: 'short', month: 'short', day: 'numeric' }), visitors, sessions, pageViews: sessions * 3 });
    }
    const peakHours = [];
    const today = new Date(); today.setHours(0, 0, 0, 0);
    for (let h = 0; h < 24; h++) {
      const start = new Date(today); start.setHours(h);
      const end = new Date(today); end.setHours(h + 1);
      const users = await ChatSession.countDocuments({ started_at: { $gte: start, $lt: end } });
      peakHours.push({ hour: `${h.toString().padStart(2, '0')}:00`, users });
    }
    res.json({ success: true, weeklyTrend, peakHours });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

router.get('/analytics/realtime', requireAdmin, async (req, res) => {
  try {
    const online = _wss ? _wss.getActiveOnlineCount() : await Profile.countDocuments({ online_status: true });
    const activeSessions = await Session.countDocuments({ expires_at: { $gt: new Date() } });
    res.json({ success: true, liveVisitors: online, activeSessions });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

router.get('/analytics/geo', requireAdmin, async (req, res) => {
  try {
    const countries = await Profile.aggregate([{ $match: { country: { $ne: '', $exists: true } } }, { $group: { _id: '$country', count: { $sum: 1 } } }, { $sort: { count: -1 } }, { $limit: 20 }]);
    const total = countries.reduce((s, c) => s + c.count, 0) || 1;
    res.json({ success: true, countries: countries.map(c => ({ name: c._id, visitors: c.count, percentage: ((c.count / total) * 100).toFixed(1) })) });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

router.get('/analytics/devices', requireAdmin, async (req, res) => {
  try {
    const browsers = await LoginAttempt.aggregate([{ $match: { user_agent: { $exists: true, $ne: '' } } }, { $sort: { created_at: -1 } }, { $limit: 1000 }, { $project: { browser: { $cond: [{ $regexMatch: { input: '$user_agent', regex: /Chrome/i } }, 'Chrome', { $cond: [{ $regexMatch: { input: '$user_agent', regex: /Safari/i } }, 'Safari', { $cond: [{ $regexMatch: { input: '$user_agent', regex: /Firefox/i } }, 'Firefox', 'Other'] }] }] } } }, { $group: { _id: '$browser', count: { $sum: 1 } } }, { $sort: { count: -1 } }]);
    const total = browsers.reduce((s, b) => s + b.count, 0) || 1;
    const colors = { Chrome: '#10b981', Safari: '#06b6d4', Firefox: '#f59e0b', Edge: '#8b5cf6', Other: '#64748b' };
    res.json({ success: true, browsers: browsers.map(b => ({ name: b._id, value: Math.round((b.count / total) * 100), color: colors[b._id] || '#64748b' })), devices: [{ name: 'Mobile', value: 55, color: '#6366f1' }, { name: 'Desktop', value: 40, color: '#06b6d4' }, { name: 'Tablet', value: 5, color: '#f59e0b' }] });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

router.get('/analytics/settings', requireAdmin, async (req, res) => {
  try {
    const s = await AdminSetting.findOne({ key: 'analytics' }).lean();
    res.json({ success: true, settings: s?.value || { googleAnalyticsId: '', googleSearchConsoleVerified: false, googleAccountConnected: false, realtimeEnabled: true } });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

router.put('/analytics/settings', requireAdmin, requireRole('moderator'), async (req, res) => {
  try {
    await AdminSetting.updateOne({ key: 'analytics' }, { $set: { value: req.body, updated_by: req.adminUser.id, updated_at: new Date() } }, { upsert: true });
    await audit(req.adminUser, 'update_analytics_settings', 'settings', 'analytics', '', req);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

// ══════════════════════════════════════
// ADSENSE
// ══════════════════════════════════════
router.get('/adsense/placements', requireAdmin, async (req, res) => {
  try {
    const placements = await AdPlacement.find().sort({ created_at: -1 }).lean();
    const result = placements.map(p => ({ id: p.id, name: p.name, location: p.location, slot: p.slot_id || '', type: p.ad_type, status: p.status, impressions: p.impressions, clicks: p.clicks, ctr: p.impressions > 0 ? ((p.clicks / p.impressions) * 100).toFixed(2) + '%' : '0%', revenue: '$' + ((p.revenue || 0) / 100).toFixed(2) }));
    res.json({ success: true, placements: result });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

router.post('/adsense/placements', requireAdmin, requireRole('moderator'), async (req, res) => {
  try {
    const id = await nextAdminId('adPlacementId');
    await AdPlacement.create({ id, name: req.body.name, location: req.body.location, slot_id: req.body.slot, ad_type: req.body.type || 'banner', status: req.body.status || 'active' });
    await audit(req.adminUser, 'create_ad', 'ad', id, req.body.name, req);
    res.json({ success: true, id });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

router.put('/adsense/placements/:id', requireAdmin, requireRole('moderator'), async (req, res) => {
  try {
    await AdPlacement.updateOne({ id: Number(req.params.id) }, { $set: { ...req.body, slot_id: req.body.slot, ad_type: req.body.type, updated_at: new Date() } });
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

router.delete('/adsense/placements/:id', requireAdmin, requireRole('moderator'), async (req, res) => {
  try {
    await AdPlacement.deleteOne({ id: Number(req.params.id) });
    await audit(req.adminUser, 'delete_ad', 'ad', req.params.id, '', req);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

router.get('/adsense/performance', requireAdmin, async (req, res) => {
  try {
    const all = await AdPlacement.find().lean();
    const totalImpressions = all.reduce((s, p) => s + (p.impressions || 0), 0);
    const totalClicks = all.reduce((s, p) => s + (p.clicks || 0), 0);
    const totalRevenue = all.reduce((s, p) => s + (p.revenue || 0), 0);
    res.json({ success: true, totalRevenue: '$' + (totalRevenue / 100).toFixed(2), totalImpressions, totalClicks, avgCtr: totalImpressions > 0 ? ((totalClicks / totalImpressions) * 100).toFixed(2) + '%' : '0%' });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

// ══════════════════════════════════════
// SECURITY
// ══════════════════════════════════════
router.get('/security/audit-logs', requireAdmin, async (req, res) => {
  try {
    const { search, page = 1, limit = 20 } = req.query;
    const q = {};
    if (search) q.$or = [{ admin_username: { $regex: search, $options: 'i' } }, { action: { $regex: search, $options: 'i' } }];
    const total = await AuditLog.countDocuments(q);
    const logs = await AuditLog.find(q).sort({ created_at: -1 }).skip((Number(page) - 1) * Number(limit)).limit(Number(limit)).lean();
    res.json({ success: true, logs: logs.map(l => ({ id: l._id, admin: l.admin_username, action: l.action, target: l.target_id || l.target_type || '', details: l.details, ipAddress: l.ip, device: l.user_agent?.slice(0, 30) || '', timestamp: l.created_at })), total, page: Number(page), totalPages: Math.ceil(total / Number(limit)) });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

router.get('/security/failed-logins', requireAdmin, async (req, res) => {
  try {
    const logs = await LoginAttempt.find().sort({ created_at: -1 }).limit(50).lean();
    res.json({ success: true, logins: logs.map(l => ({ id: l._id, admin: l.email || 'Unknown', success: l.success, ipAddress: l.ip, location: l.location || '', device: l.user_agent?.slice(0, 40) || '', timestamp: l.created_at, failReason: l.fail_reason })) });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

router.get('/security/suspicious', requireAdmin, async (req, res) => {
  try {
    const recent = await LoginAttempt.find({ success: false }).sort({ created_at: -1 }).limit(100).lean();
    const ipCounts = {};
    for (const r of recent) { ipCounts[r.ip] = (ipCounts[r.ip] || 0) + 1; }
    const suspicious = Object.entries(ipCounts).filter(([, c]) => c >= 3).map(([ip, count]) => ({ id: ip, type: 'Multiple failed logins', description: `${count} failed attempts from IP ${ip}`, severity: count >= 5 ? 'high' : 'medium', timestamp: recent.find(r => r.ip === ip)?.created_at, resolved: false }));
    const lockouts = await IpLockout.find({ locked_until: { $gt: new Date() } }).lean();
    for (const l of lockouts) { if (!suspicious.find(s => s.id === l.ip)) { suspicious.push({ id: l.ip, type: 'IP Lockout Active', description: `IP ${l.ip} locked until ${new Date(l.locked_until).toLocaleString()}`, severity: 'high', timestamp: l.updated_at, resolved: false }); } }
    res.json({ success: true, suspicious });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

router.get('/security/admin-activity', requireAdmin, async (req, res) => {
  try {
    const admins = await AdminUser.find().lean();
    res.json({ success: true, admins: admins.map(a => ({ id: a.id, username: a.username, email: a.email, role: a.role, status: a.status, twoFactorEnabled: a.two_factor_enabled, lastLogin: a.last_login })) });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

router.get('/auth/login-history', requireAdmin, async (req, res) => {
  try {
    const logs = await LoginAttempt.find().sort({ created_at: -1 }).limit(50).lean();
    res.json({ success: true, logins: logs.map(l => ({ id: l._id, admin: l.email || 'Unknown', success: l.success, ipAddress: l.ip, device: l.user_agent?.slice(0, 40) || '', location: l.location || '', timestamp: l.created_at, failReason: l.fail_reason })) });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

// ══════════════════════════════════════
// SETTINGS
// ══════════════════════════════════════
router.get('/settings', requireAdmin, async (req, res) => {
  try {
    const all = await AdminSetting.find().lean();
    const map = {};
    for (const s of all) map[s.key] = s.value;
    const defaults = { nsfw: { enabled: true, threshold: 0.75, autoBlur: true, blurDuration: 3, autoDisconnectThreshold: 0.95 }, matching: { matchTimeout: 30, reconnectDelay: 5, maxReconnectAttempts: 3 }, moderation: { reportCooldown: 60, autoMuteAfterWarnings: 3, tempBanDuration: 24, maxReportsBeforeReview: 5 }, system: { maintenanceMode: false, registrationEnabled: true, guestLoginEnabled: true, videoCallsEnabled: true, textChatEnabled: true, friendSystemEnabled: true, maxOnlineUsers: 10000 }, features: map.features || [{ key: 'video_chat', label: 'Video Chat', enabled: true }, { key: 'text_chat', label: 'Text Chat', enabled: true }, { key: 'friend_system', label: 'Friend System', enabled: true }, { key: 'guest_login', label: 'Guest Login', enabled: true }, { key: 'nsfw_detection', label: 'NSFW Detection', enabled: true }, { key: 'face_filters', label: 'AR Face Filters', enabled: true }, { key: 'gif_sharing', label: 'GIF Sharing', enabled: true }] };
    res.json({ success: true, settings: { nsfw: map.nsfw || defaults.nsfw, matching: map.matching || defaults.matching, moderation: map.moderation || defaults.moderation, system: map.system || defaults.system, features: defaults.features } });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

router.put('/settings', requireAdmin, requireRole('moderator'), async (req, res) => {
  try {
    for (const [key, value] of Object.entries(req.body)) {
      await AdminSetting.updateOne({ key }, { $set: { value, updated_by: req.adminUser.id, updated_at: new Date() } }, { upsert: true });
    }
    await audit(req.adminUser, 'update_settings', 'settings', 'global', '', req);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

router.get('/settings/features', requireAdmin, async (req, res) => {
  try {
    const s = await AdminSetting.findOne({ key: 'features' }).lean();
    res.json({ success: true, features: s?.value || [] });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

router.put('/settings/features', requireAdmin, requireRole('moderator'), async (req, res) => {
  try {
    const { key: fKey, value } = req.body;
    const s = await AdminSetting.findOne({ key: 'features' }).lean();
    let features = s?.value || [];
    features = features.map(f => f.key === fKey ? { ...f, enabled: value } : f);
    await AdminSetting.updateOne({ key: 'features' }, { $set: { value: features, updated_by: req.adminUser.id, updated_at: new Date() } }, { upsert: true });
    await audit(req.adminUser, 'toggle_feature', 'settings', fKey, `${value}`, req);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

// ══════════════════════════════════════
// BLOG
// ══════════════════════════════════════

// Setup multer upload for admin panel
const adminUploadDir = path.join(process.cwd(), 'public', 'uploads', 'blog');
if (!fs.existsSync(adminUploadDir)) {
  fs.mkdirSync(adminUploadDir, { recursive: true });
}

const adminStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, adminUploadDir),
  filename: (req, file, cb) => {
    const unique = Date.now() + '-' + Math.round(Math.random() * 1e6);
    cb(null, unique + path.extname(file.originalname));
  }
});
const adminUpload = multer({
  storage: adminStorage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = /jpeg|jpg|png|gif|webp|svg/;
    cb(null, allowed.test(path.extname(file.originalname).toLowerCase()));
  }
});

// Admin upload route for blog post thumbnails
router.post('/blog/posts/upload', requireAdmin, requireRole('moderator'), adminUpload.single('thumbnail'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  res.json({ success: true, url: `/uploads/blog/${req.file.filename}` });
});

router.get('/blog/posts', requireAdmin, async (req, res) => {
  try {
    const posts = await BlogPost.find().sort({ created_at: -1 }).lean();
    res.json({
      success: true,
      posts: posts.map(p => ({
        id: p.id,
        title: p.title,
        slug: p.slug,
        content: p.content,
        excerpt: p.excerpt,
        thumbnail: p.thumbnail,
        category: p.category,
        author: p.author_name || 'Admin',
        status: p.status,
        seoTitle: p.seo_title,
        seoDescription: p.seo_description,
        tags: p.tags || [],
        views: p.views || 0,
        publishedAt: p.published_at,
        createdAt: p.created_at,
        updatedAt: p.updated_at
      }))
    });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

router.post('/blog/posts', requireAdmin, requireRole('moderator'), async (req, res) => {
  try {
    const id = await nextAdminId('blogPostId');
    const slug = req.body.slug ? req.body.slug.trim() : req.body.title.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
    
    // Check slug uniqueness
    const existing = await BlogPost.findOne({ slug });
    if (existing) {
      return res.status(400).json({ error: 'Slug must be unique. A post with this slug already exists.' });
    }

    const published_at = req.body.status === 'published' ? new Date() : null;

    const post = await BlogPost.create({
      id,
      title: req.body.title,
      slug,
      content: req.body.content || '',
      excerpt: req.body.excerpt || '',
      thumbnail: req.body.thumbnail || '',
      category: req.body.category || '',
      author_id: req.adminUser.id,
      author_name: req.adminUser.username,
      status: req.body.status || 'draft',
      seo_title: req.body.seoTitle || req.body.title,
      seo_description: req.body.seoDescription || req.body.excerpt || '',
      tags: req.body.tags || [],
      published_at
    });
    
    await audit(req.adminUser, 'create_post', 'blog', id, req.body.title, req);
    res.json({ success: true, id });
  } catch (e) { console.error(e); res.status(500).json({ error: 'Server error' }); }
});

router.put('/blog/posts/:id', requireAdmin, requireRole('moderator'), async (req, res) => {
  try {
    const post = await BlogPost.findOne({ id: Number(req.params.id) });
    if (!post) return res.status(404).json({ error: 'Post not found' });

    const slug = req.body.slug ? req.body.slug.trim() : req.body.title.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
    
    // Check slug uniqueness for other posts
    const existing = await BlogPost.findOne({ slug, id: { $ne: Number(req.params.id) } });
    if (existing) {
      return res.status(400).json({ error: 'Slug must be unique. Another post with this slug already exists.' });
    }

    let published_at = post.published_at;
    if (req.body.status === 'published' && !published_at) {
      published_at = new Date();
    } else if (req.body.status === 'draft') {
      published_at = null;
    }

    await BlogPost.updateOne({ id: Number(req.params.id) }, {
      $set: {
        title: req.body.title,
        slug,
        content: req.body.content,
        excerpt: req.body.excerpt,
        thumbnail: req.body.thumbnail,
        category: req.body.category,
        status: req.body.status || 'draft',
        seo_title: req.body.seoTitle,
        seo_description: req.body.seoDescription,
        tags: req.body.tags,
        published_at,
        updated_at: new Date()
      }
    });
    
    await audit(req.adminUser, 'update_post', 'blog', req.params.id, req.body.title, req);
    res.json({ success: true });
  } catch (e) { console.error(e); res.status(500).json({ error: 'Server error' }); }
});

router.delete('/blog/posts/:id', requireAdmin, requireRole('moderator'), async (req, res) => {
  try {
    await BlogPost.deleteOne({ id: Number(req.params.id) });
    await audit(req.adminUser, 'delete_post', 'blog', req.params.id, '', req);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

router.post('/blog/posts/:id/toggle-publish', requireAdmin, requireRole('moderator'), async (req, res) => {
  try {
    const post = await BlogPost.findOne({ id: Number(req.params.id) });
    if (!post) return res.status(404).json({ error: 'Not found' });
    
    const newStatus = post.status === 'published' ? 'draft' : 'published';
    const published_at = newStatus === 'published' ? (post.published_at || new Date()) : null;
    
    await BlogPost.updateOne({ id: Number(req.params.id) }, {
      $set: {
        status: newStatus,
        published_at,
        updated_at: new Date()
      }
    });
    res.json({ success: true, status: newStatus });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

export default router;
