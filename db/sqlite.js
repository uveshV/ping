import { open } from 'sqlite';
import sqlite3 from 'sqlite3';
import bcrypt from 'bcryptjs';

class SQLite {
  constructor() {
    this.db = null;
    this.initialized = false;
    this.initPromise = null;
  }

  async init() {
    if (this.initPromise) {
      return this.initPromise;
    }
    
    this.initPromise = (async () => {
      this.db = await open({
        filename: './users.db',
        driver: sqlite3.Database,
      });

      // Create tables if they don't exist
      await this.db.exec(`
        CREATE TABLE IF NOT EXISTS users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          email TEXT UNIQUE,
          username TEXT NOT NULL,
          password_hash TEXT,
          google_id TEXT UNIQUE,
          is_guest BOOLEAN DEFAULT 0,
          guest_id TEXT UNIQUE,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          last_seen DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS profiles (
          user_id INTEGER PRIMARY KEY,
          bio TEXT,
          interests TEXT,
          avatar_url TEXT,
          gender TEXT DEFAULT 'everyone',
          country TEXT DEFAULT 'any',
          city TEXT DEFAULT '',
          birth_date TEXT,
          age INTEGER,
          onboarding_completed BOOLEAN DEFAULT 0,
          online_status BOOLEAN DEFAULT 0,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS chat_sessions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user1_id INTEGER NOT NULL,
          user2_id INTEGER NOT NULL,
          started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          ended_at DATETIME,
          chat_type TEXT DEFAULT 'text',
          FOREIGN KEY (user1_id) REFERENCES users(id),
          FOREIGN KEY (user2_id) REFERENCES users(id)
        );

        CREATE TABLE IF NOT EXISTS messages (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          session_id INTEGER NOT NULL,
          sender_id INTEGER NOT NULL,
          content TEXT NOT NULL,
          sent_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (session_id) REFERENCES chat_sessions(id) ON DELETE CASCADE,
          FOREIGN KEY (sender_id) REFERENCES users(id)
        );

        CREATE TABLE IF NOT EXISTS sessions (
          session_id TEXT PRIMARY KEY,
          user_id INTEGER NOT NULL,
          expires_at DATETIME NOT NULL,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS feedback (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          feedback TEXT NOT NULL,
          user_id INTEGER,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (user_id) REFERENCES users(id)
        );

        CREATE TABLE IF NOT EXISTS blocked_users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          blocker_id INTEGER NOT NULL,
          blocked_id INTEGER NOT NULL,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          UNIQUE(blocker_id, blocked_id),
          FOREIGN KEY (blocker_id) REFERENCES users(id) ON DELETE CASCADE,
          FOREIGN KEY (blocked_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS user_reports (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          reporter_id INTEGER NOT NULL,
          reported_id INTEGER NOT NULL,
          reason TEXT,
          details TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (reporter_id) REFERENCES users(id) ON DELETE CASCADE,
          FOREIGN KEY (reported_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS matching_preferences (
          session_id TEXT PRIMARY KEY,
          user_id INTEGER NOT NULL,
          gender TEXT DEFAULT 'everyone',
          country TEXT DEFAULT 'any',
          interests TEXT DEFAULT '',
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (session_id) REFERENCES sessions(session_id) ON DELETE CASCADE,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS love_scores (
          user_id INTEGER PRIMARY KEY,
          count INTEGER DEFAULT 0,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS user_loves (
          lover_id INTEGER NOT NULL,
          loved_id INTEGER NOT NULL,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (lover_id, loved_id),
          FOREIGN KEY (lover_id) REFERENCES users(id) ON DELETE CASCADE,
          FOREIGN KEY (loved_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS friend_requests (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          sender_id INTEGER NOT NULL,
          receiver_id INTEGER NOT NULL,
          status TEXT DEFAULT 'pending',
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          UNIQUE(sender_id, receiver_id),
          FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
          FOREIGN KEY (receiver_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS friends (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL,
          friend_id INTEGER NOT NULL,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          UNIQUE(user_id, friend_id),
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
          FOREIGN KEY (friend_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS private_messages (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          sender_id INTEGER NOT NULL,
          receiver_id INTEGER NOT NULL,
          content TEXT NOT NULL,
          message_type TEXT DEFAULT 'text',
          is_read BOOLEAN DEFAULT 0,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
          FOREIGN KEY (receiver_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS notifications (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL,
          type TEXT NOT NULL,
          from_user_id INTEGER,
          reference_id INTEGER,
          content TEXT,
          is_read BOOLEAN DEFAULT 0,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
          FOREIGN KEY (from_user_id) REFERENCES users(id) ON DELETE CASCADE
        );
      `);

      // Indexes for social system performance
      await this.db.exec(`
        CREATE INDEX IF NOT EXISTS idx_fr_receiver ON friend_requests(receiver_id, status);
        CREATE INDEX IF NOT EXISTS idx_fr_sender ON friend_requests(sender_id, status);
        CREATE INDEX IF NOT EXISTS idx_friends_user ON friends(user_id);
        CREATE INDEX IF NOT EXISTS idx_friends_friend ON friends(friend_id);
        CREATE INDEX IF NOT EXISTS idx_pm_conv ON private_messages(sender_id, receiver_id, created_at);
        CREATE INDEX IF NOT EXISTS idx_pm_recv ON private_messages(receiver_id, is_read);
        CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, is_read, created_at);
      `);

      // Safe migrations for existing databases
      await this.db.exec(`ALTER TABLE profiles ADD COLUMN gender TEXT DEFAULT 'everyone'`).catch(() => {});
      await this.db.exec(`ALTER TABLE profiles ADD COLUMN country TEXT DEFAULT 'any'`).catch(() => {});
      await this.db.exec(`ALTER TABLE profiles ADD COLUMN city TEXT DEFAULT ''`).catch(() => {});
      await this.db.exec(`ALTER TABLE profiles ADD COLUMN birth_date TEXT`).catch(() => {});
      await this.db.exec(`ALTER TABLE profiles ADD COLUMN age INTEGER`).catch(() => {});
      await this.db.exec(`ALTER TABLE profiles ADD COLUMN onboarding_completed BOOLEAN DEFAULT 0`).catch(() => {});
      await this.db.exec(`ALTER TABLE users ADD COLUMN role TEXT DEFAULT 'free'`).catch(() => {});
      
      this.initialized = true;
      return this.db;
    })();
    
    return this.initPromise;
  }

  async ensureInitialized() {
    if (!this.initialized) {
      await this.init();
    }
  }

  // User methods
  async createUser({ email, username, password, googleId, isGuest = false, guestId = null }) {
    await this.ensureInitialized();

    let passwordHash = null;
    if (password) {
      const salt = await bcrypt.genSalt(10);
      passwordHash = await bcrypt.hash(password, salt);
    }

    const result = await this.db.run(
      `INSERT INTO users (email, username, password_hash, google_id, is_guest, guest_id)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [email, username, passwordHash, googleId, isGuest ? 1 : 0, guestId]
    );

    const userId = result.lastID;
    
    // Create empty profile
    await this.db.run(
      'INSERT INTO profiles (user_id, interests) VALUES (?, ?)',
      [userId, '']
    );

    return userId;
  }

  async getUserByEmail(email) {
    await this.ensureInitialized();
    return await this.db.get('SELECT * FROM users WHERE email = ?', email);
  }

  async getUserByGoogleId(googleId) {
    await this.ensureInitialized();
    return await this.db.get('SELECT * FROM users WHERE google_id = ?', googleId);
  }

  async getUserByGuestId(guestId) {
    await this.ensureInitialized();
    return await this.db.get('SELECT * FROM users WHERE guest_id = ?', guestId);
  }

  async getUserById(id) {
    await this.ensureInitialized();
    return await this.db.get('SELECT * FROM users WHERE id = ?', id);
  }

  async linkGoogleId(userId, googleId) {
    await this.ensureInitialized();
    await this.db.run('UPDATE users SET google_id = ? WHERE id = ?', [googleId, userId]);
  }

  async verifyPassword(email, password) {
    const user = await this.getUserByEmail(email);
    if (!user || !user.password_hash) {
      return false;
    }
    return await bcrypt.compare(password, user.password_hash);
  }

  // Profile methods
  async updateProfile(userId, { bio, interests, avatarUrl, gender, country, city, birthDate, age, onboardingCompleted, username }) {
    await this.ensureInitialized();

    const currentProfile = await this.getProfile(userId);
    const nextBio = bio ?? currentProfile?.bio ?? '';
    const nextInterests = interests ?? currentProfile?.interests ?? '';
    const nextAvatarUrl = avatarUrl ?? currentProfile?.avatar_url ?? '';
    const nextGender = gender ?? currentProfile?.gender ?? 'everyone';
    const nextCountry = country ?? currentProfile?.country ?? 'any';
    const nextCity = city ?? currentProfile?.city ?? '';
    const nextBirthDate = birthDate ?? currentProfile?.birth_date ?? null;
    const nextAge = age ?? currentProfile?.age ?? null;
    const nextOnboardingCompleted = onboardingCompleted ?? currentProfile?.onboarding_completed ?? 0;

    await this.db.run(
      `UPDATE profiles
       SET bio = ?, interests = ?, avatar_url = ?, gender = ?, country = ?, city = ?, birth_date = ?, age = ?, onboarding_completed = ?
       WHERE user_id = ?`,
      [nextBio, nextInterests, nextAvatarUrl, nextGender, nextCountry, nextCity, nextBirthDate, nextAge, nextOnboardingCompleted ? 1 : 0, userId]
    );

    if (username) {
      await this.db.run(`UPDATE users SET username = ? WHERE id = ?`, [username, userId]);
    }
  }

  async getProfile(userId) {
    await this.ensureInitialized();
    return await this.db.get(
      `SELECT u.*, p.bio, p.interests, p.avatar_url, p.gender, p.country, p.city, p.birth_date, p.age, p.onboarding_completed, p.online_status,
              COALESCE(ls.count, 0) as love_count
       FROM users u
       LEFT JOIN profiles p ON u.id = p.user_id
       LEFT JOIN love_scores ls ON ls.user_id = u.id
       WHERE u.id = ?`,
      userId
    );
  }

  async saveOnboarding(userId, { username, gender, country, city, birthDate, age, avatarUrl }) {
    await this.updateProfile(userId, {
      username,
      gender,
      country,
      city,
      birthDate,
      age,
      avatarUrl,
      onboardingCompleted: true
    });
  }

  async getPublicUserProfile(userId, viewerId = null) {
    const profile = await this.getProfile(userId);
    if (!profile) return null;
    let lovedByViewer = false;
    if (viewerId && viewerId !== userId) {
      const love = await this.db.get(
        `SELECT 1 as loved FROM user_loves WHERE lover_id = ? AND loved_id = ? LIMIT 1`,
        [viewerId, userId]
      );
      lovedByViewer = !!love;
    }
    return {
      id: profile.id,
      username: profile.username,
      gender: profile.gender,
      country: profile.country,
      city: profile.city,
      avatarUrl: profile.avatar_url,
      loveCount: profile.love_count || 0,
      lovedByViewer
    };
  }

  async toggleLove(loverId, lovedId) {
    await this.ensureInitialized();
    if (!loverId || !lovedId || loverId === lovedId) {
      const row = await this.db.get(`SELECT count FROM love_scores WHERE user_id = ?`, [lovedId]);
      return { count: row?.count || 0, loved: false };
    }

    const existing = await this.db.get(
      `SELECT 1 as loved FROM user_loves WHERE lover_id = ? AND loved_id = ? LIMIT 1`,
      [loverId, lovedId]
    );

    if (existing) {
      await this.db.run(`DELETE FROM user_loves WHERE lover_id = ? AND loved_id = ?`, [loverId, lovedId]);
      await this.db.run(
        `INSERT INTO love_scores (user_id, count, updated_at)
         VALUES (?, 0, CURRENT_TIMESTAMP)
         ON CONFLICT(user_id) DO UPDATE SET
           count = MAX(count - 1, 0),
           updated_at = CURRENT_TIMESTAMP`,
        [lovedId]
      );
    } else {
      await this.db.run(
        `INSERT OR IGNORE INTO user_loves (lover_id, loved_id) VALUES (?, ?)`,
        [loverId, lovedId]
      );
      await this.db.run(
        `INSERT INTO love_scores (user_id, count, updated_at)
         VALUES (?, 1, CURRENT_TIMESTAMP)
         ON CONFLICT(user_id) DO UPDATE SET
           count = count + 1,
           updated_at = CURRENT_TIMESTAMP`,
        [lovedId]
      );
    }

    const row = await this.db.get(`SELECT count FROM love_scores WHERE user_id = ?`, [lovedId]);
    return { count: row?.count || 0, loved: !existing };
  }

  async getUsersWithStatus(limit = 200) {
    await this.ensureInitialized();
    return await this.db.all(
      `SELECT u.id, u.username, u.is_guest, u.last_seen, p.online_status, p.country, p.gender
       FROM users u
       LEFT JOIN profiles p ON p.user_id = u.id
       ORDER BY p.online_status DESC, u.last_seen DESC
       LIMIT ?`,
      [limit]
    );
  }

  async setOnlineStatus(userId, status) {
    await this.ensureInitialized();
    await this.db.run(
      'UPDATE profiles SET online_status = ? WHERE user_id = ?',
      [status ? 1 : 0, userId]
    );
    await this.db.run(
      'UPDATE users SET last_seen = CURRENT_TIMESTAMP WHERE id = ?',
      [userId]
    );
  }

  // Session methods
  async createSession(sessionId, userId, expiresAt) {
    await this.ensureInitialized();
    // Convert Date to ISO string for proper SQLite datetime storage
    const expiresAtISO = expiresAt instanceof Date ? expiresAt.toISOString() : expiresAt;
    await this.db.run(
      'INSERT INTO sessions (session_id, user_id, expires_at) VALUES (?, ?, ?)',
      [sessionId, userId, expiresAtISO]
    );
  }

  async getSession(sessionId) {
    await this.ensureInitialized();
    // Compare with current time in ISO format
    const now = new Date().toISOString();
    return await this.db.get(
      'SELECT * FROM sessions WHERE session_id = ? AND expires_at > ?',
      [sessionId, now]
    );
  }

  async deleteSession(sessionId) {
    await this.ensureInitialized();
    await this.db.run('DELETE FROM sessions WHERE session_id = ?', sessionId);
  }

  async saveMatchingPreferences(sessionId, userId, { gender = 'everyone', country = 'any', interests = '' } = {}) {
    await this.ensureInitialized();
    await this.db.run(
      `INSERT INTO matching_preferences (session_id, user_id, gender, country, interests, updated_at)
       VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
       ON CONFLICT(session_id) DO UPDATE SET
         user_id = excluded.user_id,
         gender = excluded.gender,
         country = excluded.country,
         interests = excluded.interests,
         updated_at = CURRENT_TIMESTAMP`,
      [sessionId, userId, gender, country, interests]
    );
  }

  async getMatchingPreferences(sessionId) {
    await this.ensureInitialized();
    return await this.db.get(
      `SELECT session_id, user_id, gender, country, interests, updated_at
       FROM matching_preferences
       WHERE session_id = ?`,
      [sessionId]
    );
  }

  // Chat history methods
  async createChatSession(user1Id, user2Id, chatType = 'text') {
    await this.ensureInitialized();
    const result = await this.db.run(
      'INSERT INTO chat_sessions (user1_id, user2_id, chat_type) VALUES (?, ?, ?)',
      [user1Id, user2Id, chatType]
    );
    return result.lastID;
  }

  async addMessage(sessionId, senderId, content, messageType = 'text') {
    await this.ensureInitialized();
    const payload = typeof content === 'string' ? content : JSON.stringify(content);
    await this.db.run(
      'INSERT INTO messages (session_id, sender_id, content) VALUES (?, ?, ?)',
      [sessionId, senderId, payload]
    );
  }

  async endChatSession(sessionId) {
    await this.ensureInitialized();
    await this.db.run(
      `UPDATE chat_sessions SET ended_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [sessionId]
    );
  }

  async getChatHistory(userId, limit = 50) {
    await this.ensureInitialized();
    return await this.db.all(`
      SELECT
        cs.id as session_id,
        cs.chat_type,
        cs.started_at,
        cs.ended_at,
        u.id as other_user_id,
        u.username as other_username,
        u.is_guest,
        u.guest_id,
        m.content as last_message,
        m.sent_at as last_message_time
      FROM chat_sessions cs
      JOIN users u ON (
        (cs.user1_id = ? AND u.id = cs.user2_id) OR
        (cs.user2_id = ? AND u.id = cs.user1_id)
      )
      LEFT JOIN messages m ON m.id = (
        SELECT id FROM messages
        WHERE session_id = cs.id
        ORDER BY sent_at DESC
        LIMIT 1
      )
      WHERE cs.user1_id = ? OR cs.user2_id = ?
      GROUP BY u.id
      ORDER BY COALESCE(m.sent_at, cs.started_at) DESC
      LIMIT ?
    `, [userId, userId, userId, userId, limit]);
  }

  async getMessages(sessionId, limit = 100) {
    await this.ensureInitialized();
    return await this.db.all(`
      SELECT m.*, u.username, u.is_guest, u.guest_id
      FROM messages m
      JOIN users u ON m.sender_id = u.id
      WHERE m.session_id = ?
      ORDER BY m.sent_at ASC
      LIMIT ?
    `, [sessionId, limit]);
  }

  async blockUser(blockerId, blockedId) {
    await this.ensureInitialized();
    if (blockerId === blockedId) return;
    await this.db.run(
      `INSERT OR IGNORE INTO blocked_users (blocker_id, blocked_id) VALUES (?, ?)`,
      [blockerId, blockedId]
    );
  }

  async unblockUser(blockerId, blockedId) {
    await this.ensureInitialized();
    await this.db.run(
      `DELETE FROM blocked_users WHERE blocker_id = ? AND blocked_id = ?`,
      [blockerId, blockedId]
    );
  }

  async getBlockedUsers(blockerId) {
    await this.ensureInitialized();
    return await this.db.all(
      `SELECT bu.blocked_id as id, bu.blocked_id as blocked_user_id, u.username, u.is_guest, u.guest_id, bu.created_at
       FROM blocked_users bu
       JOIN users u ON u.id = bu.blocked_id
       WHERE bu.blocker_id = ?
       ORDER BY bu.created_at DESC`,
      [blockerId]
    );
  }

  async isBlockedEitherWay(userA, userB) {
    await this.ensureInitialized();
    const row = await this.db.get(
      `SELECT 1 as blocked
       FROM blocked_users
       WHERE (blocker_id = ? AND blocked_id = ?)
          OR (blocker_id = ? AND blocked_id = ?)
       LIMIT 1`,
      [userA, userB, userB, userA]
    );
    return !!row;
  }

  async reportUser(reporterId, reportedId, reason, details = '') {
    await this.ensureInitialized();
    await this.db.run(
      `INSERT INTO user_reports (reporter_id, reported_id, reason, details) VALUES (?, ?, ?, ?)`,
      [reporterId, reportedId, reason || 'other', details || '']
    );
  }

  // Feedback method (existing)
  async insertFeedback(feedback, userId = null) {
    await this.ensureInitialized();
    await this.db.run(
      'INSERT INTO feedback (user_id, feedback) VALUES (?, ?)',
      [userId, feedback]
    );
  }

  // Generate unique guest ID
  async generateGuestId() {
    await this.ensureInitialized();
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let guestId;
    let exists = true;
    
    while (exists) {
      guestId = 'guest_';
      for (let i = 0; i < 12; i++) {
        guestId += chars.charAt(Math.floor(Math.random() * chars.length));
      }
      
      const user = await this.getUserByGuestId(guestId);
      exists = !!user;
    }
    
    return guestId;
  }

  // ═══ Friend Request Methods ═══

  async sendFriendRequest(senderId, receiverId) {
    await this.ensureInitialized();
    if (!senderId || !receiverId || senderId === receiverId) {
      return { success: false, error: 'Invalid request' };
    }
    // Check if already friends
    const existing = await this.db.get(
      `SELECT 1 FROM friends WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?) LIMIT 1`,
      [senderId, receiverId, receiverId, senderId]
    );
    if (existing) return { success: false, error: 'Already friends' };

    // Check if request already exists
    const pendingReq = await this.db.get(
      `SELECT id, status, sender_id FROM friend_requests
       WHERE ((sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?))
       AND status = 'pending' LIMIT 1`,
      [senderId, receiverId, receiverId, senderId]
    );
    if (pendingReq) return { success: false, error: 'Request already pending' };

    // Check for blocked users
    const blocked = await this.isBlockedEitherWay(senderId, receiverId);
    if (blocked) return { success: false, error: 'Cannot send request' };

    const result = await this.db.run(
      `INSERT OR REPLACE INTO friend_requests (sender_id, receiver_id, status, created_at, updated_at)
       VALUES (?, ?, 'pending', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      [senderId, receiverId]
    );
    return { success: true, requestId: result.lastID };
  }

  async getFriendRequests(userId, limit = 50) {
    await this.ensureInitialized();
    return await this.db.all(`
      SELECT fr.id, fr.sender_id, fr.status, fr.created_at,
             u.username, u.is_guest, p.avatar_url, p.gender, p.country, p.online_status
      FROM friend_requests fr
      JOIN users u ON u.id = fr.sender_id
      LEFT JOIN profiles p ON p.user_id = fr.sender_id
      WHERE fr.receiver_id = ? AND fr.status = 'pending'
      ORDER BY fr.created_at DESC
      LIMIT ?
    `, [userId, limit]);
  }

  async getSentFriendRequests(userId, limit = 50) {
    await this.ensureInitialized();
    return await this.db.all(`
      SELECT fr.id, fr.receiver_id, fr.status, fr.created_at,
             u.username, u.is_guest, p.avatar_url, p.gender, p.country, p.online_status
      FROM friend_requests fr
      JOIN users u ON u.id = fr.receiver_id
      LEFT JOIN profiles p ON p.user_id = fr.receiver_id
      WHERE fr.sender_id = ? AND fr.status = 'pending'
      ORDER BY fr.created_at DESC
      LIMIT ?
    `, [userId, limit]);
  }

  async acceptFriendRequest(requestId, userId) {
    await this.ensureInitialized();
    const req = await this.db.get(
      `SELECT * FROM friend_requests WHERE id = ? AND receiver_id = ? AND status = 'pending'`,
      [requestId, userId]
    );
    if (!req) return { success: false, error: 'Request not found' };

    await this.db.run(
      `UPDATE friend_requests SET status = 'accepted', updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [requestId]
    );
    // Create bidirectional friendship
    await this.db.run(
      `INSERT OR IGNORE INTO friends (user_id, friend_id) VALUES (?, ?)`,
      [req.sender_id, req.receiver_id]
    );
    await this.db.run(
      `INSERT OR IGNORE INTO friends (user_id, friend_id) VALUES (?, ?)`,
      [req.receiver_id, req.sender_id]
    );
    return { success: true, senderId: req.sender_id, receiverId: req.receiver_id };
  }

  async rejectFriendRequest(requestId, userId) {
    await this.ensureInitialized();
    const req = await this.db.get(
      `SELECT * FROM friend_requests WHERE id = ? AND receiver_id = ? AND status = 'pending'`,
      [requestId, userId]
    );
    if (!req) return { success: false, error: 'Request not found' };
    await this.db.run(
      `UPDATE friend_requests SET status = 'rejected', updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [requestId]
    );
    return { success: true };
  }

  async cancelFriendRequest(requestId, userId) {
    await this.ensureInitialized();
    const req = await this.db.get(
      `SELECT * FROM friend_requests WHERE id = ? AND sender_id = ? AND status = 'pending'`,
      [requestId, userId]
    );
    if (!req) return { success: false, error: 'Request not found' };
    await this.db.run(`DELETE FROM friend_requests WHERE id = ?`, [requestId]);
    return { success: true };
  }

  // ═══ Friends Methods ═══

  async getFriends(userId, limit = 100) {
    await this.ensureInitialized();
    return await this.db.all(`
      SELECT f.id, f.friend_id, f.created_at as friends_since,
             u.username, u.is_guest, u.last_seen,
             p.avatar_url, p.gender, p.country, p.city, p.online_status, p.bio
      FROM friends f
      JOIN users u ON u.id = f.friend_id
      LEFT JOIN profiles p ON p.user_id = f.friend_id
      WHERE f.user_id = ?
      ORDER BY p.online_status DESC, u.last_seen DESC
      LIMIT ?
    `, [userId, limit]);
  }

  async removeFriend(userId, friendId) {
    await this.ensureInitialized();
    await this.db.run(
      `DELETE FROM friends WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)`,
      [userId, friendId, friendId, userId]
    );
    // Also remove related friend requests
    await this.db.run(
      `DELETE FROM friend_requests
       WHERE (sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?)`,
      [userId, friendId, friendId, userId]
    );
    return { success: true };
  }

  async areFriends(userA, userB) {
    await this.ensureInitialized();
    const row = await this.db.get(
      `SELECT 1 FROM friends WHERE user_id = ? AND friend_id = ? LIMIT 1`,
      [userA, userB]
    );
    return !!row;
  }

  async getFriendCount(userId) {
    await this.ensureInitialized();
    const row = await this.db.get(
      `SELECT COUNT(*) as count FROM friends WHERE user_id = ?`,
      [userId]
    );
    return row?.count || 0;
  }

  async getPendingFriendRequestStatus(userA, userB) {
    await this.ensureInitialized();
    return await this.db.get(
      `SELECT id, sender_id, receiver_id, status FROM friend_requests
       WHERE ((sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?))
       AND status = 'pending' LIMIT 1`,
      [userA, userB, userB, userA]
    );
  }

  // ═══ Private Message Methods ═══

  async sendPrivateMessage(senderId, receiverId, content, messageType = 'text') {
    await this.ensureInitialized();
    const payload = typeof content === 'string' ? content : JSON.stringify(content);
    const result = await this.db.run(
      `INSERT INTO private_messages (sender_id, receiver_id, content, message_type)
       VALUES (?, ?, ?, ?)`,
      [senderId, receiverId, payload, messageType]
    );
    return result.lastID;
  }

  async getPrivateMessages(userId, friendId, limit = 50, offset = 0) {
    await this.ensureInitialized();
    return await this.db.all(`
      SELECT pm.*, u.username, u.is_guest, p.avatar_url
      FROM private_messages pm
      JOIN users u ON u.id = pm.sender_id
      LEFT JOIN profiles p ON p.user_id = pm.sender_id
      WHERE (pm.sender_id = ? AND pm.receiver_id = ?)
         OR (pm.sender_id = ? AND pm.receiver_id = ?)
      ORDER BY pm.created_at ASC
      LIMIT ? OFFSET ?
    `, [userId, friendId, friendId, userId, limit, offset]);
  }

  async markMessagesRead(userId, senderId) {
    await this.ensureInitialized();
    await this.db.run(
      `UPDATE private_messages SET is_read = 1
       WHERE receiver_id = ? AND sender_id = ? AND is_read = 0`,
      [userId, senderId]
    );
  }

  async getUnreadMessageCount(userId) {
    await this.ensureInitialized();
    const row = await this.db.get(
      `SELECT COUNT(*) as count FROM private_messages WHERE receiver_id = ? AND is_read = 0`,
      [userId]
    );
    return row?.count || 0;
  }

  async getRecentConversations(userId, limit = 50) {
    await this.ensureInitialized();
    return await this.db.all(`
      SELECT
        f.friend_id,
        u.username, u.is_guest, u.last_seen,
        p.avatar_url, p.gender, p.country, p.online_status,
        pm_last.content as last_message,
        pm_last.message_type as last_message_type,
        pm_last.created_at as last_message_time,
        pm_last.sender_id as last_message_sender,
        (SELECT COUNT(*) FROM private_messages WHERE receiver_id = ? AND sender_id = f.friend_id AND is_read = 0) as unread_count
      FROM friends f
      JOIN users u ON u.id = f.friend_id
      LEFT JOIN profiles p ON p.user_id = f.friend_id
      LEFT JOIN private_messages pm_last ON pm_last.id = (
        SELECT id FROM private_messages
        WHERE (sender_id = ? AND receiver_id = f.friend_id)
           OR (sender_id = f.friend_id AND receiver_id = ?)
        ORDER BY created_at DESC LIMIT 1
      )
      WHERE f.user_id = ?
        AND pm_last.id IS NOT NULL
      ORDER BY pm_last.created_at DESC
      LIMIT ?
    `, [userId, userId, userId, userId, limit]);
  }

  // ═══ Notification Methods ═══

  async createNotification(userId, type, fromUserId, referenceId = null, content = '') {
    await this.ensureInitialized();
    const result = await this.db.run(
      `INSERT INTO notifications (user_id, type, from_user_id, reference_id, content)
       VALUES (?, ?, ?, ?, ?)`,
      [userId, type, fromUserId, referenceId, content]
    );
    return result.lastID;
  }

  async getNotifications(userId, limit = 50) {
    await this.ensureInitialized();
    return await this.db.all(`
      SELECT n.*, u.username as from_username, u.is_guest as from_is_guest,
             p.avatar_url as from_avatar_url
      FROM notifications n
      LEFT JOIN users u ON u.id = n.from_user_id
      LEFT JOIN profiles p ON p.user_id = n.from_user_id
      WHERE n.user_id = ?
      ORDER BY n.created_at DESC
      LIMIT ?
    `, [userId, limit]);
  }

  async markNotificationsRead(userId, notificationIds = []) {
    await this.ensureInitialized();
    if (notificationIds.length === 0) {
      await this.db.run(
        `UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0`,
        [userId]
      );
    } else {
      const placeholders = notificationIds.map(() => '?').join(',');
      await this.db.run(
        `UPDATE notifications SET is_read = 1 WHERE user_id = ? AND id IN (${placeholders})`,
        [userId, ...notificationIds]
      );
    }
  }

  async getUnreadNotificationCount(userId) {
    await this.ensureInitialized();
    const row = await this.db.get(
      `SELECT COUNT(*) as count FROM notifications WHERE user_id = ? AND is_read = 0`,
      [userId]
    );
    return row?.count || 0;
  }

  // ═══ Enhanced Chat History ═══

  async getChatHistoryByType(userId, chatType, limit = 50) {
    await this.ensureInitialized();
    return await this.db.all(`
      SELECT
        cs.id as session_id, cs.chat_type, cs.started_at, cs.ended_at,
        u.id as other_user_id, u.username as other_username, u.is_guest, u.guest_id,
        p.avatar_url, p.gender, p.country, p.online_status,
        m.content as last_message, m.sent_at as last_message_time
      FROM chat_sessions cs
      JOIN users u ON (
        (cs.user1_id = ? AND u.id = cs.user2_id) OR
        (cs.user2_id = ? AND u.id = cs.user1_id)
      )
      LEFT JOIN profiles p ON p.user_id = u.id
      LEFT JOIN messages m ON m.id = (
        SELECT id FROM messages WHERE session_id = cs.id ORDER BY sent_at DESC LIMIT 1
      )
      WHERE (cs.user1_id = ? OR cs.user2_id = ?) AND cs.chat_type = ?
      GROUP BY u.id
      ORDER BY COALESCE(m.sent_at, cs.started_at) DESC
      LIMIT ?
    `, [userId, userId, userId, userId, chatType, limit]);
  }

  async getUserRole(userId) {
    await this.ensureInitialized();
    const row = await this.db.get(`SELECT role FROM users WHERE id = ?`, [userId]);
    return row?.role || 'free';
  }
}

const db = new SQLite();

async function initializeDatabase() {
  await db.init();
  console.log('Database initialized successfully.');
}

initializeDatabase().catch(error => {
  console.error('Error initializing database:', error);
});

export default db;
