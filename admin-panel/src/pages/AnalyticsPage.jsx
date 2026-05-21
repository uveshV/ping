import { useState, useEffect } from 'react';
import { analyticsApi } from '../services/api';
import { StatCard, PageHeader } from '../components/ui';
import { BarChart3, Globe, Monitor, Users, TrendingUp, Link } from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, BarChart, Bar } from 'recharts';

const CustomTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (<div className="glass-card p-3 text-xs"><p className="text-surface-400 mb-1">{label}</p>{payload.map((p, i) => (<p key={i} className="text-white"><span className="w-2 h-2 rounded-full inline-block mr-1.5" style={{ background: p.color }} />{p.name}: <span className="font-semibold">{p.value?.toLocaleString()}</span></p>))}</div>);
};

export default function AnalyticsPage() {
  const [traffic, setTraffic] = useState({ weeklyTrend: [], peakHours: [] });
  const [realtime, setRealtime] = useState({ liveVisitors: 0, activeSessions: 0 });
  const [geo, setGeo] = useState([]);
  const [devices, setDevices] = useState({ browsers: [], devices: [] });
  const [analyticsSettings, setAnalyticsSettings] = useState({ googleAnalyticsId: '', googleAccountConnected: false, googleSearchConsoleVerified: false });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      analyticsApi.getTraffic(), analyticsApi.getRealtime(), analyticsApi.getGeo(), analyticsApi.getDevices(), analyticsApi.getSettings()
    ]).then(([t, r, g, d, s]) => {
      if (t.success) setTraffic(t);
      if (r.success) setRealtime(r);
      if (g.success) setGeo(g.countries || []);
      if (d.success) setDevices(d);
      if (s.success) setAnalyticsSettings(s.settings || {});
    }).catch(console.error).finally(() => setLoading(false));
  }, []);

  // Poll realtime every 10s
  useEffect(() => {
    const t = setInterval(() => { analyticsApi.getRealtime().then(d => { if (d.success) setRealtime(d); }).catch(() => {}); }, 10000);
    return () => clearInterval(t);
  }, []);

  if (loading) return <div className="flex items-center justify-center h-64"><p className="text-sm text-surface-400 animate-pulse">Loading analytics...</p></div>;

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader title="Traffic & Analytics" description="Real platform traffic analysis from MongoDB" icon={BarChart3} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard title="Live Visitors" value={realtime.liveVisitors?.toLocaleString() || '0'} icon={Users} color="brand" />
        <StatCard title="Active Sessions" value={realtime.activeSessions?.toLocaleString() || '0'} icon={TrendingUp} color="emerald" />
        <StatCard title="Countries" value={geo.length} icon={Globe} color="cyan" />
        <StatCard title="Browsers Tracked" value={devices.browsers?.length || 0} icon={Monitor} color="violet" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-card p-5">
          <h3 className="text-sm font-semibold text-white mb-4">Weekly Traffic Trend</h3>
          <ResponsiveContainer width="100%" height={220}>
            <AreaChart data={traffic.weeklyTrend || []}>
              <defs><linearGradient id="gVisit" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#6366f1" stopOpacity={0.3} /><stop offset="100%" stopColor="#6366f1" stopOpacity={0} /></linearGradient></defs>
              <XAxis dataKey="date" axisLine={false} tickLine={false} tick={{ fill: '#64748b', fontSize: 10 }} />
              <YAxis axisLine={false} tickLine={false} tick={{ fill: '#64748b', fontSize: 10 }} width={40} />
              <Tooltip content={<CustomTooltip />} />
              <Area type="monotone" dataKey="visitors" stroke="#6366f1" fill="url(#gVisit)" strokeWidth={2} name="Visitors" />
              <Area type="monotone" dataKey="sessions" stroke="#06b6d4" fill="none" strokeWidth={2} strokeDasharray="4 4" name="Sessions" />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        <div className="glass-card p-5">
          <h3 className="text-sm font-semibold text-white mb-4">Peak Hours (Chat Sessions)</h3>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={traffic.peakHours || []}>
              <XAxis dataKey="hour" axisLine={false} tickLine={false} tick={{ fill: '#64748b', fontSize: 9 }} interval={3} />
              <YAxis axisLine={false} tickLine={false} tick={{ fill: '#64748b', fontSize: 10 }} width={35} />
              <Tooltip content={<CustomTooltip />} />
              <Bar dataKey="users" fill="#6366f1" radius={[4, 4, 0, 0]} name="Sessions" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="glass-card p-5">
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2"><Monitor className="w-4 h-4 text-brand-400" /> Devices</h3>
          {devices.devices?.length > 0 ? (
            <><ResponsiveContainer width="100%" height={160}><PieChart><Pie data={devices.devices} cx="50%" cy="50%" innerRadius={40} outerRadius={65} dataKey="value" paddingAngle={4} strokeWidth={0}>{devices.devices.map((d, i) => (<Cell key={i} fill={d.color} />))}</Pie></PieChart></ResponsiveContainer>
            <div className="space-y-2 mt-2">{devices.devices.map(d => (<div key={d.name} className="flex items-center justify-between text-xs"><span className="flex items-center gap-2"><span className="w-2 h-2 rounded-full" style={{ background: d.color }} />{d.name}</span><span className="font-semibold text-white">{d.value}%</span></div>))}</div></>
          ) : <p className="text-xs text-surface-500 text-center py-4">No device data</p>}
        </div>

        <div className="glass-card p-5">
          <h3 className="text-sm font-semibold text-white mb-4">Browsers</h3>
          <div className="space-y-3">{(devices.browsers || []).map(b => (<div key={b.name}><div className="flex justify-between text-xs mb-1"><span className="text-surface-400">{b.name}</span><span className="text-white font-semibold">{b.value}%</span></div><div className="w-full h-2 rounded-full bg-surface-800"><div className="h-full rounded-full transition-all duration-1000" style={{ width: `${b.value}%`, background: b.color }} /></div></div>))}</div>
        </div>

        <div className="glass-card p-5">
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2"><Link className="w-4 h-4 text-cyan-400" /> Top Countries</h3>
          <div className="space-y-2.5">{geo.slice(0, 8).map(c => (<div key={c.name} className="flex items-center justify-between p-2 rounded-lg bg-surface-800/30 hover:bg-surface-800/50 transition-colors"><div><p className="text-xs font-medium text-white">{c.name}</p><p className="text-[10px] text-surface-500">{c.visitors?.toLocaleString()} users</p></div><span className="text-xs font-semibold text-brand-400">{c.percentage}%</span></div>))}</div>
        </div>
      </div>

      <div className="glass-card p-5">
        <h3 className="text-sm font-semibold text-white mb-4">Analytics Integration</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl bg-surface-800/40 border border-surface-700/30">
            <div className="flex items-center justify-between mb-2"><span className="text-xs text-surface-400">Google Analytics ID</span><span className={`text-[10px] ${analyticsSettings.googleAccountConnected ? 'text-emerald-400' : 'text-red-400'}`}>{analyticsSettings.googleAccountConnected ? '● Connected' : '● Disconnected'}</span></div>
            <p className="text-sm font-mono text-white">{analyticsSettings.googleAnalyticsId || 'Not configured'}</p>
          </div>
          <div className="p-4 rounded-xl bg-surface-800/40 border border-surface-700/30">
            <div className="flex items-center justify-between mb-2"><span className="text-xs text-surface-400">Search Console</span><span className={`text-[10px] ${analyticsSettings.googleSearchConsoleVerified ? 'text-emerald-400' : 'text-red-400'}`}>{analyticsSettings.googleSearchConsoleVerified ? '● Verified' : '● Not verified'}</span></div>
            <p className="text-sm text-surface-300">{analyticsSettings.googleSearchConsoleVerified ? 'Property verified and linked' : 'Not configured'}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
