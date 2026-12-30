import { ArrowLeft, BarChart3, LayoutList, UserX } from 'lucide-react';
import { Avatar, EmptyState, MonetizationBadge, Skeleton, TokenChip } from '../components/ui.jsx';
import { accountHref, overviewHref } from '../hooks/useHashRoute.js';
import { tokenDaysLeft } from '../lib/metrics.js';
import ProjectsTab from './ProjectsTab.jsx';
import PerformanceTab from './PerformanceTab.jsx';

export default function AccountDetail({ route, overview, settings, theme, incomingDraft, onConsumeIncomingDraft }) {
  const { data } = overview;
  if (!data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-20" />
        <Skeleton className="h-[520px]" />
      </div>
    );
  }
  const account = data.accounts.find((a) => a.account_id === route.accountId);
  if (!account) {
    return (
      <EmptyState icon={UserX} title="Akun tidak ditemukan" actions={<a className="btn-primary" href={overviewHref}>Kembali ke Overview</a>}>
        ID <span className="font-mono text-fg">{route.accountId}</span> tidak ada di data overview.
      </EmptyState>
    );
  }

  const tabs = [
    { id: 'projek', label: 'Projek & Builder', icon: LayoutList },
    { id: 'performa', label: 'Performa', icon: BarChart3 },
  ];

  return (
    <div className="space-y-6">
      <div>
        <a href={overviewHref} className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-fg">
          <ArrowLeft size={15} /> Semua akun
        </a>
        <div className="flex flex-wrap items-center gap-4">
          <Avatar handle={account.handle} size={56} />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-2xl font-bold tracking-tight">@{account.handle}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
              <span>{account.niche || '—'}</span>
              <span>·</span>
              <span>{account.language?.toUpperCase() || '—'}</span>
              <span>·</span>
              <span>{account.timezone}</span>
            </div>
          </div>
          <div className="flex flex-col items-end gap-1.5">
            <MonetizationBadge type={account.monetization_type} />
            <TokenChip days={tokenDaysLeft(account.token_expires_at)} />
          </div>
        </div>
      </div>

      <div className="flex gap-2 border-b border-line pb-4" role="tablist">
        {tabs.map(({ id, label, icon: Icon }) => (
          <a
            key={id}
            role="tab"
            aria-selected={route.tab === id}
            href={accountHref(account.account_id, id)}
            className={`pill h-9 px-4 text-sm ${route.tab === id ? 'pill-active' : ''}`}
          >
            <Icon size={15} /> {label}
          </a>
        ))}
      </div>

      {route.tab === 'performa' ? (
        <PerformanceTab account={account} data={data} theme={theme} />
      ) : (
        <ProjectsTab
          account={account}
          overview={overview}
          settings={settings}
          incomingDraft={incomingDraft}
          onConsumeIncomingDraft={onConsumeIncomingDraft}
        />
      )}
    </div>
  );
}
