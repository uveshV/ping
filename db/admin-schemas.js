import mongoose from 'mongoose';
const { Schema } = mongoose;

/* ═══════════════════════════════════════════
   Admin Panel — MongoDB Schemas
   ═══════════════════════════════════════════ */

// ── Admin Users ──
const AdminUserSchema = new Schema({
  id: { type: Number, required: true, unique: true, index: true },
  username: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  password_hash: { type: String, required: true },
  role: { type: String, enum: ['super_admin', 'moderator', 'support'], default: 'support' },
  two_factor_enabled: { type: Boolean, default: false },
  two_factor_secret: String,
  status: { type: String, enum: ['active', 'suspended'], default: 'active' },
  last_login: Date,
  created_at: { type: Date, default: Date.now }
});

// ── Admin Sessions ──
const AdminSessionSchema = new Schema({
  token: { type: String, required: true, unique: true, index: true },
  admin_id: { type: Number, required: true, index: true },
  ip: String,
  user_agent: String,
  created_at: { type: Date, default: Date.now },
  expires_at: { type: Date, required: true, index: true }
});
AdminSessionSchema.index({ expires_at: 1 }, { expireAfterSeconds: 0 });

// ── Login Attempts (brute-force tracking) ──
const LoginAttemptSchema = new Schema({
  ip: { type: String, required: true, index: true },
  email: String,
  success: { type: Boolean, default: false },
  user_agent: String,
  location: String,
  fail_reason: String,
  created_at: { type: Date, default: Date.now }
});
LoginAttemptSchema.index({ created_at: 1 }, { expireAfterSeconds: 30 * 24 * 3600 }); // 30 day TTL

// ── IP Lockout ──
const IpLockoutSchema = new Schema({
  ip: { type: String, required: true, unique: true },
  attempt_count: { type: Number, default: 0 },
  locked_until: Date,
  updated_at: { type: Date, default: Date.now }
});

// ── Audit Log ──
const AuditLogSchema = new Schema({
  admin_id: { type: Number, required: true },
  admin_username: String,
  action: { type: String, required: true },
  target_type: String, // 'user', 'report', 'settings', 'blog', etc.
  target_id: String,
  details: String,
  ip: String,
  user_agent: String,
  created_at: { type: Date, default: Date.now }
});
AuditLogSchema.index({ admin_id: 1, created_at: -1 });
AuditLogSchema.index({ created_at: -1 });

// ── User Moderation Actions ──
const ModerationActionSchema = new Schema({
  user_id: { type: Number, required: true, index: true },
  admin_id: { type: Number, required: true },
  admin_username: String,
  action: { type: String, enum: ['warn', 'mute', 'temp_ban', 'perma_ban', 'unblock', 'unban', 'force_disconnect'], required: true },
  reason: String,
  duration_hours: Number, // for temp_ban
  expires_at: Date, // for temp_ban/mute
  created_at: { type: Date, default: Date.now }
});
ModerationActionSchema.index({ user_id: 1, created_at: -1 });

// ── Admin Settings ──
const AdminSettingSchema = new Schema({
  key: { type: String, required: true, unique: true },
  value: Schema.Types.Mixed,
  updated_by: Number,
  updated_at: { type: Date, default: Date.now }
});

// ── Blog Posts ──
const BlogPostSchema = new Schema({
  id: { type: Number, required: true, unique: true, index: true },
  title: { type: String, required: true },
  slug: { type: String, required: true, unique: true },
  content: { type: String, default: '' },
  excerpt: { type: String, default: '' },
  thumbnail: { type: String, default: '' },
  category: { type: String, default: '' },
  author_id: Number,
  author_name: String,
  status: { type: String, enum: ['draft', 'published'], default: 'draft' },
  seo_title: String,
  seo_description: String,
  tags: [String],
  views: { type: Number, default: 0 },
  published_at: { type: Date, default: null },
  created_at: { type: Date, default: Date.now },
  updated_at: { type: Date, default: Date.now }
});
BlogPostSchema.index({ status: 1, published_at: -1 });
BlogPostSchema.index({ slug: 1, status: 1 });
BlogPostSchema.index({ category: 1, status: 1 });

// ── Ad Placements ──
const AdPlacementSchema = new Schema({
  id: { type: Number, required: true, unique: true, index: true },
  name: { type: String, required: true },
  location: { type: String, required: true }, // homepage, chat, video, friends, mobile, sidebar
  slot_id: String,
  ad_type: { type: String, default: 'banner' }, // banner, sidebar, interstitial, native
  status: { type: String, enum: ['active', 'paused', 'removed'], default: 'active' },
  impressions: { type: Number, default: 0 },
  clicks: { type: Number, default: 0 },
  revenue: { type: Number, default: 0 }, // stored in cents
  created_at: { type: Date, default: Date.now },
  updated_at: { type: Date, default: Date.now }
});

export const AdminUser = mongoose.model('AdminUser', AdminUserSchema);
export const AdminSession = mongoose.model('AdminSession', AdminSessionSchema);
export const LoginAttempt = mongoose.model('LoginAttempt', LoginAttemptSchema);
export const IpLockout = mongoose.model('IpLockout', IpLockoutSchema);
export const AuditLog = mongoose.model('AuditLog', AuditLogSchema);
export const ModerationAction = mongoose.model('ModerationAction', ModerationActionSchema);
export const AdminSetting = mongoose.model('AdminSetting', AdminSettingSchema);
export const BlogPost = mongoose.model('BlogPost', BlogPostSchema);
export const AdPlacement = mongoose.model('AdPlacement', AdPlacementSchema);
