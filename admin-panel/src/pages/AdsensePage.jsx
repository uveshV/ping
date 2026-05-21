import { useState, useEffect, useCallback } from 'react';
import { adsenseApi } from '../services/api';
import { PageHeader, StatusBadge, Modal, DataTable } from '../components/ui';
import { useModal } from '../hooks/useAdmin';
import { DollarSign, Plus, Edit, Trash2, Eye, MousePointer } from 'lucide-react';

export default function AdsensePage() {
  const [placements, setPlacements] = useState([]);
  const [perf, setPerf] = useState({ totalRevenue: '$0.00', totalImpressions: 0, totalClicks: 0, avgCtr: '0%' });
  const [loading, setLoading] = useState(true);
  const addModal = useModal();
  const [editData, setEditData] = useState({ name: '', location: 'homepage', slot: '', type: 'banner', status: 'active' });
  const [isEditing, setIsEditing] = useState(false);
  const [editId, setEditId] = useState(null);

  const fetchData = useCallback(async () => {
    try {
      const [p, pf] = await Promise.all([adsenseApi.getPlacements(), adsenseApi.getPerformance()]);
      if (p.success) setPlacements(p.placements || []);
      if (pf.success) setPerf(pf);
    } catch (e) { console.error('AdSense fetch:', e); }
    setLoading(false);
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleNew = () => { setEditData({ name: '', location: 'homepage', slot: '', type: 'banner', status: 'active' }); setIsEditing(false); addModal.open(); };
  const handleEdit = (p) => { setEditData({ name: p.name, location: p.location, slot: p.slot, type: p.type, status: p.status }); setIsEditing(true); setEditId(p.id); addModal.open(); };

  const handleSave = async () => {
    try {
      if (isEditing) await adsenseApi.updatePlacement(editId, editData);
      else await adsenseApi.createPlacement(editData);
      addModal.close(); fetchData();
    } catch (e) { console.error('Save error:', e); }
  };

  const handleDelete = async (id) => {
    try { await adsenseApi.deletePlacement(id); fetchData(); } catch (e) { console.error('Delete error:', e); }
  };

  const columns = [
    { header: 'Placement', render: (r) => (<div><p className="text-sm font-medium text-white">{r.name}</p><p className="text-[10px] text-surface-500 capitalize">{r.location} • {r.type}</p></div>) },
    { header: 'Slot ID', render: (r) => <span className="text-xs font-mono text-surface-400">{r.slot || '—'}</span> },
    { header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    { header: 'Impressions', render: (r) => <span className="text-xs text-surface-300 flex items-center gap-1"><Eye className="w-3 h-3 text-surface-500" />{(r.impressions || 0).toLocaleString()}</span> },
    { header: 'Clicks', render: (r) => <span className="text-xs text-surface-300 flex items-center gap-1"><MousePointer className="w-3 h-3 text-surface-500" />{(r.clicks || 0).toLocaleString()}</span> },
    { header: 'CTR', render: (r) => <span className="text-xs font-semibold text-cyan-400">{r.ctr}</span> },
    { header: 'Revenue', render: (r) => <span className="text-xs font-semibold text-emerald-400">{r.revenue}</span> },
    { header: 'Actions', render: (r) => (<div className="flex items-center gap-1"><button onClick={() => handleEdit(r)} className="p-1.5 rounded-lg hover:bg-brand-500/20 text-surface-500 hover:text-brand-400 transition-colors"><Edit className="w-3.5 h-3.5" /></button><button onClick={() => handleDelete(r.id)} className="p-1.5 rounded-lg hover:bg-red-500/20 text-surface-500 hover:text-red-400 transition-colors"><Trash2 className="w-3.5 h-3.5" /></button></div>) },
  ];

  if (loading) return <div className="flex items-center justify-center h-64"><p className="text-sm text-surface-400 animate-pulse">Loading ad data...</p></div>;

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader title="AdSense Management" description="Manage ad placements and track revenue" icon={DollarSign} actions={<button onClick={handleNew} className="btn-glow flex items-center gap-2"><Plus className="w-4 h-4" /> Add Placement</button>} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="stat-card" style={{ '--stat-color': 'rgba(16,185,129,0.3)' }}><div className="relative z-10"><p className="text-2xl font-bold text-emerald-400">{perf.totalRevenue}</p><p className="text-xs text-surface-400 mt-1">Total Revenue</p></div></div>
        <div className="stat-card" style={{ '--stat-color': 'rgba(6,182,212,0.3)' }}><div className="relative z-10"><p className="text-2xl font-bold text-white">{(perf.totalImpressions || 0).toLocaleString()}</p><p className="text-xs text-surface-400 mt-1">Total Impressions</p></div></div>
        <div className="stat-card" style={{ '--stat-color': 'rgba(99,102,241,0.3)' }}><div className="relative z-10"><p className="text-2xl font-bold text-white">{(perf.totalClicks || 0).toLocaleString()}</p><p className="text-xs text-surface-400 mt-1">Total Clicks</p></div></div>
        <div className="stat-card" style={{ '--stat-color': 'rgba(139,92,246,0.3)' }}><div className="relative z-10"><p className="text-2xl font-bold text-violet-400">{perf.avgCtr}</p><p className="text-xs text-surface-400 mt-1">Average CTR</p></div></div>
      </div>
      <DataTable columns={columns} data={placements} />
      <Modal isOpen={addModal.isOpen} onClose={addModal.close} title={isEditing ? 'Edit Ad Placement' : 'Add Ad Placement'} size="md">
        <div className="space-y-4">
          <div><label className="text-xs text-surface-400 mb-1 block">Name</label><input value={editData.name} onChange={e => setEditData(d => ({ ...d, name: e.target.value }))} className="input-glass" placeholder="Homepage Banner" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-xs text-surface-400 mb-1 block">Location</label><select value={editData.location} onChange={e => setEditData(d => ({ ...d, location: e.target.value }))} className="input-glass cursor-pointer"><option value="homepage">Homepage</option><option value="chat">Chat Page</option><option value="video">Video Page</option><option value="friends">Friends Page</option><option value="mobile">Mobile</option><option value="sidebar">Sidebar</option></select></div>
            <div><label className="text-xs text-surface-400 mb-1 block">Type</label><select value={editData.type} onChange={e => setEditData(d => ({ ...d, type: e.target.value }))} className="input-glass cursor-pointer"><option value="banner">Banner</option><option value="sidebar">Sidebar</option><option value="interstitial">Interstitial</option><option value="native">Native</option></select></div>
          </div>
          <div><label className="text-xs text-surface-400 mb-1 block">Ad Slot ID</label><input value={editData.slot} onChange={e => setEditData(d => ({ ...d, slot: e.target.value }))} className="input-glass font-mono" placeholder="ca-pub-XXXX/YYYY" /></div>
          <div className="flex justify-end gap-2"><button onClick={addModal.close} className="btn-ghost">Cancel</button><button onClick={handleSave} className="btn-glow">{isEditing ? 'Update' : 'Save'} Placement</button></div>
        </div>
      </Modal>
    </div>
  );
}
