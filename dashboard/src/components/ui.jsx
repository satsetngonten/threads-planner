import { AlertTriangle, Clock, Loader2 } from 'lucide-react';
import { MONETIZATION_LABEL, initials } from '../lib/format.js';

export function ThreadsGlyph({ size = 26, className = '' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      className={className}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="3.4" />
      <path d="M15.4 12v1.3a2.3 2.3 0 0 0 4.6 0V12a8 8 0 1 0-3.1 6.3" />
    </svg>
  );
}

export function Avatar({ handle, size = 36, className = '' }) {
  return (
    <div
      className={`flex shrink-0 select-none items-center justify-center rounded-full border border-line bg-elevated font-semibold text-fg ${className}`}
      style={{ width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.36)) }}
      aria-hidden="true"
    >
      {initials(handle)}
    </div>
  );
}

export function MonetizationBadge({ type }) {
  return (
    <span className="inline-flex h-6 items-center rounded-full border border-line px-2.5 font-mono text-[10.5px] font-semibold tracking-wide text-fg">
      {type || 'UNKNOWN'}
      <span className="sr-only"> ({MONETIZATION_LABEL[type] || 'Unknown'})</span>
    </span>
  );
}

const STATUS_DOT = {
  IDEA: 'bg-muted',
  DRAFT: 'bg-fg',
  APPROVED: 'bg-ok',
  PUBLISHING: 'bg-warn',
  PUBLISHED: 'bg-link',
  FAILED: 'bg-danger',
  SKIP: 'bg-thread',
};

export function StatusBadge({ status }) {
  return (
    <span className="inline-flex h-6 items-center gap-1.5 rounded-full bg-elevated px-2.5 text-[11px] font-semibold tracking-wide text-fg">
      <span className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[status] || 'bg-muted'}`} />
      {status}
    </span>
  );
}

export function TokenChip({ days }) {
  if (days == null) return <span className="text-xs text-muted">Token: —</span>;
  const expired = days < 0;
  const warn = !expired && days < 10;
  const cls = expired ? 'text-danger' : warn ? 'text-warn' : 'text-muted';
  return (
    <span className={`tnum inline-flex items-center gap-1 text-xs font-medium ${cls}`}>
      {expired || warn ? <AlertTriangle size={13} /> : <Clock size={13} />}
      {expired ? 'Token kedaluwarsa' : `Token ${days} hari`}
    </span>
  );
}

export function KpiCard({ label, value, hint, icon: Icon, tone }) {
  const toneCls = tone === 'warn' ? 'text-warn' : tone === 'danger' ? 'text-danger' : 'text-fg';
  return (
    <div className="card p-4 sm:p-5">
      <div className="flex items-center justify-between text-muted">
        <span className="text-[12px] font-semibold uppercase tracking-wide">{label}</span>
        {Icon && <Icon size={16} />}
      </div>
      <div className={`tnum mt-3 text-[28px] font-bold leading-none tracking-tight sm:text-[32px] ${toneCls}`}>{value}</div>
      {hint && <div className="tnum mt-2 text-xs text-muted">{hint}</div>}
    </div>
  );
}

export function Spinner({ size = 16, className = '' }) {
  return <Loader2 size={size} className={`animate-spin ${className}`} />;
}

export function Skeleton({ className = '' }) {
  return <div className={`animate-pulse rounded-card bg-surface ${className}`} />;
}

export function EmptyState({ icon: Icon, title, children, actions }) {
  return (
    <div className="card flex flex-col items-center px-6 py-12 text-center">
      {Icon && (
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-elevated text-fg">
          <Icon size={22} />
        </div>
      )}
      <h3 className="text-base font-semibold">{title}</h3>
      {children && <div className="mt-1.5 max-w-md text-sm text-muted">{children}</div>}
      {actions && <div className="mt-5 flex flex-wrap justify-center gap-2">{actions}</div>}
    </div>
  );
}
