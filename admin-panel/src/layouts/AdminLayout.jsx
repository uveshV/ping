import { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import {
  LayoutDashboard, Users, AlertTriangle, Shield, BarChart3, Settings,
  FileText, DollarSign, Activity, LogOut, Menu, X, ChevronDown,
  Eye, Lock, Bell, Search, Moon, Sun, Newspaper, Radio,
  UserCog, Gauge, ShieldAlert, ChevronRight
} from 'lucide-react';

const NAV_ITEMS = [
  { path: '/admin', icon: LayoutDashboard, label: 'Dashboard', permission: null },
  { path: '/admin/users', icon: Users, label: 'Users', permission: 'view_users' },
  { path: '/admin/reports', icon: AlertTriangle, label: 'Reports', permission: 'view_reports', badge: 5 },
  { path: '/admin/moderation', icon: Shield, label: 'Moderation', permission: 'view_moderation' },
  { path: '/admin/live', icon: Radio, label: 'Live Monitor', permission: 'view_live' },
  { path: '/admin/analytics', icon: BarChart3, label: 'Analytics', permission: 'view_analytics' },
  { path: '/admin/adsense', icon: DollarSign, label: 'AdSense', permission: 'manage_settings' },
  { path: '/admin/blog', icon: Newspaper, label: 'Blog / CMS', permission: 'manage_settings' },
  { path: '/admin/settings', icon: Settings, label: 'Settings', permission: 'manage_settings' },
  { path: '/admin/security', icon: ShieldAlert, label: 'Security', permission: 'view_security' },
];

export default function AdminLayout({ children }) {
  const { user, logout, hasPermission } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [notifications] = useState(3);
  const sidebarRef = useRef(null);

  // Close sidebar on route change (mobile)
  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  // Close sidebar on outside click (mobile)
  useEffect(() => {
    const handler = (e) => {
      if (sidebarOpen && sidebarRef.current && !sidebarRef.current.contains(e.target)) {
        setSidebarOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [sidebarOpen]);

  const handleLogout = () => {
    logout();
    navigate('/admin/login');
  };

  const filteredNav = NAV_ITEMS.filter(item =>
    !item.permission || hasPermission(item.permission)
  );

  const isActive = (path) => {
    if (path === '/admin') return location.pathname === '/admin';
    return location.pathname.startsWith(path);
  };

  return (
    <div className="flex h-screen overflow-hidden bg-surface-950">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden animate-fade-in" />
      )}

      {/* Sidebar */}
      <aside
        ref={sidebarRef}
        className={`
          fixed lg:static inset-y-0 left-0 z-50
          flex flex-col
          bg-surface-900/95 backdrop-blur-2xl border-r border-surface-800/50
          transition-all duration-300 ease-out
          ${sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}
          ${collapsed ? 'w-20' : 'w-72'}
        `}
      >
        {/* Logo */}
        <div className="flex items-center justify-between h-16 px-4 border-b border-surface-800/50">
          {!collapsed && (
            <div className="flex items-center gap-3 animate-fade-in">
              <div className="w-9 h-9 rounded-xl bg-gradient-brand flex items-center justify-center shadow-glow-sm">
                <Gauge className="w-5 h-5 text-white" />
              </div>
              <div>
                <h1 className="text-sm font-bold text-white tracking-tight">PingChat</h1>
                <p className="text-[10px] text-surface-500 font-medium uppercase tracking-widest">Admin Panel</p>
              </div>
            </div>
          )}
          {collapsed && (
            <div className="mx-auto w-9 h-9 rounded-xl bg-gradient-brand flex items-center justify-center shadow-glow-sm">
              <Gauge className="w-5 h-5 text-white" />
            </div>
          )}
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 rounded-lg hover:bg-surface-800 text-surface-400 hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Nav */}
        <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-1">
          {filteredNav.map(({ path, icon: Icon, label, badge }) => (
            <button
              key={path}
              onClick={() => navigate(path)}
              className={`
                w-full sidebar-link group relative
                ${isActive(path) ? 'active' : ''}
              `}
              title={collapsed ? label : undefined}
            >
              <Icon className={`w-5 h-5 flex-shrink-0 ${isActive(path) ? 'text-brand-400' : ''}`} />
              {!collapsed && (
                <>
                  <span className="flex-1 text-left">{label}</span>
                  {badge && (
                    <span className="ml-auto px-2 py-0.5 text-[10px] font-bold rounded-full bg-red-500/20 text-red-400 border border-red-500/30">
                      {badge}
                    </span>
                  )}
                </>
              )}
              {collapsed && badge && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-red-500 text-[9px] text-white font-bold flex items-center justify-center">
                  {badge}
                </span>
              )}
            </button>
          ))}
        </nav>

        {/* Collapse toggle (desktop) */}
        <div className="hidden lg:flex justify-center py-2 border-t border-surface-800/50">
          <button
            onClick={() => setCollapsed(!collapsed)}
            className="p-2 rounded-lg hover:bg-surface-800 text-surface-500 hover:text-white transition-colors"
          >
            <ChevronRight className={`w-4 h-4 transition-transform duration-300 ${collapsed ? '' : 'rotate-180'}`} />
          </button>
        </div>

        {/* User section */}
        <div className="border-t border-surface-800/50 p-3">
          {!collapsed ? (
            <div className="flex items-center gap-3 p-2 rounded-xl hover:bg-surface-800/40 transition-colors cursor-pointer group">
              <div className="w-9 h-9 rounded-full bg-brand-600/30 flex items-center justify-center border border-brand-500/30">
                <UserCog className="w-4 h-4 text-brand-400" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-white truncate">{user?.username}</p>
                <p className="text-[11px] text-surface-500 capitalize">{user?.role?.replace('_', ' ')}</p>
              </div>
              <button
                onClick={handleLogout}
                className="p-1.5 rounded-lg opacity-0 group-hover:opacity-100 hover:bg-red-500/20 text-surface-500 hover:text-red-400 transition-all"
                title="Logout"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              onClick={handleLogout}
              className="w-full flex justify-center p-2 rounded-lg hover:bg-red-500/20 text-surface-500 hover:text-red-400 transition-colors"
              title="Logout"
            >
              <LogOut className="w-5 h-5" />
            </button>
          )}
        </div>
      </aside>

      {/* Main content */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top navbar */}
        <header className="h-16 border-b border-surface-800/50 bg-surface-900/60 backdrop-blur-xl flex items-center justify-between px-4 lg:px-6 z-30">
          <div className="flex items-center gap-4">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-xl hover:bg-surface-800 text-surface-400 hover:text-white transition-colors"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Search bar */}
            <div className="hidden md:flex items-center gap-2 px-4 py-2 rounded-xl bg-surface-800/40 border border-surface-700/30 w-80 transition-all focus-within:border-brand-500/40 focus-within:ring-2 focus-within:ring-brand-500/10">
              <Search className="w-4 h-4 text-surface-500" />
              <input
                type="text"
                placeholder="Search users, reports, logs..."
                className="bg-transparent text-sm text-white placeholder-surface-500 outline-none flex-1"
              />
              <kbd className="hidden lg:inline-flex px-1.5 py-0.5 text-[10px] font-mono text-surface-500 bg-surface-800 rounded border border-surface-700">⌘K</kbd>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Server status */}
            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/20">
              <span className="pulse-dot bg-emerald-400" />
              <span className="text-xs font-medium text-emerald-400">Live</span>
            </div>

            {/* Notifications */}
            <button className="relative p-2 rounded-xl hover:bg-surface-800 text-surface-400 hover:text-white transition-colors">
              <Bell className="w-5 h-5" />
              {notifications > 0 && (
                <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-red-500 text-[9px] text-white font-bold flex items-center justify-center animate-pulse-slow">
                  {notifications}
                </span>
              )}
            </button>

            {/* Admin avatar */}
            <div className="hidden sm:flex items-center gap-2 ml-2 pl-3 border-l border-surface-700/50">
              <div className="w-8 h-8 rounded-full bg-brand-600/30 flex items-center justify-center border border-brand-500/30">
                <UserCog className="w-4 h-4 text-brand-400" />
              </div>
              <div className="hidden md:block">
                <p className="text-xs font-semibold text-white">{user?.username}</p>
                <p className="text-[10px] text-surface-500 capitalize">{user?.role?.replace('_', ' ')}</p>
              </div>
            </div>
          </div>
        </header>

        {/* Page content */}
        <main className="flex-1 overflow-y-auto p-4 lg:p-6 bg-gradient-dark">
          {children}
        </main>
      </div>
    </div>
  );
}
