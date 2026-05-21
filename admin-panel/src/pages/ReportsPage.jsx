import { useState, useEffect, useCallback } from 'react';
import { reportsApi } from '../services/api';
import { DataTable, Pagination, StatusBadge, PageHeader, Modal } from '../components/ui';
import { useModal } from '../hooks/useAdmin';
import { AlertTriangle, Search, Eye, Ban, XCircle, Shield, MessageSquare, Phone, Clock, AlertOctagon, Timer, UserX } from 'lucide-react';

const CATEGORY_LABELS = { nudity: '🔞 Nudity / NSFW', fake_camera: '📹 Fake Camera', spam: '📧 Spam', harassment: '😤 Harassment', abuse: '⚠️ Abuse', underage: '🔒 Underage', violence: '🚨 Violence', bot_fake: '🤖 Bot / Fake', other: '📋 Other' };
const BAN_DURATIONS = [{ label: '1 hour', hours: 1 }, { label: '6 hours', hours: 6 }, { label: '12 hours', hours: 12 }, { label: '24 hours', hours: 24 }, { label: '3 days', hours: 72 }, { label: '7 days', hours: 168 }, { label: '30 days', hours: 720 }];

export default function ReportsPage() {
  const [reports, setReports] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const detailModal = useModal();
  const actionModal = useModal();
  const [selectedAction, setSelectedAction] = useState(null);
  const [adminNotes, setAdminNotes] = useState('');
  const [banDuration, setBanDuration] = useState(24);
  const [actionLoading, setActionLoading] = useState(false);

  const fetchReports = useCallback(async () => {
    setLoading(true);
    try {
      const data = await reportsApi.getAll({ status: statusFilter, search: searchQuery, page, limit: 10 });
      if (data.success) { setReports(data.reports || []); setTotal(data.total || 0); setTotalPages(data.totalPages || 1); }
    } catch (e) { console.error('Fetch reports:', e); }
    setLoading(false);
  }, [statusFilter, searchQuery, page]);

  useEffect(() => { fetchReports(); }, [fetchReports]);

  const pendingCount = reports.filter(r => r.status === 'pending').length;
  const criticalCount = reports.filter(r => r.priority === 'critical').length;

  const handleAction = (report, action) => { setSelectedAction({ report, action }); setAdminNotes(''); setBanDuration(24); actionModal.open(); };

  const confirmAction = async () => {
    if (!selectedAction) return;
    setActionLoading(true);
    try {
      const { report, action } = selectedAction;
      if (action === 'dismiss') await reportsApi.dismiss(report.id, { notes: adminNotes });
      else if (action === 'warn') await reportsApi.warn(report.id, { notes: adminNotes });
      else if (action === 'temp_ban') await reportsApi.tempBan(report.id, { notes: adminNotes, duration: banDuration });
      else if (action === 'perma_ban') await reportsApi.permaBan(report.id, { notes: adminNotes });
      actionModal.close(); fetchReports();
    } catch (e) { console.error('Action error:', e); }
    setActionLoading(false);
  };

  const priorityColors = { critical: 'text-red-400 bg-red-500/10 border-red-500/20', high: 'text-amber-400 bg-amber-500/10 border-amber-500/20', medium: 'text-cyan-400 bg-cyan-500/10 border-cyan-500/20', low: 'text-surface-400 bg-surface-600/10 border-surface-600/20' };
  const actionColors = { dismiss: { bg: 'bg-surface-700/50', text: 'text-surface-300', label: 'Dismiss' }, warn: { bg: 'bg-amber-500/10', text: 'text-amber-400', label: 'Warn User' }, temp_ban: { bg: 'bg-orange-500/10', text: 'text-orange-400', label: 'Temp Ban' }, perma_ban: { bg: 'bg-red-500/10', text: 'text-red-400', label: 'Permanent Ban' } };

  const columns = [
    {
      header: 'Reporter → Reported', render: (row) => (
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-full bg-surface-700 flex items-center justify-center text-[10px] font-bold text-white">{(row.reporter?.username || '?')[0].toUpperCase()}</div>
          <span className="text-xs text-surface-400">→</span>
          <div className="w-7 h-7 rounded-full bg-red-900/30 flex items-center justify-center text-[10px] font-bold text-red-300">{(row.reported?.username || '?')[0].toUpperCase()}</div>
          <div><p className="text-xs font-medium text-white">{row.reported?.username || 'Unknown'}</p><p className="text-[10px] text-surface-500">by {row.reporter?.username || 'Unknown'}</p></div>
        </div>
      )
    },
    { header: 'Category', render: (row) => (<div><p className="text-xs text-surface-300">{CATEGORY_LABELS[row.category] || row.reason || 'Unknown'}</p>{row.description && <p className="text-[10px] text-surface-500 mt-0.5 truncate max-w-[150px]" title={row.description}>{row.description}</p>}<div className="flex items-center gap-1 mt-1">{row.chat_type === 'video' ? <Phone className="w-3 h-3 text-surface-500" /> : <MessageSquare className="w-3 h-3 text-surface-500" />}<span className="text-[10px] text-surface-500">{row.chat_type || 'text'}</span></div></div>) },
    { header: 'Priority', render: (row) => (<span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${priorityColors[row.priority] || priorityColors.medium}`}>{row.priority === 'critical' && '🔴 '}{row.priority || 'medium'}</span>) },
    { header: 'Status', render: (row) => <StatusBadge status={row.status || 'pending'} /> },
    { header: 'Date', render: (row) => (<span className="text-xs text-surface-500 flex items-center gap-1"><Clock className="w-3 h-3" />{new Date(row.created_at).toLocaleDateString('en', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>) },
    {
      header: 'Actions', render: (row) => (
        <div className="flex items-center gap-1">
          <button onClick={(e) => { e.stopPropagation(); detailModal.open(row); }} className="p-1.5 rounded-lg hover:bg-brand-500/20 text-surface-500 hover:text-brand-400 transition-colors" title="View Details"><Eye className="w-3.5 h-3.5" /></button>
          {row.status === 'pending' && <>
            <button onClick={(e) => { e.stopPropagation(); handleAction(row, 'dismiss'); }} className="p-1.5 rounded-lg hover:bg-surface-700/50 text-surface-500 hover:text-white transition-colors" title="Dismiss"><XCircle className="w-3.5 h-3.5" /></button>
            <button onClick={(e) => { e.stopPropagation(); handleAction(row, 'warn'); }} className="p-1.5 rounded-lg hover:bg-amber-500/20 text-surface-500 hover:text-amber-400 transition-colors" title="Warn"><AlertTriangle className="w-3.5 h-3.5" /></button>
            <button onClick={(e) => { e.stopPropagation(); handleAction(row, 'temp_ban'); }} className="p-1.5 rounded-lg hover:bg-orange-500/20 text-surface-500 hover:text-orange-400 transition-colors" title="Temp Ban"><Timer className="w-3.5 h-3.5" /></button>
            <button onClick={(e) => { e.stopPropagation(); handleAction(row, 'perma_ban'); }} className="p-1.5 rounded-lg hover:bg-red-500/20 text-surface-500 hover:text-red-400 transition-colors" title="Permanent Ban"><Ban className="w-3.5 h-3.5" /></button>
          </>}
        </div>
      )
    },
  ];

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader title="Report System" description={`${total} total reports`} icon={AlertTriangle} actions={<div className="flex items-center gap-2">{criticalCount > 0 && <span className="badge-danger flex items-center gap-1"><AlertOctagon className="w-3 h-3" /> {criticalCount} Critical</span>}<span className="badge-warning"><AlertTriangle className="w-3 h-3" /> {pendingCount} Pending</span></div>} />

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="flex-1 relative"><Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-surface-500" /><input type="text" placeholder="Search reports..." value={searchQuery} onChange={(e) => { setSearchQuery(e.target.value); setPage(1); }} className="input-glass pl-10" /></div>
        <div className="flex gap-2 flex-wrap">
          {['all', 'pending', 'warned', 'temp_banned', 'permanently_banned', 'dismissed'].map(s => (
            <button key={s} onClick={() => { setStatusFilter(s); setPage(1); }} className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${statusFilter === s ? 'bg-brand-500/20 text-brand-400 border border-brand-500/30' : 'text-surface-400 hover:text-white hover:bg-surface-800/50 border border-transparent'}`}>{s === 'all' ? 'All' : s.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}</button>
          ))}
        </div>
      </div>

      {loading ? <div className="flex items-center justify-center h-40"><p className="text-sm text-surface-400 animate-pulse">Loading reports...</p></div> : <DataTable columns={columns} data={reports} />}
      {totalPages > 1 && <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />}

      {/* Detail Modal */}
      <Modal isOpen={detailModal.isOpen} onClose={detailModal.close} title="Report Details" size="lg">
        {detailModal.data && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-surface-800/40 border border-surface-700/30">
                <p className="text-[10px] text-surface-500 uppercase mb-2">Reporter</p>
                <div className="flex items-center gap-2"><div className="w-8 h-8 rounded-full bg-surface-700 flex items-center justify-center text-xs font-bold">{(detailModal.data.reporter?.username || '?')[0].toUpperCase()}</div><div><p className="text-sm font-medium text-white">{detailModal.data.reporter?.username}</p><p className="text-[10px] text-surface-500">ID: {detailModal.data.reporter?.id}</p></div></div>
              </div>
              <div className="p-4 rounded-xl bg-red-900/10 border border-red-500/10">
                <p className="text-[10px] text-surface-500 uppercase mb-2">Reported User</p>
                <div className="flex items-center gap-2"><div className="w-8 h-8 rounded-full bg-red-900/30 flex items-center justify-center text-xs font-bold text-red-300">{(detailModal.data.reported?.username || '?')[0].toUpperCase()}</div><div><p className="text-sm font-medium text-red-300">{detailModal.data.reported?.username}</p><p className="text-[10px] text-surface-500">ID: {detailModal.data.reported?.id}</p></div></div>
              </div>
            </div>
            <div className="p-4 rounded-xl bg-surface-800/40 border border-surface-700/30">
              <p className="text-[10px] text-surface-500 uppercase mb-1">Category</p>
              <p className="text-sm font-medium text-white">{CATEGORY_LABELS[detailModal.data.category] || detailModal.data.reason || 'Unknown'}</p>
              {detailModal.data.description && <><p className="text-[10px] text-surface-500 uppercase mt-3 mb-1">Description</p><p className="text-xs text-surface-300">{detailModal.data.description}</p></>}
              <div className="flex items-center gap-4 mt-3">
                <div><span className="text-[10px] text-surface-500">Type: </span><span className="text-xs text-surface-300">{detailModal.data.chat_type || 'text'}</span></div>
                <div><span className="text-[10px] text-surface-500">Priority: </span><span className={`text-xs font-semibold ${priorityColors[detailModal.data.priority]?.split(' ')[0] || 'text-cyan-400'}`}>{detailModal.data.priority}</span></div>
                <div><span className="text-[10px] text-surface-500">Status: </span><StatusBadge status={detailModal.data.status} /></div>
              </div>
            </div>
            {detailModal.data.admin_notes && <div className="p-4 rounded-xl bg-surface-800/40 border border-surface-700/30"><p className="text-[10px] text-surface-500 uppercase mb-1">Admin Notes</p><p className="text-xs text-surface-300">{detailModal.data.admin_notes}</p></div>}
            {detailModal.data.status === 'pending' && (
              <div className="flex flex-wrap gap-2 pt-2 border-t border-surface-800/50">
                <button onClick={() => { detailModal.close(); handleAction(detailModal.data, 'dismiss'); }} className="btn-ghost"><XCircle className="w-3.5 h-3.5 mr-1.5" /> Dismiss</button>
                <button onClick={() => { detailModal.close(); handleAction(detailModal.data, 'warn'); }} className="btn-ghost text-amber-400 border border-amber-500/20"><AlertTriangle className="w-3.5 h-3.5 mr-1.5" /> Warn</button>
                <button onClick={() => { detailModal.close(); handleAction(detailModal.data, 'temp_ban'); }} className="btn-ghost text-orange-400 border border-orange-500/20"><Timer className="w-3.5 h-3.5 mr-1.5" /> Temp Ban</button>
                <button onClick={() => { detailModal.close(); handleAction(detailModal.data, 'perma_ban'); }} className="btn-glow-danger text-xs"><Ban className="w-3.5 h-3.5 mr-1.5" /> Permanent Ban</button>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Action Confirmation Modal */}
      <Modal isOpen={actionModal.isOpen} onClose={actionModal.close} title={`Confirm: ${selectedAction ? actionColors[selectedAction.action]?.label : ''}`} size="md">
        {selectedAction && (
          <div className="space-y-4">
            <div className={`p-3 rounded-xl border ${actionColors[selectedAction.action]?.bg} ${selectedAction.action === 'perma_ban' ? 'border-red-500/20' : selectedAction.action === 'temp_ban' ? 'border-orange-500/20' : selectedAction.action === 'warn' ? 'border-amber-500/20' : 'border-surface-700/30'}`}>
              <p className={`text-sm font-medium ${actionColors[selectedAction.action]?.text}`}>
                {selectedAction.action === 'dismiss' && '✕ Dismiss this report — no action taken on user'}
                {selectedAction.action === 'warn' && '⚠️ Send a warning to the user — they will be notified in real-time'}
                {selectedAction.action === 'temp_ban' && '⏱️ Temporarily ban user — they will be disconnected immediately'}
                {selectedAction.action === 'perma_ban' && '🚫 Permanently ban user — all sessions will be terminated'}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-surface-800/40 border border-surface-700/30">
              <p className="text-xs text-surface-300">Target: <span className="font-semibold text-white">{selectedAction.report.reported?.username || 'Unknown'}</span> <span className="text-surface-500">(ID: {selectedAction.report.reported?.id})</span></p>
              <p className="text-xs text-surface-400 mt-1">Category: {CATEGORY_LABELS[selectedAction.report.category] || selectedAction.report.reason}</p>
            </div>
            {selectedAction.action === 'temp_ban' && (
              <div>
                <label className="text-xs text-surface-400 mb-2 block">Ban Duration</label>
                <div className="grid grid-cols-4 gap-2">
                  {BAN_DURATIONS.map(d => (
                    <button key={d.hours} onClick={() => setBanDuration(d.hours)} className={`px-2 py-1.5 rounded-lg text-xs font-medium transition-all ${banDuration === d.hours ? 'bg-orange-500/20 text-orange-400 border border-orange-500/30' : 'bg-surface-800/40 text-surface-400 border border-surface-700/30 hover:text-white'}`}>{d.label}</button>
                  ))}
                </div>
              </div>
            )}
            <div>
              <label className="text-xs text-surface-400 mb-1 block">Admin Notes</label>
              <textarea placeholder="Reason for this action..." value={adminNotes} onChange={(e) => setAdminNotes(e.target.value)} className="input-glass h-20 resize-none" />
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={actionModal.close} className="btn-ghost" disabled={actionLoading}>Cancel</button>
              <button onClick={confirmAction} disabled={actionLoading} className={selectedAction.action === 'perma_ban' ? 'btn-glow-danger' : selectedAction.action === 'temp_ban' ? 'px-4 py-2 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 text-white text-xs font-semibold hover:opacity-90 transition-opacity' : 'btn-glow'}>
                {actionLoading ? 'Processing...' : `Confirm ${actionColors[selectedAction.action]?.label}`}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
