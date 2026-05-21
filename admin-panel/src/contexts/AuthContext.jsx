import { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { authApi } from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem('admin_user');
    return saved ? JSON.parse(saved) : null;
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [loginAttempts, setLoginAttempts] = useState(0);
  const [lockoutUntil, setLockoutUntil] = useState(() => {
    const saved = localStorage.getItem('admin_lockout');
    return saved ? parseInt(saved) : 0;
  });

  // Verify session on mount
  useEffect(() => {
    const token = localStorage.getItem('admin_token');
    if (token && user) {
      authApi.verify().then(data => {
        if (data.success) {
          const updated = { ...user, ...data.user };
          setUser(updated);
          localStorage.setItem('admin_user', JSON.stringify(updated));
        }
      }).catch(() => {
        setUser(null);
        localStorage.removeItem('admin_user');
        localStorage.removeItem('admin_token');
      });
    }
  }, []);

  const isLockedOut = useCallback(() => {
    if (lockoutUntil && Date.now() < lockoutUntil) return true;
    if (lockoutUntil && Date.now() >= lockoutUntil) {
      setLockoutUntil(0); setLoginAttempts(0);
      localStorage.removeItem('admin_lockout');
    }
    return false;
  }, [lockoutUntil]);

  const getLockoutRemaining = useCallback(() => {
    if (!lockoutUntil || Date.now() >= lockoutUntil) return 0;
    return Math.ceil((lockoutUntil - Date.now()) / 1000);
  }, [lockoutUntil]);

  const login = useCallback(async (email, password) => {
    setError('');
    if (isLockedOut()) {
      setError(`Account locked. Try again in ${Math.ceil(getLockoutRemaining() / 60)} minutes.`);
      return false;
    }
    setLoading(true);
    try {
      const data = await authApi.login({ email, password });
      if (data.success) {
        const adminUser = { ...data.user, token: data.token, loginTime: new Date().toISOString() };
        setUser(adminUser);
        setLoginAttempts(0);
        setLockoutUntil(0);
        localStorage.setItem('admin_user', JSON.stringify(adminUser));
        localStorage.setItem('admin_token', data.token);
        localStorage.removeItem('admin_lockout');
        setLoading(false);
        return true;
      }
    } catch (err) {
      const newAttempts = loginAttempts + 1;
      setLoginAttempts(newAttempts);
      if (err.status === 423 && err.data?.remainingSeconds) {
        const lockout = Date.now() + err.data.remainingSeconds * 1000;
        setLockoutUntil(lockout);
        localStorage.setItem('admin_lockout', lockout.toString());
        setError(err.message || 'Account locked.');
      } else if (newAttempts >= 5) {
        const lockout = Date.now() + 5 * 60 * 1000;
        setLockoutUntil(lockout);
        localStorage.setItem('admin_lockout', lockout.toString());
        setError('Too many failed attempts. Account locked for 5 minutes.');
      } else {
        setError(err.message || `Invalid credentials. ${5 - newAttempts} attempts remaining.`);
      }
    }
    setLoading(false);
    return false;
  }, [loginAttempts, isLockedOut, getLockoutRemaining]);

  const logout = useCallback(async () => {
    try { await authApi.logout(); } catch {}
    setUser(null);
    localStorage.removeItem('admin_user');
    localStorage.removeItem('admin_token');
  }, []);

  const hasPermission = useCallback((permission) => {
    if (!user) return false;
    const perms = {
      super_admin: ['*'],
      moderator: ['view_users', 'manage_users', 'view_reports', 'manage_reports', 'view_moderation', 'manage_moderation', 'view_analytics', 'view_live'],
      support: ['view_users', 'view_reports', 'view_moderation', 'view_live'],
    };
    const up = perms[user.role] || [];
    return up.includes('*') || up.includes(permission);
  }, [user]);

  useEffect(() => {
    if (!lockoutUntil) return;
    const timer = setInterval(() => {
      if (Date.now() >= lockoutUntil) {
        setLockoutUntil(0); setLoginAttempts(0);
        localStorage.removeItem('admin_lockout');
        clearInterval(timer);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [lockoutUntil]);

  return (
    <AuthContext.Provider value={{ user, loading, error, loginAttempts, lockoutUntil, isLockedOut, getLockoutRemaining, login, logout, hasPermission, isAuthenticated: !!user }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}

export default AuthContext;
