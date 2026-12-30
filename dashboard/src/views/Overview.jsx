import { useMemo } from 'react';
import { AlertCircle, CheckCircle2, Eye, PlugZap, Send, Sparkles, Users } from 'lucide-react';
import { Avatar, EmptyState, KpiCard, MonetizationBadge, Skeleton, TokenChip } from '../components/ui.jsx';
import { accountSummary, isActiveAccount, overviewKpis } from '../lib/metrics.js';
import { fmtCompact, fmtNumber } from '../lib/format.js';
import { accountHref } from '../hooks/useHashRoute.js';

function AccountCard({ account, summary }) {
  const active = isActiveAccount(account);
  const q = summary.counts;
  return (
    <a
      href={accountHref(account.account_id)}
      className="card group flex flex-col gap-4 p-5 transition-colors hover:bg-elevated focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fg"
    >
      <div className="flex items-start gap-3">
        <Avatar handle={account.handle} size={44} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate text-[15px] font-semibold">@{account.handle}</span>
            {!active && (
              <span className="rounded-full border border-line px-2 py-0.5 text-[10px] font-semibold uppercase text-muted">
                {account.status}
              </span>
            )}
          </div>
          <div className="truncate text-sm text-muted">{account.niche || '—'}</div>
        </div>
        <MonetizationBadge type={account.monetization_type} />
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <TokenChip days={summary.tokenDays} />
        <span className="text-xs text-muted">
          {account.language?.toUpperCase() || '—'} · {account.timezone}
        </span>
      </div>

      <div className="grid grid-cols-4 gap-2 border-t border-line pt-4">
        {[
          ['Idea', q.IDEA],
          ['Draft', q.DRAFT],
          ['Approved', q.APPROVED],
        ].map(([label, n]) => (
          <div key={label}>
            <div className="tnum text-lg font-bold leading-tight">{n || 0}</div>
            <div className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</div>
          </div>
        ))}
        <div className="text-right">
          <div className="tnum text-lg font-bold leading-tight">{fmtCompact(summary.views)}</div>
          <div className="inline-flex items-center gap-1 text-[11px] font-medium uppercase tracking-wide text-muted">
            <Eye size={11} /> 7 hari
          </div>
        </div>
      </div>
    </a>
  );
}

export default function Overview({ overview, onOpenSettings, onEnableDemo }) {
  const { data, loading, error, mode, refresh } = overview;

  const kpis = useMemo(() => (data ? overviewKpis(data) : null), [data]);
  const summaries = useMemo(
    () => (data ? data.accounts.map((a) => ({ account: a, summary: accountSummary(a, data) })) : []),
    [data],
  );

  if (mode === 'unconfigured') {
    return (
      <EmptyState
        icon={PlugZap}
        title="Hubungkan backend Threads Planner"
        actions={
          <>
            <button className="btn-primary" onClick={onOpenSettings}>Buka Settings</button>
            <button className="btn-secondary" onClick={onEnableDemo}><Sparkles size={16} /> Coba Demo Mode</button>
          </>
        }
      >
        Isi <span className="font-mono text-fg">GAS Web App URL</span> dan <span className="font-mono text-fg">API_SECRET_KEY</span> di
        Settings, atau aktifkan Demo Mode untuk melihat data contoh.
      </EmptyState>
    );
  }

  if (error && !data) {
    return (
      <EmptyState
        icon={AlertCircle}
        title="Gagal memuat data"
        actions={
          <>
            <button className="btn-primary" onClick={refresh}>Coba lagi</button>
            <button className="btn-secondary" onClick={onOpenSettings}>Settings</button>
          </>
        }
      >
        <span className="text-danger">{error}</span>
      </EmptyState>
    );
  }

  if (!data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[118px]" />)}
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[196px]" />)}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {error && (
        <div className="flex items-center gap-2 rounded-2xl border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger">
          <AlertCircle size={16} /> {error}
        </div>
      )}
      <section>
        <div className="mb-4 flex items-end justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Overview</h1>
            <p className="text-sm text-muted">Semua akun Threads dalam satu antrean.</p>
          </div>
          {loading && <span className="text-xs text-muted">Menyegarkan…</span>}
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <KpiCard label="Active Accounts" value={fmtNumber(kpis.activeAccounts)} hint={`dari ${data.accounts.length} akun`} icon={Users} />
          <KpiCard label="Approved Queue" value={fmtNumber(kpis.approvedQueue)} hint="siap dipublish" icon={CheckCircle2} />
          <KpiCard label="Total Published" value={fmtNumber(kpis.totalPublished)} hint="thread terbit" icon={Send} />
          <KpiCard label="Total Views (7D)" value={fmtCompact(kpis.views7d)} hint={`${fmtNumber(kpis.views7d)} views`} icon={Eye} />
        </div>
      </section>

      <section>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold tracking-tight">Akun</h2>
          <span className="tnum text-sm text-muted">{data.accounts.length} akun</span>
        </div>
        {summaries.length === 0 ? (
          <EmptyState icon={Users} title="Belum ada akun">Tambahkan akun di sheet Accounts pada backend Apps Script.</EmptyState>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {summaries.map(({ account, summary }) => (
              <AccountCard key={account.account_id} account={account} summary={summary} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
