import { useState, useEffect, useCallback } from 'react';
import { usersApi } from '../services/api';
import { DataTable, Pagination, StatusBadge, PageHeader, Modal } from '../components/ui';
import { useModal } from '../hooks/useAdmin';
import {
  Users, Search, UserX, Shield, Ban, AlertTriangle, VolumeX, Unlink, Eye, Globe, Calendar, Heart
} from 'lucide-react';

export default function UsersPage() {
  const [users, setUsers] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const profileModal = useModal();
  const actionModal = useModal();
  const [selectedAction, setSelectedAction] = useState(null);
  const [actionReason, setActionReason] = useState('');
  const [banDuration, setBanDuration] = useState(24);

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    try {
      const data = await usersApi.getAll({ search: query, status: statusFilter, page, limit: 12 });
      if (data.success) { setUsers(data.users || []); setTotal(data.total || 0); setTotalPages(data.totalPages || 1); }
    } catch (e) { console.error('Fetch users:', e); }
    setLoading(false);
  }, [query, statusFilter, page]);

  useEffect(() => { fetchUsers(); }, [fetchUsers]);

  const handleAction = (user, action) => { setSelectedAction({ user, action }); setActionReason(''); actionModal.open(); };

  const confirmAction = async () => {
    if (!selectedAction) return;
    const { user, action } = selectedAction;
    try {
      const payload = { reason: actionReason };
      if (action === 'temp-ban') payload.duration = banDuration;
      if (action === 'warn') await usersApi.warn(user.id, payload);
      else if (action === 'mute') await usersApi.mute(user.id, payload);
      else if (action === 'temp-ban') await usersApi.tempBan(user.id, payload);
      else if (action === 'ban') await usersApi.permaBan(user.id);
      else if (action === 'unblock') await usersApi.unblock(user.id);
      else if (action === 'unban') await usersApi.unban(user.id);
      else if (action === 'force-disconnect') await usersApi.forceDisconnect(user.id);
      actionModal.close();
      fetchUsers();
    } catch (e) { console.error('Action error:', e); }
  };

  const columns = [
    { header: 'User', render: (row) => (
      <div className="flex items-center gap-3">
        <div className="relative">
          {row.avatar ? <img src={row.avatar} alt="" className="w-9 h-9 rounded-full border border-surface-700" /> : <div className="w-9 h-9 rounded-full bg-brand-600/30 flex items-center justify-center text-xs font-bold text-brand-300">{(row.username || '?')[0].toUpperCase()}</div>}
          {row.online && <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-400 border-2 border-surface-900" />}
        </div>
        <div><p className="text-sm font-medium text-white">{row.username}</p><p className="text-[11px] text-surface-500">{row.email || (row.isGuest ? 'Guest' : '')}</p></div>
      </div>
    )},
    { header: 'Status', render: (row) => <StatusBadge status={row.status} /> },
    { header: 'Country', render: (row) => <span className="text-xs text-surface-300 flex items-center gap-1.5"><Globe className="w-3 h-3 text-surface-500" />{row.country || '—'}</span> },
    { header: 'Friends', render: (row) => <span className="text-xs text-surface-300">{row.friendCount}</span> },
    { header: 'Reports', render: (row) => <span className={`text-xs font-medium ${row.reportCount > 0 ? 'text-amber-400' : 'text-surface-500'}`}>{row.reportCount}</span> },
    { header: 'Joined', render: (row) => <span className="text-xs text-surface-500">{new Date(row.createdAt).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' })}</span> },
    { header: 'Actions', render: (row) => (
      <div className="flex items-center gap-1">
        <button onClick={(e) => { e.stopPropagation(); profileModal.open(row); }} className="p-1.5 rounded-lg hover:bg-brand-500/20 text-surface-500 hover:text-brand-400 transition-colors" title="View"><Eye className="w-3.5 h-3.5" /></button>
        <button onClick={(e) => { e.stopPropagation(); handleAction(row, 'warn'); }} className="p-1.5 rounded-lg hover:bg-amber-500/20 text-surface-500 hover:text-amber-400 transition-colors" title="Warn"><AlertTriangle className="w-3.5 h-3.5" /></button>
        <button onClick={(e) => { e.stopPropagation(); handleAction(row, 'mute'); }} className="p-1.5 rounded-lg hover:bg-cyan-500/20 text-surface-500 hover:text-cyan-400 transition-colors" title="Mute"><VolumeX className="w-3.5 h-3.5" /></button>
        <button onClick={(e) => { e.stopPropagation(); handleAction(row, 'ban'); }} className="p-1.5 rounded-lg hover:bg-red-500/20 text-surface-500 hover:text-red-400 transition-colors" title="Ban"><Ban className="w-3.5 h-3.5" /></button>
      </div>
    )},
  ];

  const statuses = ['all', 'active', 'warned', 'muted', 'banned'];

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader title="User Management" description={`${total} registered users`} icon={Users} />
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="flex-1 relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-surface-500" />
          <input type="text" placeholder="Search users by name, email..." value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} className="input-glass pl-10" />
        </div>
        <div className="flex gap-2 flex-wrap">
          {statuses.map(s => (
            <button key={s} onClick={() => { setStatusFilter(s); setPage(1); }} className={`px-3 py-2 rounded-xl text-xs font-medium transition-all ${statusFilter === s ? 'bg-brand-600/30 text-brand-300 border border-brand-500/30' : 'bg-surface-800/40 text-surface-400 border border-surface-700/30 hover:text-white hover:border-surface-600'}`}>
              {s === 'all' ? 'All' : s.charAt(0).toUpperCase() + s.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {loading ? <div className="text-center py-8"><p className="text-sm text-surface-400 animate-pulse">Loading users...</p></div> : <DataTable columns={columns} data={users} onRowClick={profileModal.open} />}
      <Pagination page={page} totalPages={totalPages} onPageChange={setPage} total={total} />

      <Modal isOpen={profileModal.isOpen} onClose={profileModal.close} title="User Profile" size="lg">
        {profileModal.data && (
          <div className="space-y-4">
            <div className="flex items-center gap-4">
              <div className="relative">
                {profileModal.data.avatar ? <img src={profileModal.data.avatar} alt="" className="w-16 h-16 rounded-2xl border-2 border-surface-700" /> : <div className="w-16 h-16 rounded-2xl bg-brand-600/30 flex items-center justify-center text-xl font-bold text-brand-300">{(profileModal.data.username || '?')[0].toUpperCase()}</div>}
                {profileModal.data.online && <span className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-emerald-400 border-2 border-surface-900" />}
              </div>
              <div>
                <h3 className="text-lg font-bold text-white">{profileModal.data.username}</h3>
                <p className="text-sm text-surface-400">{profileModal.data.email || 'No email'}</p>
                <div className="flex items-center gap-2 mt-1"><StatusBadge status={profileModal.data.status} />{profileModal.data.isGuest && <span className="badge-neutral">Guest</span>}</div>
              </div>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {[{ label: 'Country', value: profileModal.data.country, icon: Globe }, { label: 'Age', value: profileModal.data.age, icon: Calendar }, { label: 'Friends', value: profileModal.data.friendCount, icon: Users }, { label: 'Loves', value: profileModal.data.loveCount, icon: Heart }].map(({ label, value, icon: Icon }) => (
                <div key={label} className="p-3 rounded-xl bg-surface-800/40 border border-surface-700/30">
                  <div className="flex items-center gap-1.5 mb-1"><Icon className="w-3 h-3 text-surface-500" /><span className="text-[10px] text-surface-500 uppercase tracking-wider">{label}</span></div>
                  <p className="text-sm font-semibold text-white">{value || '—'}</p>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded-xl bg-surface-800/40 border border-surface-700/30"><span className="text-[10px] text-surface-500 uppercase tracking-wider">Reports</span><p className="text-sm font-semibold text-amber-400">{profileModal.data.reportCount}</p></div>
              <div className="p-3 rounded-xl bg-surface-800/40 border border-surface-700/30"><span className="text-[10px] text-surface-500 uppercase tracking-wider">Mod History</span><p className="text-sm font-semibold text-white">{profileModal.data.moderationHistory}</p></div>
            </div>
            <div className="flex flex-wrap gap-2 pt-2">
              <button onClick={() => { profileModal.close(); handleAction(profileModal.data, 'warn'); }} className="btn-ghost text-amber-400 border border-amber-500/20"><AlertTriangle className="w-3.5 h-3.5 mr-1.5" /> Warn</button>
              <button onClick={() => { profileModal.close(); handleAction(profileModal.data, 'mute'); }} className="btn-ghost text-cyan-400 border border-cyan-500/20"><VolumeX className="w-3.5 h-3.5 mr-1.5" /> Mute</button>
              <button onClick={() => { profileModal.close(); handleAction(profileModal.data, 'temp-ban'); }} className="btn-ghost text-amber-400 border border-amber-500/20"><Ban className="w-3.5 h-3.5 mr-1.5" /> Temp Ban</button>
              <button onClick={() => { profileModal.close(); handleAction(profileModal.data, 'ban'); }} className="btn-glow-danger text-xs"><Ban className="w-3.5 h-3.5 mr-1.5" /> Permanent Ban</button>
              <button onClick={() => { profileModal.close(); handleAction(profileModal.data, 'unban'); }} className="btn-glow-success text-xs"><Unlink className="w-3.5 h-3.5 mr-1.5" /> Unban</button>
              <button onClick={() => { profileModal.close(); handleAction(profileModal.data, 'unblock'); }} className="btn-ghost text-emerald-400 border border-emerald-500/20"><Unlink className="w-3.5 h-3.5 mr-1.5" /> Unblock</button>
              <button onClick={() => { profileModal.close(); handleAction(profileModal.data, 'force-disconnect'); }} className="btn-ghost text-red-400 border border-red-500/20"><Unlink className="w-3.5 h-3.5 mr-1.5" /> Force Disconnect</button>
            </div>
          </div>
        )}
      </Modal>

      <Modal isOpen={actionModal.isOpen} onClose={actionModal.close} title="Confirm Action" size="sm">
        {selectedAction && (
          <div className="space-y-4">
            <p className="text-sm text-surface-300">Are you sure you want to <span className="font-semibold text-white">{selectedAction.action}</span> user <span className="font-semibold text-brand-400">{selectedAction.user.username}</span>?</p>
            {['warn', 'mute', 'temp-ban'].includes(selectedAction.action) && <textarea placeholder="Reason..." value={actionReason} onChange={(e) => setActionReason(e.target.value)} className="input-glass h-20 resize-none" />}
            {selectedAction.action === 'temp-ban' && (
              <div><label className="text-xs text-surface-400 mb-1 block">Duration (hours)</label><input type="number" value={banDuration} onChange={(e) => setBanDuration(parseInt(e.target.value))} className="input-glass w-32" /></div>
            )}
            <div className="flex justify-end gap-2">
              <button onClick={actionModal.close} className="btn-ghost">Cancel</button>
              <button onClick={confirmAction} className={selectedAction.action === 'ban' ? 'btn-glow-danger' : 'btn-glow'}>Confirm {selectedAction.action}</button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
