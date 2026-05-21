import { useState, useEffect } from 'react';
import { StatCard, StatusBadge } from '../components/ui';
import { dashboardApi } from '../services/api';
import {
  Users, Phone, MessageSquare, AlertTriangle, Ban, Heart,
  Server, Shield, TrendingUp, Activity, Cpu, HardDrive,
  Wifi, Clock, UserPlus, Eye, BarChart3, Radio
} from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, BarChart, Bar } from 'recharts';

const CustomTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="glass-card p-3 text-xs">
      <p className="text-surface-400 mb-1.5 font-medium">{label}</p>
      {payload.map((p, i) => (
        <p key={i} className="text-white flex items-center gap-2">
          <span className="w-2 h-2 rounded-full" style={{ background: p.color }} />
          {p.name}: <span className="font-semibold">{p.value?.toLocaleString()}</span>
        </p>
      ))}
    </div>
  );
};

export default function DashboardPage() {
  const [stats, setStats] = useState(null);
  const [live, setLive] = useState({ onlineUsers: 0, activeCalls: 0, activeChats: 0 });
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(true);

  // Initial load
  useEffect(() => {
    dashboardApi.getOverview().then(data => {
      if (data.success) {
        setStats(data);
        setLive({ onlineUsers: data.onlineUsers, activeCalls: data.activeCalls, activeChats: data.activeChats });
      }
    }).catch(console.error).finally(() => setLoading(false));

    dashboardApi.getAlerts().then(data => {
      if (data.success) setAlerts(data.reports || []);
    }).catch(console.error);
  }, []);

  // Live polling every 5s
  useEffect(() => {
    const timer = setInterval(() => {
      dashboardApi.getLiveStats().then(data => {
        if (data.success) setLive({ onlineUsers: data.onlineUsers, activeCalls: data.activeCalls, activeChats: data.activeChats });
      }).catch(() => {});
    }, 5000);
    return () => clearInterval(timer);
  }, []);

  if (loading || !stats) return (
    <div className="flex items-center justify-center h-64">
      <div className="text-center"><Activity className="w-8 h-8 text-brand-400 mx-auto mb-2 animate-pulse-slow" /><p className="text-sm text-surface-400">Loading dashboard...</p></div>
    </div>
  );

  const recentReports = alerts.slice(0, 5);

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Dashboard Overview</h1>
          <p className="text-sm text-surface-400 mt-0.5">
            Real-time platform metrics • {new Date().toLocaleDateString('en', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/20">
            <span className="pulse-dot bg-emerald-400" />
            <span className="text-xs font-medium text-emerald-400">{stats.serverStatus === 'operational' ? 'All Systems Operational' : 'Degraded'}</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard title="Online Users" value={live.onlineUsers.toLocaleString()} icon={Users} color="brand" />
        <StatCard title="Active Calls" value={live.activeCalls} icon={Phone} color="emerald" />
        <StatCard title="Active Chats" value={live.activeChats} icon={MessageSquare} color="cyan" />
        <StatCard title="Reports Today" value={stats.reportsToday} icon={AlertTriangle} color="rose" />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard title="Bans Today" value={stats.bansToday} icon={Ban} color="rose" />
        <StatCard title="Matches Today" value={(stats.matchesToday || 0).toLocaleString()} icon={Heart} color="violet" />
        <StatCard title="New Users Today" value={stats.newUsersToday} icon={UserPlus} color="emerald" />
        <StatCard title="Moderation Alerts" value={stats.moderationAlerts} icon={Shield} color="amber" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Server health */}
        <div className="glass-card p-5">
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <Server className="w-4 h-4 text-brand-400" /> Server Health
          </h3>
          <div className="space-y-4">
            <div className="pt-2 space-y-2">
              <div className="flex justify-between text-xs">
                <span className="text-surface-500">Total Users</span>
                <span className="text-white font-semibold">{(stats.totalUsers || 0).toLocaleString()}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-surface-500">Active Friends</span>
                <span className="text-white font-medium">{(stats.activeFriends || 0).toLocaleString()}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-surface-500">Status</span>
                <span className="text-emerald-400 font-semibold capitalize">{stats.serverStatus}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Recent reports */}
        <div className="lg:col-span-2 glass-card p-5">
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400" /> Recent Reports
          </h3>
          <div className="space-y-2">
            {recentReports.length === 0 ? (
              <p className="text-xs text-surface-500 text-center py-4">No pending reports</p>
            ) : recentReports.map((report, i) => (
              <div key={report._id || i} className="flex items-center gap-3 p-3 rounded-xl bg-surface-800/30 hover:bg-surface-800/50 transition-colors cursor-pointer group">
                <div className="w-9 h-9 rounded-full bg-surface-700 flex items-center justify-center text-xs font-bold text-white">
                  {(report.reporter?.username || '?')[0].toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-medium text-white">
                    {report.reporter?.username || 'Unknown'}
                    <span className="text-surface-500"> reported </span>
                    {report.reported?.username || 'Unknown'}
                  </p>
                  <p className="text-[11px] text-surface-500 truncate">{report.reason || 'No reason'}</p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={report.priority || 'medium'} />
                  <span className="text-[10px] text-surface-600">
                    {new Date(report.created_at).toLocaleDateString('en', { month: 'short', day: 'numeric' })}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
