import { useState, useEffect } from 'react';
import { settingsApi } from '../services/api';
import { PageHeader, Toggle } from '../components/ui';
import { Settings, Eye, Shield, Clock, Zap, Save } from 'lucide-react';

export default function SettingsPage() {
  const [settings, setSettings] = useState(null);
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    settingsApi.getAll().then(data => {
      if (data.success) setSettings(data.settings);
    }).catch(console.error).finally(() => setLoading(false));
  }, []);

  if (loading || !settings) return <div className="flex items-center justify-center h-64"><p className="text-sm text-surface-400 animate-pulse">Loading settings...</p></div>;

  const update = (section, key, value) => { setSettings(s => ({ ...s, [section]: { ...s[section], [key]: value } })); setSaved(false); };
  const toggleFeature = (key) => { setSettings(s => ({ ...s, features: s.features.map(f => f.key === key ? { ...f, enabled: !f.enabled } : f) })); setSaved(false); };

  const handleSave = async () => {
    try {
      const { features, ...rest } = settings;
      await settingsApi.update(rest);
      // Save features separately
      for (const f of features) {
        await settingsApi.updateFeature(f.key, f.enabled);
      }
      setSaved(true); setTimeout(() => setSaved(false), 3000);
    } catch (e) { console.error('Save settings:', e); }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader title="Settings" description="Configure platform behavior and moderation thresholds" icon={Settings} actions={<button onClick={handleSave} className={`btn-glow flex items-center gap-2 ${saved ? 'bg-emerald-600' : ''}`}><Save className="w-4 h-4" /> {saved ? 'Saved!' : 'Save Changes'}</button>} />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-card p-5">
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2"><Eye className="w-4 h-4 text-rose-400" /> NSFW Detection</h3>
          <div className="space-y-4">
            <Toggle enabled={settings.nsfw.enabled} onChange={v => update('nsfw', 'enabled', v)} label="Enable NSFW Detection" />
            <Toggle enabled={settings.nsfw.autoBlur} onChange={v => update('nsfw', 'autoBlur', v)} label="Auto-Blur NSFW Content" />
            <div><label className="text-xs text-surface-400 mb-1 block">Detection Threshold ({(settings.nsfw.threshold * 100).toFixed(0)}%)</label><input type="range" min="0.5" max="1" step="0.05" value={settings.nsfw.threshold} onChange={e => update('nsfw', 'threshold', parseFloat(e.target.value))} className="w-full accent-brand-500" /></div>
            <div><label className="text-xs text-surface-400 mb-1 block">Blur Duration (seconds)</label><input type="number" value={settings.nsfw.blurDuration} onChange={e => update('nsfw', 'blurDuration', parseInt(e.target.value))} className="input-glass w-32" /></div>
            <div><label className="text-xs text-surface-400 mb-1 block">Auto-Disconnect Threshold ({(settings.nsfw.autoDisconnectThreshold * 100).toFixed(0)}%)</label><input type="range" min="0.8" max="1" step="0.01" value={settings.nsfw.autoDisconnectThreshold} onChange={e => update('nsfw', 'autoDisconnectThreshold', parseFloat(e.target.value))} className="w-full accent-red-500" /></div>
          </div>
        </div>
        <div className="glass-card p-5">
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2"><Shield className="w-4 h-4 text-amber-400" /> Moderation</h3>
          <div className="space-y-4">
            <div><label className="text-xs text-surface-400 mb-1 block">Report Cooldown (seconds)</label><input type="number" value={settings.moderation.reportCooldown} onChange={e => update('moderation', 'reportCooldown', parseInt(e.target.value))} className="input-glass w-32" /></div>
            <div><label className="text-xs text-surface-400 mb-1 block">Auto-Mute After Warnings</label><input type="number" value={settings.moderation.autoMuteAfterWarnings} onChange={e => update('moderation', 'autoMuteAfterWarnings', parseInt(e.target.value))} className="input-glass w-32" /></div>
            <div><label className="text-xs text-surface-400 mb-1 block">Temp Ban Duration (hours)</label><input type="number" value={settings.moderation.tempBanDuration} onChange={e => update('moderation', 'tempBanDuration', parseInt(e.target.value))} className="input-glass w-32" /></div>
            <div><label className="text-xs text-surface-400 mb-1 block">Max Reports Before Review</label><input type="number" value={settings.moderation.maxReportsBeforeReview} onChange={e => update('moderation', 'maxReportsBeforeReview', parseInt(e.target.value))} className="input-glass w-32" /></div>
          </div>
        </div>
        <div className="glass-card p-5">
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2"><Clock className="w-4 h-4 text-cyan-400" /> Match Timers</h3>
          <div className="space-y-4">
            <div><label className="text-xs text-surface-400 mb-1 block">Match Timeout (seconds)</label><input type="number" value={settings.matching.matchTimeout} onChange={e => update('matching', 'matchTimeout', parseInt(e.target.value))} className="input-glass w-32" /></div>
            <div><label className="text-xs text-surface-400 mb-1 block">Reconnect Delay (seconds)</label><input type="number" value={settings.matching.reconnectDelay} onChange={e => update('matching', 'reconnectDelay', parseInt(e.target.value))} className="input-glass w-32" /></div>
            <div><label className="text-xs text-surface-400 mb-1 block">Max Reconnect Attempts</label><input type="number" value={settings.matching.maxReconnectAttempts} onChange={e => update('matching', 'maxReconnectAttempts', parseInt(e.target.value))} className="input-glass w-32" /></div>
          </div>
        </div>
        <div className="glass-card p-5">
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2"><Zap className="w-4 h-4 text-emerald-400" /> System</h3>
          <div className="space-y-4">
            <Toggle enabled={settings.system.maintenanceMode} onChange={v => update('system', 'maintenanceMode', v)} label="Maintenance Mode" />
            <Toggle enabled={settings.system.registrationEnabled} onChange={v => update('system', 'registrationEnabled', v)} label="Registration Enabled" />
            <Toggle enabled={settings.system.guestLoginEnabled} onChange={v => update('system', 'guestLoginEnabled', v)} label="Guest Login Enabled" />
            <div><label className="text-xs text-surface-400 mb-1 block">Max Online Users</label><input type="number" value={settings.system.maxOnlineUsers} onChange={e => update('system', 'maxOnlineUsers', parseInt(e.target.value))} className="input-glass w-32" /></div>
          </div>
        </div>
      </div>
      <div className="glass-card p-5">
        <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2"><Zap className="w-4 h-4 text-brand-400" /> Feature Toggles</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {(settings.features || []).map(f => (
            <div key={f.key} className="flex items-center justify-between p-3 rounded-xl bg-surface-800/30 border border-surface-800/50">
              <span className="text-sm text-surface-300">{f.label}</span>
              <Toggle enabled={f.enabled} onChange={() => toggleFeature(f.key)} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
