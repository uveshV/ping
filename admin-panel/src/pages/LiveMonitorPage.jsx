import { useState, useEffect } from 'react';
import { dashboardApi, usersApi } from '../services/api';
import { StatCard, StatusBadge, PageHeader } from '../components/ui';
import { Radio, Users, Phone, MessageSquare, AlertTriangle, Shield, Activity } from 'lucide-react';

export default function LiveMonitorPage() {
  const [live, setLive] = useState({ onlineUsers: 0, activeCalls: 0, activeChats: 0, incomingReports: 0, moderationAlerts: 0 });
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [recentEvents, setRecentEvents] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Initial load
    dashboardApi.getLiveStats().then(data => {
      if (data.success) setLive(data);
    }).catch(console.error).finally(() => setLoading(false));

    // Fetch some online users
    usersApi.getAll({ status: 'all', page: 1, limit: 12 }).then(data => {
      if (data.success) setOnlineUsers((data.users || []).filter(u => u.online).slice(0, 12));
    }).catch(console.error);
  }, []);

  // Poll every 3s
  useEffect(() => {
    let prevReports = 0;
    const timer = setInterval(async () => {
      try {
        const data = await dashboardApi.getLiveStats();
        if (data.success) {
          setLive(data);
          if (data.incomingReports > prevReports && prevReports > 0) {
            setRecentEvents(prev => [{ id: Date.now(), type: 'report', message: 'New report received', time: new Date().toLocaleTimeString() }, ...prev].slice(0, 20));
          }
          if (data.moderationAlerts > prevReports && prevReports > 0) {
            setRecentEvents(prev => [{ id: Date.now() + 1, type: 'alert', message: 'Moderation alert triggered', time: new Date().toLocaleTimeString() }, ...prev].slice(0, 20));
          }
          prevReports = data.incomingReports;
        }
      } catch {}
    }, 3000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader title="Live Monitoring" description="Real-time platform activity and alerts" icon={Radio} actions={<div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/20"><span className="pulse-dot bg-emerald-400" /><span className="text-xs font-medium text-emerald-400">Live</span></div>} />
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <StatCard title="Online Users" value={live.onlineUsers?.toLocaleString() || '0'} icon={Users} color="brand" />
        <StatCard title="Active Calls" value={live.activeCalls || 0} icon={Phone} color="emerald" />
        <StatCard title="Active Chats" value={live.activeChats || 0} icon={MessageSquare} color="cyan" />
        <StatCard title="Pending Reports" value={live.incomingReports || 0} icon={AlertTriangle} color="amber" />
        <StatCard title="Mod Alerts" value={live.moderationAlerts || 0} icon={Shield} color="rose" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-card p-5">
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2"><Users className="w-4 h-4 text-brand-400" /> Online Users ({onlineUsers.length})</h3>
          <div className="space-y-2 max-h-80 overflow-y-auto">
            {onlineUsers.length === 0 ? <p className="text-xs text-surface-500 text-center py-4">No online users found</p> : onlineUsers.map(u => (
              <div key={u.id} className="flex items-center gap-3 p-2.5 rounded-xl bg-surface-800/30 hover:bg-surface-800/50 transition-colors">
                <div className="relative">
                  {u.avatar ? <img src={u.avatar} alt="" className="w-8 h-8 rounded-full border border-surface-700" /> : <div className="w-8 h-8 rounded-full bg-brand-600/30 flex items-center justify-center text-xs font-bold text-brand-300">{(u.username || '?')[0].toUpperCase()}</div>}
                  <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-surface-900" />
                </div>
                <div className="flex-1 min-w-0"><p className="text-xs font-medium text-white truncate">{u.username}</p><p className="text-[10px] text-surface-500">{u.country || 'Unknown'}</p></div>
                <StatusBadge status="online" />
              </div>
            ))}
          </div>
        </div>

        <div className="glass-card p-5">
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2"><Activity className="w-4 h-4 text-amber-400" /> Event Feed</h3>
          <div className="space-y-2 max-h-80 overflow-y-auto">
            {recentEvents.length === 0 ? (
              <div className="text-center py-8"><Activity className="w-8 h-8 text-surface-600 mx-auto mb-2 animate-pulse-slow" /><p className="text-xs text-surface-500">Waiting for events...</p></div>
            ) : recentEvents.map(ev => (
              <div key={ev.id} className={`flex items-center gap-3 p-2.5 rounded-xl animate-slide-up ${ev.type === 'report' ? 'bg-amber-500/5 border border-amber-500/10' : 'bg-red-500/5 border border-red-500/10'}`}>
                {ev.type === 'report' ? <AlertTriangle className="w-4 h-4 text-amber-400" /> : <Shield className="w-4 h-4 text-red-400" />}
                <div className="flex-1"><p className="text-xs text-surface-300">{ev.message}</p></div>
                <span className="text-[10px] text-surface-500 font-mono">{ev.time}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
