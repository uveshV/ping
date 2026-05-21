import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useCountdown } from '../hooks/useAdmin';
import { Lock, Mail, Eye, EyeOff, Shield, AlertTriangle, Gauge, Fingerprint } from 'lucide-react';

export default function LoginPage() {
  const { login, loading, error, isAuthenticated, isLockedOut, lockoutUntil, loginAttempts } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [recaptchaVerified, setRecaptchaVerified] = useState(false);
  const lockoutRemaining = useCountdown(lockoutUntil || 0);

  useEffect(() => {
    if (isAuthenticated) navigate('/admin');
  }, [isAuthenticated, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const success = await login(email, password, recaptchaVerified);
    if (success) navigate('/admin');
  };

  const lockedOut = isLockedOut();

  return (
    <div className="min-h-screen bg-surface-950 flex items-center justify-center p-4 relative overflow-hidden">
      {/* Background effects */}
      <div className="absolute inset-0">
        <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-brand-600/10 rounded-full blur-[120px] animate-float" />
        <div className="absolute bottom-1/4 right-1/4 w-80 h-80 bg-violet-600/10 rounded-full blur-[100px] animate-float" style={{ animationDelay: '-3s' }} />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-brand-500/5 rounded-full blur-[150px]" />
      </div>

      {/* Grid pattern */}
      <div className="absolute inset-0 opacity-[0.03]" style={{
        backgroundImage: 'linear-gradient(rgba(255,255,255,.1) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.1) 1px, transparent 1px)',
        backgroundSize: '60px 60px'
      }} />

      <div className="relative w-full max-w-md animate-scale-in">
        {/* Logo */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-brand shadow-glow-lg mb-4">
            <Gauge className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-2xl font-bold text-white">PingChat Admin</h1>
          <p className="text-sm text-surface-400 mt-1">Secure administration panel</p>
        </div>

        {/* Login card */}
        <div className="glass-card p-8">
          {/* Security badges */}
          <div className="flex items-center justify-center gap-4 mb-6">
            <div className="flex items-center gap-1.5 text-[11px] text-surface-500">
              <Shield className="w-3.5 h-3.5 text-emerald-500" />
              <span>256-bit SSL</span>
            </div>
            <div className="w-px h-3 bg-surface-700" />
            <div className="flex items-center gap-1.5 text-[11px] text-surface-500">
              <Fingerprint className="w-3.5 h-3.5 text-brand-400" />
              <span>2FA Ready</span>
            </div>
            <div className="w-px h-3 bg-surface-700" />
            <div className="flex items-center gap-1.5 text-[11px] text-surface-500">
              <Lock className="w-3.5 h-3.5 text-amber-400" />
              <span>Encrypted</span>
            </div>
          </div>

          {/* Error */}
          {error && (
            <div className="flex items-center gap-2 p-3 mb-4 rounded-xl bg-red-500/10 border border-red-500/20 animate-slide-up">
              <AlertTriangle className="w-4 h-4 text-red-400 flex-shrink-0" />
              <p className="text-xs text-red-400">{error}</p>
            </div>
          )}

          {/* Lockout warning */}
          {lockedOut && (
            <div className="p-4 mb-4 rounded-xl bg-amber-500/10 border border-amber-500/20 text-center animate-slide-up">
              <Lock className="w-6 h-6 text-amber-400 mx-auto mb-2" />
              <p className="text-sm font-semibold text-amber-400">Account Locked</p>
              <p className="text-xs text-amber-400/80 mt-1">
                Try again in <span className="font-mono font-bold">{Math.floor(lockoutRemaining / 60)}:{(lockoutRemaining % 60).toString().padStart(2, '0')}</span>
              </p>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-surface-400 mb-1.5">Email</label>
              <div className="relative">
                <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-surface-500" />
                <input
                  id="login-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="input-glass pl-10"
                  placeholder="admin@pingchat.com"
                  disabled={lockedOut}
                  required
                  autoFocus
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-surface-400 mb-1.5">Password</label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-surface-500" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="input-glass pl-10 pr-10"
                  placeholder="••••••••"
                  disabled={lockedOut}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-surface-500 hover:text-white transition-colors"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* reCAPTCHA placeholder */}
            <div
              className={`p-3 rounded-xl border transition-all cursor-pointer ${
                recaptchaVerified
                  ? 'bg-emerald-500/10 border-emerald-500/30'
                  : 'bg-surface-800/30 border-surface-700/30 hover:border-surface-600/50'
              }`}
              onClick={() => setRecaptchaVerified(!recaptchaVerified)}
            >
              <label className="flex items-center gap-3 cursor-pointer">
                <div className={`w-5 h-5 rounded border-2 flex items-center justify-center transition-all ${
                  recaptchaVerified
                    ? 'bg-emerald-500 border-emerald-500'
                    : 'border-surface-500'
                }`}>
                  {recaptchaVerified && (
                    <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                    </svg>
                  )}
                </div>
                <span className="text-xs text-surface-400">I'm not a robot</span>
                <div className="ml-auto flex flex-col items-center">
                  <Shield className="w-5 h-5 text-surface-600" />
                  <span className="text-[8px] text-surface-600">reCAPTCHA</span>
                </div>
              </label>
            </div>

            <button
              id="login-submit"
              type="submit"
              disabled={loading || lockedOut || !recaptchaVerified}
              className="w-full btn-glow py-3 text-sm disabled:opacity-50 disabled:cursor-not-allowed relative overflow-hidden group"
            >
              {loading ? (
                <div className="flex items-center justify-center gap-2">
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Authenticating...</span>
                </div>
              ) : (
                <>
                  <span className="relative z-10">Sign In</span>
                  <div className="absolute inset-0 bg-gradient-to-r from-brand-500 to-violet-500 opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                </>
              )}
            </button>
          </form>

          {/* Login attempts */}
          {loginAttempts > 0 && !lockedOut && (
            <div className="mt-3 flex items-center justify-center gap-1">
              {Array.from({ length: 5 }).map((_, i) => (
                <div
                  key={i}
                  className={`w-2 h-2 rounded-full transition-all ${
                    i < loginAttempts ? 'bg-red-500' : 'bg-surface-700'
                  }`}
                />
              ))}
            </div>
          )}

          {/* Demo credentials */}
          <div className="mt-6 p-3 rounded-xl bg-surface-800/30 border border-surface-700/30">
            <p className="text-[10px] text-surface-500 uppercase tracking-wider font-semibold mb-2 text-center">Demo Credentials</p>
            <div className="space-y-1.5">
              {[
                { email: 'admin@pingchat.com', pass: 'Admin@123', role: 'Super Admin' },
                { email: 'mod1@pingchat.com', pass: 'Mod@123', role: 'Moderator' },
                { email: 'support@pingchat.com', pass: 'Support@123', role: 'Support' },
              ].map((cred) => (
                <button
                  key={cred.email}
                  onClick={() => { setEmail(cred.email); setPassword(cred.pass); }}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left hover:bg-surface-700/30 transition-colors group"
                >
                  <div>
                    <p className="text-[11px] text-surface-300 font-mono">{cred.email}</p>
                    <p className="text-[10px] text-surface-500">{cred.role}</p>
                  </div>
                  <span className="text-[10px] text-brand-400 opacity-0 group-hover:opacity-100 transition-opacity">Use →</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <p className="text-center text-[11px] text-surface-600 mt-6">
          PingChat Admin v1.0 — Secured by JWT Authentication
        </p>
      </div>
    </div>
  );
}
