import { useState, useEffect, useCallback } from 'react';
import { moderationApi } from '../services/api';
import { DataTable, Pagination, StatusBadge, PageHeader } from '../components/ui';
import { usePagination } from '../hooks/useAdmin';
import { Shield, Eye, MessageSquare, AlertTriangle, Radio, Search, Phone } from 'lucide-react';

export default function ModerationPage() {
  const [tab, setTab] = useState('nsfw');
  const [searchQ, setSearchQ] = useState('');
  const [nsfwLogs, setNsfwLogs] = useState([]);
  const [chatLogs, setChatLogs] = useState([]);
  const [callData, setCallData] = useState({ activeCalls: 0, totalToday: 0, flagged: 0 });
  const [flagData, setFlagData] = useState({ flags: [], count: 0 });
  const [loading, setLoading] = useState(true);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [nsfw, chats, calls, flags] = await Promise.all([
        moderationApi.getNsfw(), moderationApi.getChats(), moderationApi.getActiveCalls(), moderationApi.getFlags()
      ]);
      if (nsfw.success) setNsfwLogs(nsfw.logs || []);
      if (chats.success) setChatLogs(chats.logs || []);
      if (calls.success) setCallData(calls);
      if (flags.success) setFlagData(flags);
    } catch (e) { console.error('Moderation fetch:', e); }
    setLoading(false);
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  // Poll active calls
  useEffect(() => {
    if (tab !== 'calls') return;
    const t = setInterval(async () => {
      try { const d = await moderationApi.getActiveCalls(); if (d.success) setCallData(d); } catch {}
    }, 5000);
    return () => clearInterval(t);
  }, [tab]);

  const nsfwFiltered = nsfwLogs.filter(l => !searchQ || (l.user?.username || '').toLowerCase().includes(searchQ.toLowerCase()));
  const chatFiltered = chatLogs.filter(l => !searchQ || (l.sender?.username || '').toLowerCase().includes(searchQ.toLowerCase()));
  const nsfwPag = usePagination(nsfwFiltered, 10);
  const chatPag = usePagination(chatFiltered, 10);

  const nsfwColumns = [
    { header: 'User', render: (r) => (<div className="flex items-center gap-2">{r.user?.avatar ? <img src={r.user.avatar} alt="" className="w-7 h-7 rounded-full border border-surface-700" /> : <div className="w-7 h-7 rounded-full bg-surface-700 flex items-center justify-center text-[10px] font-bold text-white">{(r.user?.username || '?')[0].toUpperCase()}</div>}<div><p className="text-xs font-medium text-white">{r.user?.username || 'Unknown'}</p><p className="text-[10px] text-surface-500">{r.user?.country || ''}</p></div></div>) },
    { header: 'Type', render: (r) => <span className="text-xs text-surface-300 capitalize">{r.type}</span> },
    { header: 'Confidence', render: (r) => (<span className={`text-xs font-mono font-semibold ${parseFloat(r.confidence) > 0.9 ? 'text-red-400' : parseFloat(r.confidence) > 0.8 ? 'text-amber-400' : 'text-cyan-400'}`}>{parseFloat(r.confidence) > 0 ? (parseFloat(r.confidence) * 100).toFixed(0) + '%' : 'N/A'}</span>) },
    { header: 'Action', render: (r) => <StatusBadge status={r.action} /> },
    { header: 'Detection', render: (r) => <span className={`text-[11px] ${r.autoDetected ? 'text-emerald-400' : 'text-surface-500'}`}>{r.autoDetected ? 'Auto' : 'Manual'}</span> },
    { header: 'Time', render: (r) => <span className="text-xs text-surface-500">{new Date(r.timestamp).toLocaleString('en', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span> },
  ];

  const chatColumns = [
    { header: 'Sender', render: (r) => (<div className="flex items-center gap-2">{r.sender?.avatar ? <img src={r.sender.avatar} alt="" className="w-7 h-7 rounded-full border border-surface-700" /> : <div className="w-7 h-7 rounded-full bg-surface-700 flex items-center justify-center text-[10px] font-bold text-white">{(r.sender?.username || '?')[0].toUpperCase()}</div>}<p className="text-xs font-medium text-white">{r.sender?.username || 'Unknown'}</p></div>) },
    { header: 'Flag', render: (r) => <span className="text-xs text-amber-400 capitalize">{r.flagReason}</span> },
    { header: 'Preview', render: (r) => <span className="text-xs text-surface-400 italic truncate max-w-[200px] block">{r.messagePreview}</span> },
    { header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    { header: 'Time', render: (r) => <span className="text-xs text-surface-500">{new Date(r.timestamp).toLocaleString('en', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span> },
  ];

  const tabs = [
    { key: 'nsfw', label: 'NSFW Logs', icon: Eye, count: nsfwLogs.length },
    { key: 'chat', label: 'Chat Reports', icon: MessageSquare, count: chatLogs.length },
    { key: 'calls', label: 'Active Calls', icon: Radio, count: callData.activeCalls },
    { key: 'flags', label: 'Flags', icon: AlertTriangle, count: flagData.count },
  ];

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader title="Chat & Video Moderation" description="Monitor reported content, NSFW detections, and active sessions" icon={Shield} />
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="flex gap-2 flex-wrap">
          {tabs.map(t => (
            <button key={t.key} onClick={() => setTab(t.key)} className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium transition-all ${tab === t.key ? 'bg-brand-600/30 text-brand-300 border border-brand-500/30' : 'bg-surface-800/40 text-surface-400 border border-surface-700/30 hover:text-white'}`}>
              <t.icon className="w-3.5 h-3.5" /> {t.label}
              <span className="px-1.5 py-0.5 rounded-full bg-surface-800 text-[10px]">{t.count}</span>
            </button>
          ))}
        </div>
        <div className="flex-1 relative"><Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-surface-500" /><input type="text" placeholder="Search..." value={searchQ} onChange={(e) => setSearchQ(e.target.value)} className="input-glass pl-10" /></div>
      </div>

      {loading ? <p className="text-sm text-surface-400 text-center py-8 animate-pulse">Loading moderation data...</p> : <>
        {tab === 'nsfw' && (<><DataTable columns={nsfwColumns} data={nsfwPag.items} /><Pagination page={nsfwPag.page} totalPages={nsfwPag.totalPages} onPageChange={nsfwPag.setPage} total={nsfwPag.total} /></>)}
        {tab === 'chat' && (<><DataTable columns={chatColumns} data={chatPag.items} /><Pagination page={chatPag.page} totalPages={chatPag.totalPages} onPageChange={chatPag.setPage} total={chatPag.total} /></>)}
        {tab === 'calls' && (
          <div className="glass-card p-8 text-center">
            <Radio className="w-12 h-12 text-brand-400 mx-auto mb-3 animate-pulse-slow" />
            <h3 className="text-lg font-semibold text-white mb-1">{callData.activeCalls} Active Calls</h3>
            <p className="text-sm text-surface-400">Real-time video call monitoring</p>
            <div className="grid grid-cols-3 gap-4 mt-6 max-w-md mx-auto">
              <div className="p-3 rounded-xl bg-surface-800/40"><p className="text-xl font-bold text-white">{callData.activeCalls}</p><p className="text-[10px] text-surface-500">Active</p></div>
              <div className="p-3 rounded-xl bg-surface-800/40"><p className="text-xl font-bold text-white">{callData.totalToday}</p><p className="text-[10px] text-surface-500">Today</p></div>
              <div className="p-3 rounded-xl bg-surface-800/40"><p className="text-xl font-bold text-amber-400">{callData.flagged}</p><p className="text-[10px] text-surface-500">Flagged</p></div>
            </div>
          </div>
        )}
        {tab === 'flags' && (
          <div className="glass-card p-8 text-center">
            <AlertTriangle className="w-12 h-12 text-amber-400 mx-auto mb-3" />
            <h3 className="text-lg font-semibold text-white mb-1">{flagData.count} Active Flags</h3>
            <p className="text-sm text-surface-400">Moderation flags from automated systems and user reports.</p>
          </div>
        )}
      </>}
    </div>
  );
}
