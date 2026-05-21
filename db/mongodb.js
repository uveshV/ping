import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { User, Profile, Session, ChatSession, Message, BlockedUser, UserReport, MatchingPref, LoveScore, UserLove, FriendRequest, Friend, PrivateMessage, Notification, Feedback, Counter } from './schemas.js';

async function nextId(name) {
  const c = await Counter.findByIdAndUpdate(name, { $inc: { seq: 1 } }, { upsert: true, new: true });
  return c.seq;
}

class MongoDB {
  constructor() { this.initialized = false; this.initPromise = null; }

  async init() {
    if (this.initPromise) return this.initPromise;
    this.initPromise = (async () => {
      const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/pingchat';
      await mongoose.connect(uri);
      console.log('MongoDB connected:', uri);
      this.initialized = true;
    })();
    return this.initPromise;
  }
  async ensureInitialized() { if (!this.initialized) await this.init(); }

  // ═══ User ═══
  async createUser({ email, username, password, googleId, isGuest = false, guestId = null }) {
    await this.ensureInitialized();
    let password_hash = null;
    if (password) { const salt = await bcrypt.genSalt(10); password_hash = await bcrypt.hash(password, salt); }
    const id = await nextId('userId');
    const doc = { id, username, password_hash, is_guest: isGuest };
    if (email) doc.email = email;
    if (googleId) doc.google_id = googleId;
    if (guestId) doc.guest_id = guestId;
    await User.create(doc);
    await Profile.create({ user_id: id, interests: '' });
    return id;
  }

  async getUserByEmail(email) { await this.ensureInitialized(); return await User.findOne({ email }).lean(); }
  async getUserByGoogleId(gid) { await this.ensureInitialized(); return await User.findOne({ google_id: gid }).lean(); }
  async getUserByGuestId(gid) { await this.ensureInitialized(); return await User.findOne({ guest_id: gid }).lean(); }
  async getUserById(id) { await this.ensureInitialized(); return await User.findOne({ id: Number(id) }).lean(); }

  async linkGoogleId(userId, googleId) {
    await this.ensureInitialized();
    await User.updateOne({ id: Number(userId) }, { $set: { google_id: googleId } });
  }

  async verifyPassword(email, password) {
    const user = await this.getUserByEmail(email);
    if (!user || !user.password_hash) return false;
    return await bcrypt.compare(password, user.password_hash);
  }

  // ═══ Profile ═══
  async updateProfile(userId, { bio, interests, avatarUrl, gender, country, city, birthDate, age, onboardingCompleted, username }) {
    await this.ensureInitialized();
    const cur = await this.getProfile(userId);
    const upd = {
      bio: bio ?? cur?.bio ?? '', interests: interests ?? cur?.interests ?? '',
      avatar_url: avatarUrl ?? cur?.avatar_url ?? '', gender: gender ?? cur?.gender ?? 'everyone',
      country: country ?? cur?.country ?? 'any', city: city ?? cur?.city ?? '',
      birth_date: birthDate ?? cur?.birth_date ?? null, age: age ?? cur?.age ?? null,
      onboarding_completed: onboardingCompleted ?? cur?.onboarding_completed ?? false
    };
    await Profile.updateOne({ user_id: Number(userId) }, { $set: upd }, { upsert: true });
    if (username) await User.updateOne({ id: Number(userId) }, { $set: { username } });
  }

  async getProfile(userId) {
    await this.ensureInitialized();
    const u = await User.findOne({ id: Number(userId) }).lean();
    if (!u) return null;
    const p = await Profile.findOne({ user_id: Number(userId) }).lean() || {};
    const ls = await LoveScore.findOne({ user_id: Number(userId) }).lean();
    return { ...u, ...p, love_count: ls?.count || 0 };
  }

  async saveOnboarding(userId, { username, gender, country, city, birthDate, age, avatarUrl }) {
    await this.updateProfile(userId, { username, gender, country, city, birthDate, age, avatarUrl, onboardingCompleted: true });
  }

  async getPublicUserProfile(userId, viewerId = null) {
    const p = await this.getProfile(userId);
    if (!p) return null;
    let lovedByViewer = false;
    if (viewerId && viewerId !== userId) {
      lovedByViewer = !!(await UserLove.findOne({ lover_id: Number(viewerId), loved_id: Number(userId) }).lean());
    }
    return {
      id: p.id, username: p.username, gender: p.gender, country: p.country, city: p.city,
      avatarUrl: p.avatar_url, loveCount: p.love_count || 0, lovedByViewer
    };
  }

  async toggleLove(loverId, lovedId) {
    await this.ensureInitialized();
    if (!loverId || !lovedId || loverId === lovedId) {
      const r = await LoveScore.findOne({ user_id: Number(lovedId) }).lean();
      return { count: r?.count || 0, loved: false };
    }
    const ex = await UserLove.findOne({ lover_id: Number(loverId), loved_id: Number(lovedId) });
    if (ex) {
      await UserLove.deleteOne({ _id: ex._id });
      await LoveScore.updateOne({ user_id: Number(lovedId) }, { $inc: { count: -1 }, $set: { updated_at: new Date() } });
      await LoveScore.updateOne({ user_id: Number(lovedId) }, { $max: { count: 0 } });
    } else {
      await UserLove.create({ lover_id: Number(loverId), loved_id: Number(lovedId) });
      await LoveScore.updateOne({ user_id: Number(lovedId) }, { $inc: { count: 1 }, $set: { updated_at: new Date() } }, { upsert: true });
    }
    const r = await LoveScore.findOne({ user_id: Number(lovedId) }).lean();
    return { count: r?.count || 0, loved: !ex };
  }

  async getUsersWithStatus(limit = 200) {
    await this.ensureInitialized();
    const users = await User.find().sort({ last_seen: -1 }).limit(limit).lean();
    const profiles = await Profile.find({ user_id: { $in: users.map(u => u.id) } }).lean();
    const pMap = new Map(profiles.map(p => [p.user_id, p]));
    return users.map(u => { const p = pMap.get(u.id) || {}; return { id: u.id, username: u.username, is_guest: u.is_guest, last_seen: u.last_seen, online_status: p.online_status, country: p.country, gender: p.gender }; });
  }

  async setOnlineStatus(userId, status) {
    await this.ensureInitialized();
    await Profile.updateOne({ user_id: Number(userId) }, { $set: { online_status: !!status } });
    await User.updateOne({ id: Number(userId) }, { $set: { last_seen: new Date() } });
  }

  // ═══ Session ═══
  async createSession(sessionId, userId, expiresAt) {
    await this.ensureInitialized();
    await Session.create({ session_id: sessionId, user_id: Number(userId), expires_at: new Date(expiresAt) });
  }
  async getSession(sessionId) {
    await this.ensureInitialized();
    return await Session.findOne({ session_id: sessionId, expires_at: { $gt: new Date() } }).lean();
  }
  async deleteSession(sessionId) {
    await this.ensureInitialized();
    await Session.deleteOne({ session_id: sessionId });
  }

  // ═══ Matching Preferences ═══
  async saveMatchingPreferences(sessionId, userId, { gender = 'everyone', country = 'any', interests = '' } = {}) {
    await this.ensureInitialized();
    await MatchingPref.updateOne({ session_id: sessionId }, { $set: { user_id: Number(userId), gender, country, interests, updated_at: new Date() } }, { upsert: true });
  }
  async getMatchingPreferences(sessionId) {
    await this.ensureInitialized();
    return await MatchingPref.findOne({ session_id: sessionId }).lean();
  }

  // ═══ Chat Sessions ═══
  async createChatSession(u1, u2, chatType = 'text') {
    await this.ensureInitialized();
    const id = await nextId('chatSessionId');
    await ChatSession.create({ id, user1_id: Number(u1), user2_id: Number(u2), chat_type: chatType });
    return id;
  }
  async addMessage(sessionId, senderId, content, messageType = 'text') {
    await this.ensureInitialized();
    const payload = typeof content === 'string' ? content : JSON.stringify(content);
    await Message.create({ session_id: Number(sessionId), sender_id: Number(senderId), content: payload });
  }
  async endChatSession(sessionId) {
    await this.ensureInitialized();
    await ChatSession.updateOne({ id: Number(sessionId) }, { $set: { ended_at: new Date() } });
  }
  async getChatHistory(userId, limit = 50) {
    await this.ensureInitialized();
    const uid = Number(userId);
    const sessions = await ChatSession.find({ $or: [{ user1_id: uid }, { user2_id: uid }] }).sort({ started_at: -1 }).limit(limit).lean();
    const result = [];
    for (const cs of sessions) {
      const otherId = cs.user1_id === uid ? cs.user2_id : cs.user1_id;
      const u = await User.findOne({ id: otherId }).lean();
      const lastMsg = await Message.findOne({ session_id: cs.id }).sort({ sent_at: -1 }).lean();
      result.push({
        session_id: cs.id, chat_type: cs.chat_type, started_at: cs.started_at, ended_at: cs.ended_at,
        other_user_id: otherId, other_username: u?.username, is_guest: u?.is_guest, guest_id: u?.guest_id,
        last_message: lastMsg?.content, last_message_time: lastMsg?.sent_at
      });
    }
    return result;
  }
  async getMessages(sessionId, limit = 100) {
    await this.ensureInitialized();
    const msgs = await Message.find({ session_id: Number(sessionId) }).sort({ sent_at: 1 }).limit(limit).lean();
    const result = [];
    for (const m of msgs) {
      const u = await User.findOne({ id: m.sender_id }).lean();
      result.push({ ...m, username: u?.username, is_guest: u?.is_guest, guest_id: u?.guest_id });
    }
    return result;
  }

  // ═══ Block ═══
  async blockUser(blockerId, blockedId) {
    await this.ensureInitialized();
    if (blockerId === blockedId) return;
    await BlockedUser.updateOne({ blocker_id: Number(blockerId), blocked_id: Number(blockedId) }, { $setOnInsert: { created_at: new Date() } }, { upsert: true });
  }
  async unblockUser(blockerId, blockedId) {
    await this.ensureInitialized();
    await BlockedUser.deleteOne({ blocker_id: Number(blockerId), blocked_id: Number(blockedId) });
  }
  async getBlockedUsers(blockerId) {
    await this.ensureInitialized();
    const blocks = await BlockedUser.find({ blocker_id: Number(blockerId) }).sort({ created_at: -1 }).lean();
    const result = [];
    for (const b of blocks) {
      const u = await User.findOne({ id: b.blocked_id }).lean();
      result.push({ id: b.blocked_id, blocked_user_id: b.blocked_id, username: u?.username, is_guest: u?.is_guest, guest_id: u?.guest_id, created_at: b.created_at });
    }
    return result;
  }
  async isBlockedEitherWay(a, b) {
    await this.ensureInitialized();
    const r = await BlockedUser.findOne({ $or: [{ blocker_id: Number(a), blocked_id: Number(b) }, { blocker_id: Number(b), blocked_id: Number(a) }] }).lean();
    return !!r;
  }

  // ═══ Reports / Feedback ═══
  async reportUser(reporterId, reportedId, reason, details = '') {
    await this.ensureInitialized();
    await UserReport.create({ reporter_id: Number(reporterId), reported_id: Number(reportedId), reason: reason || 'other', details: details || '' });
  }
  async insertFeedback(feedback, userId = null) {
    await this.ensureInitialized();
    await Feedback.create({ user_id: userId ? Number(userId) : null, feedback });
  }

  async generateGuestId() {
    await this.ensureInitialized();
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let gid; let exists = true;
    while (exists) {
      gid = 'guest_'; for (let i = 0; i < 12; i++)gid += chars.charAt(Math.floor(Math.random() * chars.length));
      exists = !!(await User.findOne({ guest_id: gid }).lean());
    }
    return gid;
  }

  // ═══ Friends ═══
  async sendFriendRequest(senderId, receiverId) {
    await this.ensureInitialized();
    if (!senderId || !receiverId || senderId === receiverId) return { success: false, error: 'Invalid request' };
    if (await Friend.findOne({ user_id: Number(senderId), friend_id: Number(receiverId) }).lean()) return { success: false, error: 'Already friends' };
    if (await FriendRequest.findOne({ $or: [{ sender_id: Number(senderId), receiver_id: Number(receiverId) }, { sender_id: Number(receiverId), receiver_id: Number(senderId) }], status: 'pending' }).lean()) return { success: false, error: 'Request already pending' };
    if (await this.isBlockedEitherWay(senderId, receiverId)) return { success: false, error: 'Cannot send request' };
    const id = await nextId('friendRequestId');
    await FriendRequest.create({ id, sender_id: Number(senderId), receiver_id: Number(receiverId) });
    return { success: true, requestId: id };
  }
  async getFriendRequests(userId, limit = 50) {
    await this.ensureInitialized();
    const reqs = await FriendRequest.find({ receiver_id: Number(userId), status: 'pending' }).sort({ created_at: -1 }).limit(limit).lean();
    const result = [];
    for (const r of reqs) {
      const u = await User.findOne({ id: r.sender_id }).lean();
      const p = await Profile.findOne({ user_id: r.sender_id }).lean() || {};
      result.push({
        id: r.id, sender_id: r.sender_id, status: r.status, created_at: r.created_at,
        username: u?.username, is_guest: u?.is_guest, avatar_url: p.avatar_url, gender: p.gender, country: p.country, online_status: p.online_status
      });
    }
    return result;
  }
  async getSentFriendRequests(userId, limit = 50) {
    await this.ensureInitialized();
    const reqs = await FriendRequest.find({ sender_id: Number(userId), status: 'pending' }).sort({ created_at: -1 }).limit(limit).lean();
    const result = [];
    for (const r of reqs) {
      const u = await User.findOne({ id: r.receiver_id }).lean();
      const p = await Profile.findOne({ user_id: r.receiver_id }).lean() || {};
      result.push({
        id: r.id, receiver_id: r.receiver_id, status: r.status, created_at: r.created_at,
        username: u?.username, is_guest: u?.is_guest, avatar_url: p.avatar_url, gender: p.gender, country: p.country, online_status: p.online_status
      });
    }
    return result;
  }
  async acceptFriendRequest(requestId, userId) {
    await this.ensureInitialized();
    const req = await FriendRequest.findOne({ id: Number(requestId), receiver_id: Number(userId), status: 'pending' }).lean();
    if (!req) return { success: false, error: 'Request not found' };
    await FriendRequest.updateOne({ _id: req._id }, { $set: { status: 'accepted', updated_at: new Date() } });
    await Friend.updateOne({ user_id: req.sender_id, friend_id: req.receiver_id }, { $setOnInsert: { created_at: new Date() } }, { upsert: true });
    await Friend.updateOne({ user_id: req.receiver_id, friend_id: req.sender_id }, { $setOnInsert: { created_at: new Date() } }, { upsert: true });
    return { success: true, senderId: req.sender_id, receiverId: req.receiver_id };
  }
  async rejectFriendRequest(requestId, userId) {
    await this.ensureInitialized();
    const req = await FriendRequest.findOne({ id: Number(requestId), receiver_id: Number(userId), status: 'pending' }).lean();
    if (!req) return { success: false, error: 'Request not found' };
    await FriendRequest.updateOne({ _id: req._id }, { $set: { status: 'rejected', updated_at: new Date() } });
    return { success: true };
  }
  async cancelFriendRequest(requestId, userId) {
    await this.ensureInitialized();
    const req = await FriendRequest.findOne({ id: Number(requestId), sender_id: Number(userId), status: 'pending' }).lean();
    if (!req) return { success: false, error: 'Request not found' };
    await FriendRequest.deleteOne({ _id: req._id });
    return { success: true };
  }
  async getFriends(userId, limit = 100) {
    await this.ensureInitialized();
    const friends = await Friend.find({ user_id: Number(userId) }).limit(limit).lean();
    const result = [];
    for (const f of friends) {
      const u = await User.findOne({ id: f.friend_id }).lean();
      const p = await Profile.findOne({ user_id: f.friend_id }).lean() || {};
      result.push({
        id: f._id, friend_id: f.friend_id, friends_since: f.created_at,
        username: u?.username, is_guest: u?.is_guest, last_seen: u?.last_seen,
        avatar_url: p.avatar_url, gender: p.gender, country: p.country, city: p.city, online_status: p.online_status, bio: p.bio
      });
    }
    return result.sort((a, b) => (b.online_status ? 1 : 0) - (a.online_status ? 1 : 0));
  }
  async removeFriend(userId, friendId) {
    await this.ensureInitialized();
    await Friend.deleteMany({ $or: [{ user_id: Number(userId), friend_id: Number(friendId) }, { user_id: Number(friendId), friend_id: Number(userId) }] });
    await FriendRequest.deleteMany({ $or: [{ sender_id: Number(userId), receiver_id: Number(friendId) }, { sender_id: Number(friendId), receiver_id: Number(userId) }] });
    return { success: true };
  }
  async areFriends(a, b) {
    await this.ensureInitialized();
    return !!(await Friend.findOne({ user_id: Number(a), friend_id: Number(b) }).lean());
  }
  async getFriendCount(userId) {
    await this.ensureInitialized();
    return await Friend.countDocuments({ user_id: Number(userId) });
  }
  async getPendingFriendRequestStatus(a, b) {
    await this.ensureInitialized();
    return await FriendRequest.findOne({ $or: [{ sender_id: Number(a), receiver_id: Number(b) }, { sender_id: Number(b), receiver_id: Number(a) }], status: 'pending' }).lean();
  }

  // ═══ Private Messages ═══
  async sendPrivateMessage(senderId, receiverId, content, messageType = 'text') {
    await this.ensureInitialized();
    const payload = typeof content === 'string' ? content : JSON.stringify(content);
    const r = await PrivateMessage.create({ sender_id: Number(senderId), receiver_id: Number(receiverId), content: payload, message_type: messageType });
    return r._id;
  }
  async getPrivateMessages(userId, friendId, limit = 50, offset = 0) {
    await this.ensureInitialized();
    const msgs = await PrivateMessage.find({ $or: [{ sender_id: Number(userId), receiver_id: Number(friendId) }, { sender_id: Number(friendId), receiver_id: Number(userId) }] }).sort({ created_at: 1 }).skip(offset).limit(limit).lean();
    const result = [];
    for (const m of msgs) {
      const u = await User.findOne({ id: m.sender_id }).lean();
      const p = await Profile.findOne({ user_id: m.sender_id }).lean() || {};
      result.push({ ...m, username: u?.username, is_guest: u?.is_guest, avatar_url: p.avatar_url });
    }
    return result;
  }
  async markMessagesRead(userId, senderId) {
    await this.ensureInitialized();
    await PrivateMessage.updateMany({ receiver_id: Number(userId), sender_id: Number(senderId), is_read: false }, { $set: { is_read: true } });
  }
  async getUnreadMessageCount(userId) {
    await this.ensureInitialized();
    return await PrivateMessage.countDocuments({ receiver_id: Number(userId), is_read: false });
  }
  async getRecentConversations(userId, limit = 50) {
    await this.ensureInitialized();
    const uid = Number(userId);
    const friends = await Friend.find({ user_id: uid }).lean();
    const result = [];
    for (const f of friends) {
      const lastMsg = await PrivateMessage.findOne({ $or: [{ sender_id: uid, receiver_id: f.friend_id }, { sender_id: f.friend_id, receiver_id: uid }] }).sort({ created_at: -1 }).lean();
      if (!lastMsg) continue;
      const u = await User.findOne({ id: f.friend_id }).lean();
      const p = await Profile.findOne({ user_id: f.friend_id }).lean() || {};
      const unread = await PrivateMessage.countDocuments({ receiver_id: uid, sender_id: f.friend_id, is_read: false });
      result.push({
        friend_id: f.friend_id, username: u?.username, is_guest: u?.is_guest, last_seen: u?.last_seen,
        avatar_url: p.avatar_url, gender: p.gender, country: p.country, online_status: p.online_status,
        last_message: lastMsg.content, last_message_type: lastMsg.message_type, last_message_time: lastMsg.created_at,
        last_message_sender: lastMsg.sender_id, unread_count: unread
      });
    }
    return result.sort((a, b) => new Date(b.last_message_time) - new Date(a.last_message_time)).slice(0, limit);
  }

  // ═══ Notifications ═══
  async createNotification(userId, type, fromUserId, referenceId = null, content = '') {
    await this.ensureInitialized();
    const r = await Notification.create({ user_id: Number(userId), type, from_user_id: fromUserId ? Number(fromUserId) : null, reference_id: referenceId, content });
    return r._id;
  }
  async getNotifications(userId, limit = 50) {
    await this.ensureInitialized();
    const notifs = await Notification.find({ user_id: Number(userId) }).sort({ created_at: -1 }).limit(limit).lean();
    const result = [];
    for (const n of notifs) {
      const u = n.from_user_id ? await User.findOne({ id: n.from_user_id }).lean() : null;
      const p = n.from_user_id ? await Profile.findOne({ user_id: n.from_user_id }).lean() : null;
      result.push({ ...n, from_username: u?.username, from_is_guest: u?.is_guest, from_avatar_url: p?.avatar_url });
    }
    return result;
  }
  async markNotificationsRead(userId, ids = []) {
    await this.ensureInitialized();
    if (!ids.length) await Notification.updateMany({ user_id: Number(userId), is_read: false }, { $set: { is_read: true } });
    else await Notification.updateMany({ user_id: Number(userId), _id: { $in: ids } }, { $set: { is_read: true } });
  }
  async getUnreadNotificationCount(userId) {
    await this.ensureInitialized();
    return await Notification.countDocuments({ user_id: Number(userId), is_read: false });
  }

  // ═══ Chat History by Type ═══
  async getChatHistoryByType(userId, chatType, limit = 50) {
    await this.ensureInitialized();
    const uid = Number(userId);
    const sessions = await ChatSession.find({ $or: [{ user1_id: uid }, { user2_id: uid }], chat_type: chatType }).sort({ started_at: -1 }).limit(limit).lean();
    const result = [];
    for (const cs of sessions) {
      const otherId = cs.user1_id === uid ? cs.user2_id : cs.user1_id;
      const u = await User.findOne({ id: otherId }).lean();
      const p = await Profile.findOne({ user_id: otherId }).lean() || {};
      const lastMsg = await Message.findOne({ session_id: cs.id }).sort({ sent_at: -1 }).lean();
      result.push({
        session_id: cs.id, chat_type: cs.chat_type, started_at: cs.started_at, ended_at: cs.ended_at,
        other_user_id: otherId, other_username: u?.username, is_guest: u?.is_guest, guest_id: u?.guest_id,
        avatar_url: p.avatar_url, gender: p.gender, country: p.country, online_status: p.online_status,
        last_message: lastMsg?.content, last_message_time: lastMsg?.sent_at
      });
    }
    return result;
  }

  async getUserRole(userId) {
    await this.ensureInitialized();
    const u = await User.findOne({ id: Number(userId) }).lean();
    return u?.role || 'free';
  }
}

const db = new MongoDB();
async function initializeDatabase() { await db.init(); console.log('MongoDB initialized successfully.'); }
initializeDatabase().catch(e => console.error('MongoDB init error:', e));
export default db;
