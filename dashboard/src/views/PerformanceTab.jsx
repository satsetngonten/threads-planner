import { useMemo, useState } from 'react';
import { Activity, ExternalLink, Eye, Heart, KeyRound, Percent, TrendingUp } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { EmptyState, KpiCard } from '../components/ui.jsx';
import { dailySeries, tokenDaysLeft, topThreads, windowTotals } from '../lib/metrics.js';
import { fmtCompact, fmtNumber, fmtPercent } from '../lib/format.js';
import { formatDateKeyShort, formatDateTime } from '../lib/time.js';

const PALETTE = {
  dark: { views: '#F3F5F7', engagement: '#8A8D91', grid: '#2B2B2B', tick: '#777777', surface: '#222222', border: '#2B2B2B' },
  light: { views: '#000000', engagement: '#8E8E8E', grid: '#E0E0E0', tick: '#737373', surface: '#FFFFFF', border: '#E0E0E0' },
};

function ChartTooltip({ active, payload, label, colors }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <div className="rounded-xl border px-3 py-2 text-xs" style={{ background: colors.surface, borderColor: colors.border }}>
      <div className="mb-1 font-semibold text-fg">{label}</div>
      <div className="tnum flex items-center gap-2 text-fg">
        <span className="h-2 w-2 rounded-full" style={{ background: colors.views }} /> Views: <b>{fmtNumber(row.views)}</b>
      </div>
      <div className="tnum flex items-center gap-2 text-fg">
        <span className="h-2 w-2 rounded-full" style={{ background: colors.engagement }} /> Engagement: <b>{fmtNumber(row.engagement)}</b>
      </div>
    </div>
  );
}

export default function PerformanceTab({ account, data, theme }) {
  const [range, setRange] = useState(14);
  const colors = PALETTE[theme] || PALETTE.dark;
  const tz = account.timezone;

  const totals7 = useMemo(() => windowTotals(data.insights, account.account_id, 7, tz), [data.insights, account.account_id, tz]);
  const series = useMemo(
    () => dailySeries(data.insights, account.account_id, range, tz).map((r) => ({ ...r, label: formatDateKeyShort(r.date) })),
    [data.insights, account.account_id, range, tz],
  );
  const top = useMemo(() => topThreads(data.projects, data.insights, account.account_id, 10), [data, account.account_id]);
  const days = tokenDaysLeft(account.token_expires_at);
  const hasData = series.some((r) => r.views > 0 || r.engagement > 0);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Views 7D" value={fmtCompact(totals7.views)} hint={`${fmtNumber(totals7.views)} views`} icon={Eye} />
        <KpiCard label="Total Engagement" value={fmtCompact(totals7.engagement)} hint="likes+replies+reposts+quotes+shares · 7D" icon={Heart} />
        <KpiCard label="Engagement Rate" value={fmtPercent(totals7.rate)} hint="engagement ÷ views · 7D" icon={Percent} />
        <KpiCard
          label="Token Days Left"
          value={days == null ? '—' : Math.max(days, 0)}
          hint={account.token_expires_at ? formatDateTime(account.token_expires_at, tz, { dateStyle: 'medium' }) : 'tidak diketahui'}
          icon={KeyRound}
          tone={days != null && days < 0 ? 'danger' : days != null && days < 10 ? 'warn' : undefined}
        />
      </div>

      <section className="card p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold"><TrendingUp size={17} /> Views & Engagement harian</h2>
            <div className="mt-1 flex items-center gap-4 text-xs text-muted">
              <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 rounded" style={{ background: colors.views }} /> Views</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 rounded border-t border-dashed" style={{ borderColor: colors.engagement }} /> Engagement</span>
            </div>
          </div>
          <div className="flex gap-1.5">
            {[7, 14, 30].map((d) => (
              <button key={d} className={`pill tnum ${range === d ? 'pill-active' : ''}`} onClick={() => setRange(d)}>
                {d}D
              </button>
            ))}
          </div>
        </div>
        {hasData ? (
          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={series} margin={{ top: 8, right: 4, left: -8, bottom: 0 }}>
                <defs>
                  <linearGradient id={`tp-views-${theme}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={colors.views} stopOpacity={0.22} />
                    <stop offset="100%" stopColor={colors.views} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke={colors.grid} strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: colors.tick, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  minTickGap={16}
                />
                <YAxis
                  yAxisId="v"
                  tick={{ fill: colors.tick, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={48}
                  tickFormatter={fmtCompact}
                />
                <YAxis yAxisId="e" orientation="right" hide />
                <Tooltip content={<ChartTooltip colors={colors} />} cursor={{ stroke: colors.grid }} />
                <Area
                  yAxisId="v"
                  type="monotone"
                  dataKey="views"
                  stroke={colors.views}
                  strokeWidth={2}
                  fill={`url(#tp-views-${theme})`}
                  dot={false}
                  activeDot={{ r: 4, strokeWidth: 0, fill: colors.views }}
                />
                <Area
                  yAxisId="e"
                  type="monotone"
                  dataKey="engagement"
                  stroke={colors.engagement}
                  strokeWidth={1.75}
                  strokeDasharray="5 4"
                  fill="transparent"
                  dot={false}
                  activeDot={{ r: 3.5, strokeWidth: 0, fill: colors.engagement }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="flex h-[200px] flex-col items-center justify-center text-sm text-muted">
            <Activity size={20} className="mb-2" /> Belum ada data insight untuk {range} hari terakhir.
          </div>
        )}
      </section>

      <section className="card overflow-clip">
        <div className="flex items-center justify-between border-b border-line px-4 py-3.5 sm:px-5">
          <h2 className="text-base font-bold">Top threads</h2>
          <span className="text-xs text-muted">urut berdasarkan views</span>
        </div>
        {top.length === 0 ? (
          <div className="p-5">
            <EmptyState icon={Activity} title="Belum ada thread dengan insight" />
          </div>
        ) : (
          <ol className="divide-y divide-line">
            {top.map((t, i) => (
              <li key={t.key} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                <span className="tnum w-6 shrink-0 text-center text-sm font-bold text-muted">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold">{t.title}</div>
                  {t.url ? (
                    <a
                      href={t.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex max-w-full items-center gap-1 truncate text-xs text-link hover:underline"
                    >
                      <ExternalLink size={11} className="shrink-0" />
                      <span className="truncate">{t.url.replace(/^https?:\/\/(www\.)?/, '')}</span>
                    </a>
                  ) : (
                    <span className="text-xs text-muted">Tanpa URL</span>
                  )}
                </div>
                <div className="tnum shrink-0 text-right">
                  <div className="text-sm font-bold">{fmtCompact(t.views)}</div>
                  <div className="text-[11px] text-muted">
                    {fmtCompact(t.engagement)} eng · {fmtPercent(t.rate, 1)}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
