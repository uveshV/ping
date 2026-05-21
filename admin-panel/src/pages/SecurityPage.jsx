import { useState, useEffect } from 'react';
import { securityApi } from '../services/api';
import { DataTable, Pagination, StatusBadge, PageHeader } from '../components/ui';
import { usePagination, useSearch } from '../hooks/useAdmin';
import { ShieldCheck, Activity, AlertTriangle, Lock, Users, Search, Globe, Monitor, Clock } from 'lucide-react';

export default function SecurityPage() {
  const [tab, setTab] = useState('audit');
  const [auditLogs, setAuditLogs] = useState([]);
  const [loginHistory, setLoginHistory] = useState([]);
  const [suspicious, setSuspicious] = useState([]);
  const [admins, setAdmins] = useState([]);
  const [searchQ, setSearchQ] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      securityApi.getAuditLogs(), securityApi.getFailedLogins(), securityApi.getSuspicious(), securityApi.getAdminActivity()
    ]).then(([a, l, s, ad]) => {
      if (a.success) setAuditLogs(a.logs || []);
      if (l.success) setLoginHistory(l.logins || []);
      if (s.success) setSuspicious(s.suspicious || []);
      if (ad.success) setAdmins(ad.admins || []);
    }).catch(console.error).finally(() => setLoading(false));
  }, []);

  const filteredAudit = auditLogs.filter(l => !searchQ || l.admin?.toLowerCase().includes(searchQ.toLowerCase()) || l.action?.toLowerCase().includes(searchQ.toLowerCase()));
  const filteredLogin = loginHistory.filter(l => !searchQ || l.admin?.toLowerCase().includes(searchQ.toLowerCase()));
  const auditPag = usePagination(filteredAudit, 10);
  const loginPag = usePagination(filteredLogin, 10);

  const auditColumns = [
    { header: 'Admin', render: (r) => <span className="text-xs font-medium text-white">{r.admin}</span> },
    { header: 'Action', render: (r) => <span className="text-xs text-surface-300 capitalize">{r.action?.replace(/_/g, ' ')}</span> },
    { header: 'Target', render: (r) => <span className="text-xs text-surface-400 font-mono">{r.target || '—'}</span> },
    { header: 'IP', render: (r) => <span className="text-xs text-surface-500 font-mono">{r.ipAddress || '—'}</span> },
    { header: 'Time', render: (r) => <span className="text-xs text-surface-500">{new Date(r.timestamp).toLocaleString('en', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span> },
  ];

  const loginColumns = [
    { header: 'Admin', render: (r) => <span className="text-xs font-medium text-white">{r.admin}</span> },
    { header: 'Status', render: (r) => <StatusBadge status={r.success ? 'active' : 'failed'} /> },
    { header: 'IP', render: (r) => <span className="text-xs text-surface-500 font-mono">{r.ipAddress || '—'}</span> },
    { header: 'Device', render: (r) => <span className="text-xs text-surface-400 truncate max-w-[150px] block">{r.device || '—'}</span> },
    { header: 'Time', render: (r) => <span className="text-xs text-surface-500">{new Date(r.timestamp).toLocaleString('en', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span> },
  ];

  const tabs = [
    { key: 'audit', label: 'Audit Log', icon: Activity, count: auditLogs.length },
    { key: 'logins', label: 'Login History', icon: Lock, count: loginHistory.length },
    { key: 'suspicious', label: 'Suspicious', icon: AlertTriangle, count: suspicious.length },
    { key: 'admins', label: 'Admin Users', icon: Users, count: admins.length },
  ];

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader title="Security & Access" description="Audit logs, login history, and threat monitoring" icon={ShieldCheck} />
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="flex gap-2 flex-wrap">
          {tabs.map(t => (
            <button key={t.key} onClick={() => setTab(t.key)} className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium transition-all ${tab === t.key ? 'bg-brand-600/30 text-brand-300 border border-brand-500/30' : 'bg-surface-800/40 text-surface-400 border border-surface-700/30 hover:text-white'}`}>
              <t.icon className="w-3.5 h-3.5" /> {t.label}
              <span className="px-1.5 py-0.5 rounded-full bg-surface-800 text-[10px]">{t.count}</span>
            </button>
          ))}
        </div>
        <div className="flex-1 relative"><Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-surface-500" /><input type="text" placeholder="Search..." value={searchQ} onChange={e => setSearchQ(e.target.value)} className="input-glass pl-10" /></div>
      </div>

      {loading ? <p className="text-sm text-surface-400 text-center py-8 animate-pulse">Loading security data...</p> : <>
        {tab === 'audit' && (<><DataTable columns={auditColumns} data={auditPag.items} /><Pagination page={auditPag.page} totalPages={auditPag.totalPages} onPageChange={auditPag.setPage} total={auditPag.total} /></>)}
        {tab === 'logins' && (<><DataTable columns={loginColumns} data={loginPag.items} /><Pagination page={loginPag.page} totalPages={loginPag.totalPages} onPageChange={loginPag.setPage} total={loginPag.total} /></>)}
        {tab === 'suspicious' && (
          <div className="space-y-3">
            {suspicious.length === 0 ? <div className="glass-card p-8 text-center"><ShieldCheck className="w-12 h-12 text-emerald-400 mx-auto mb-3" /><h3 className="text-lg font-semibold text-white mb-1">No Threats Detected</h3><p className="text-sm text-surface-400">No suspicious activity found.</p></div> : suspicious.map((s, i) => (
              <div key={s.id || i} className={`glass-card p-4 border-l-4 ${s.severity === 'high' ? 'border-l-red-500' : 'border-l-amber-500'}`}>
                <div className="flex items-center justify-between">
                  <div><p className="text-sm font-medium text-white">{s.type}</p><p className="text-xs text-surface-400">{s.description}</p></div>
                  <div className="flex items-center gap-2"><span className={`text-[10px] font-semibold uppercase ${s.severity === 'high' ? 'text-red-400' : 'text-amber-400'}`}>{s.severity}</span>{s.timestamp && <span className="text-[10px] text-surface-500">{new Date(s.timestamp).toLocaleDateString()}</span>}</div>
                </div>
              </div>
            ))}
          </div>
        )}
        {tab === 'admins' && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {admins.map(a => (
              <div key={a.id} className="glass-card p-4">
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-10 h-10 rounded-xl bg-brand-600/30 flex items-center justify-center text-sm font-bold text-brand-300">{(a.username || '?')[0].toUpperCase()}</div>
                  <div><p className="text-sm font-medium text-white">{a.username}</p><p className="text-[11px] text-surface-500">{a.email}</p></div>
                </div>
                <div className="flex items-center justify-between text-xs"><StatusBadge status={a.status || 'active'} /><span className="text-surface-500 capitalize">{a.role?.replace(/_/g, ' ')}</span></div>
                <div className="flex items-center justify-between text-xs mt-2"><span className={`${a.twoFactorEnabled ? 'text-emerald-400' : 'text-amber-400'}`}>{a.twoFactorEnabled ? '🔐 2FA Enabled' : '⚠️ No 2FA'}</span>{a.lastLogin && <span className="text-surface-500">{new Date(a.lastLogin).toLocaleDateString()}</span>}</div>
              </div>
            ))}
          </div>
        )}
      </>}
    </div>
  );
}
