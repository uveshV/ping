import { TrendingUp, TrendingDown, Minus } from 'lucide-react';

/* ═══════════════════════════════════════════
   Stat Card — Dashboard metric card with
   trend indicator and glow accent.
   ═══════════════════════════════════════════ */
export function StatCard({ title, value, change, changeLabel, icon: Icon, color = 'brand', trend = 'up', animate = true }) {
  const colorMap = {
    brand: { bg: 'from-brand-600/20 to-brand-800/10', text: 'text-brand-400', border: 'border-brand-500/20', glow: 'rgba(99,102,241,0.3)' },
    emerald: { bg: 'from-emerald-600/20 to-emerald-800/10', text: 'text-emerald-400', border: 'border-emerald-500/20', glow: 'rgba(16,185,129,0.3)' },
    amber: { bg: 'from-amber-600/20 to-amber-800/10', text: 'text-amber-400', border: 'border-amber-500/20', glow: 'rgba(245,158,11,0.3)' },
    rose: { bg: 'from-rose-600/20 to-rose-800/10', text: 'text-rose-400', border: 'border-rose-500/20', glow: 'rgba(244,63,94,0.3)' },
    cyan: { bg: 'from-cyan-600/20 to-cyan-800/10', text: 'text-cyan-400', border: 'border-cyan-500/20', glow: 'rgba(6,182,212,0.3)' },
    violet: { bg: 'from-violet-600/20 to-violet-800/10', text: 'text-violet-400', border: 'border-violet-500/20', glow: 'rgba(139,92,246,0.3)' },
  };

  const c = colorMap[color] || colorMap.brand;
  const TrendIcon = trend === 'up' ? TrendingUp : trend === 'down' ? TrendingDown : Minus;
  const trendColor = trend === 'up' ? 'text-emerald-400' : trend === 'down' ? 'text-rose-400' : 'text-surface-400';

  return (
    <div
      className={`stat-card ${animate ? 'animate-scale-in' : ''}`}
      style={{ '--stat-color': c.glow }}
    >
      <div className={`absolute inset-0 bg-gradient-to-br ${c.bg} rounded-2xl opacity-50`} />
      <div className="relative z-10">
        <div className="flex items-start justify-between mb-3">
          <div className={`p-2.5 rounded-xl bg-surface-800/60 ${c.border} border`}>
            {Icon && <Icon className={`w-5 h-5 ${c.text}`} />}
          </div>
          {change !== undefined && (
            <div className={`flex items-center gap-1 text-xs font-medium ${trendColor}`}>
              <TrendIcon className="w-3.5 h-3.5" />
              <span>{change}</span>
            </div>
          )}
        </div>
        <p className="text-2xl lg:text-3xl font-bold text-white tracking-tight">{value}</p>
        <p className="text-xs text-surface-400 mt-1.5 font-medium">{title}</p>
        {changeLabel && (
          <p className="text-[11px] text-surface-500 mt-0.5">{changeLabel}</p>
        )}
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════
   Data Table — Sortable, styled admin table
   ═══════════════════════════════════════════ */
export function DataTable({ columns, data, onRowClick, loading, emptyMessage = 'No data found' }) {
  if (loading) {
    return (
      <div className="glass-card overflow-hidden">
        <div className="space-y-0">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="flex items-center gap-4 p-4 border-b border-surface-800/30">
              <div className="w-10 h-10 rounded-full shimmer bg-surface-800" />
              <div className="flex-1 space-y-2">
                <div className="h-4 w-1/3 rounded shimmer bg-surface-800" />
                <div className="h-3 w-1/4 rounded shimmer bg-surface-800" />
              </div>
              <div className="h-6 w-16 rounded-full shimmer bg-surface-800" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (!data || data.length === 0) {
    return (
      <div className="glass-card p-12 text-center">
        <p className="text-surface-500 text-sm">{emptyMessage}</p>
      </div>
    );
  }

  return (
    <div className="glass-card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="admin-table">
          <thead>
            <tr>
              {columns.map((col, i) => (
                <th key={i}>{col.header}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map((row, i) => (
              <tr
                key={row.id || i}
                onClick={() => onRowClick?.(row)}
                className={onRowClick ? 'cursor-pointer' : ''}
              >
                {columns.map((col, j) => (
                  <td key={j}>
                    {col.render ? col.render(row) : row[col.key]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════
   Pagination
   ═══════════════════════════════════════════ */
export function Pagination({ page, totalPages, onPageChange, total }) {
  if (totalPages <= 1) return null;

  return (
    <div className="flex items-center justify-between mt-4">
      <p className="text-xs text-surface-500">
        Showing page {page} of {totalPages} ({total} total)
      </p>
      <div className="flex items-center gap-1">
        <button
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1}
          className="btn-ghost disabled:opacity-30 disabled:cursor-not-allowed"
        >
          Previous
        </button>
        {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
          let pageNum;
          if (totalPages <= 5) {
            pageNum = i + 1;
          } else if (page <= 3) {
            pageNum = i + 1;
          } else if (page >= totalPages - 2) {
            pageNum = totalPages - 4 + i;
          } else {
            pageNum = page - 2 + i;
          }
          return (
            <button
              key={pageNum}
              onClick={() => onPageChange(pageNum)}
              className={`w-8 h-8 rounded-lg text-xs font-medium transition-all ${
                pageNum === page
                  ? 'bg-brand-600 text-white shadow-glow-sm'
                  : 'text-surface-400 hover:bg-surface-800 hover:text-white'
              }`}
            >
              {pageNum}
            </button>
          );
        })}
        <button
          onClick={() => onPageChange(page + 1)}
          disabled={page >= totalPages}
          className="btn-ghost disabled:opacity-30 disabled:cursor-not-allowed"
        >
          Next
        </button>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════
   Status Badge
   ═══════════════════════════════════════════ */
export function StatusBadge({ status }) {
  const map = {
    active: 'badge-success',
    online: 'badge-success',
    operational: 'badge-success',
    published: 'badge-success',
    approved: 'badge-success',
    pending: 'badge-warning',
    draft: 'badge-warning',
    paused: 'badge-warning',
    warned: 'badge-warning',
    muted: 'badge-info',
    reviewed: 'badge-info',
    banned: 'badge-danger',
    suspended: 'badge-danger',
    dismissed: 'badge-neutral',
    actioned: 'badge-info',
    offline: 'badge-neutral',
    inactive: 'badge-neutral',
  };

  return (
    <span className={map[status] || 'badge-neutral'}>
      {status === 'online' && <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />}
      {status === 'active' && <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />}
      {status}
    </span>
  );
}

/* ═══════════════════════════════════════════
   Modal
   ═══════════════════════════════════════════ */
export function Modal({ isOpen, onClose, title, children, size = 'md' }) {
  if (!isOpen) return null;

  const sizeClass = {
    sm: 'max-w-md',
    md: 'max-w-lg',
    lg: 'max-w-2xl',
    xl: 'max-w-4xl',
  }[size];

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm animate-fade-in" onClick={onClose} />
      <div className={`relative w-full ${sizeClass} glass-card p-6 animate-scale-in max-h-[85vh] overflow-y-auto`}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold text-white">{title}</h3>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-surface-800 text-surface-400 hover:text-white transition-colors"
          >
            <span className="text-lg">✕</span>
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════
   Toggle Switch
   ═══════════════════════════════════════════ */
export function Toggle({ enabled, onChange, label }) {
  return (
    <label className="flex items-center gap-3 cursor-pointer group">
      <div
        onClick={() => onChange(!enabled)}
        className={`relative w-11 h-6 rounded-full transition-colors duration-300 ${
          enabled ? 'bg-brand-600' : 'bg-surface-700'
        }`}
      >
        <div
          className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow-md transition-transform duration-300 ${
            enabled ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </div>
      {label && <span className="text-sm text-surface-300 group-hover:text-white transition-colors">{label}</span>}
    </label>
  );
}

/* ═══════════════════════════════════════════
   Page Header
   ═══════════════════════════════════════════ */
export function PageHeader({ title, description, actions, icon: Icon }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
      <div className="flex items-center gap-3">
        {Icon && (
          <div className="p-2.5 rounded-xl bg-brand-600/20 border border-brand-500/20">
            <Icon className="w-6 h-6 text-brand-400" />
          </div>
        )}
        <div>
          <h1 className="text-xl lg:text-2xl font-bold text-white">{title}</h1>
          {description && <p className="text-sm text-surface-400 mt-0.5">{description}</p>}
        </div>
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

/* ═══════════════════════════════════════════
   Loading Spinner
   ═══════════════════════════════════════════ */
export function LoadingSpinner({ size = 'md' }) {
  const sizeClass = { sm: 'w-5 h-5', md: 'w-8 h-8', lg: 'w-12 h-12' }[size];
  return (
    <div className="flex items-center justify-center p-8">
      <div className={`${sizeClass} border-2 border-surface-700 border-t-brand-500 rounded-full animate-spin`} />
    </div>
  );
}

/* ═══════════════════════════════════════════
   Empty State
   ═══════════════════════════════════════════ */
export function EmptyState({ icon: Icon, title, description }) {
  return (
    <div className="flex flex-col items-center justify-center p-12 text-center">
      {Icon && <Icon className="w-12 h-12 text-surface-600 mb-4" />}
      <h3 className="text-lg font-semibold text-surface-300 mb-1">{title}</h3>
      {description && <p className="text-sm text-surface-500">{description}</p>}
    </div>
  );
}
