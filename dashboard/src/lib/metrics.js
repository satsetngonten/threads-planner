import { shiftDateKey, toDateKey, todayKeyInZone } from './time.js';

export const ENGAGEMENT_FIELDS = ['likes', 'replies', 'reposts', 'quotes', 'shares'];
export const PROJECT_STATUSES = ['IDEA', 'DRAFT', 'APPROVED', 'PUBLISHING', 'PUBLISHED', 'FAILED', 'SKIP'];

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

export const engagementOf = (row) => ENGAGEMENT_FIELDS.reduce((sum, f) => sum + num(row[f]), 0);

export const isActiveAccount = (a) =>
  !a.status || ['ACTIVE', 'AKTIF', 'ON', 'TRUE', 'ENABLED'].includes(String(a.status).toUpperCase());

/** Matches project.account_id against account.account_id OR account.handle (case-insensitive, trimmed). */
export function projectBelongsToAccount(project, account) {
  const pid = String(project?.account_id || '').trim().replace(/^@/, '').toLowerCase();
  if (!pid) return false;
  const aid = String(account?.account_id || '').trim().toLowerCase();
  const handle = String(account?.handle || '').trim().replace(/^@/, '').toLowerCase();
  return pid === aid || (!!handle && pid === handle);
}

export function tokenDaysLeft(iso) {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return null;
  return Math.floor((t - Date.now()) / 86400000);
}

export function lastNDateKeys(n, tz) {
  const today = todayKeyInZone(tz);
  return Array.from({ length: n }, (_, i) => shiftDateKey(today, i - (n - 1)));
}

export function statusCounts(projects) {
  const counts = Object.fromEntries(PROJECT_STATUSES.map((s) => [s, 0]));
  for (const p of projects) counts[p.status] = (counts[p.status] || 0) + 1;
  return counts;
}

/**
 * Insights rows are treated as per-day metrics (one row per media per day).
 */
export function windowTotals(insights, accountId, days, tz) {
  const keys = new Set(lastNDateKeys(days, tz));
  let views = 0;
  let engagement = 0;
  for (const r of insights) {
    if (r.account_id !== accountId) continue;
    if (!keys.has(toDateKey(r.date, tz))) continue;
    views += num(r.views);
    engagement += engagementOf(r);
  }
  return { views, engagement, rate: views > 0 ? (engagement / views) * 100 : 0 };
}

export function accountSummary(account, data) {
  const projects = data.projects.filter((p) => projectBelongsToAccount(p, account));
  return {
    projects,
    counts: statusCounts(projects),
    ...windowTotals(data.insights, account.account_id, 7, account.timezone),
    tokenDays: tokenDaysLeft(account.token_expires_at),
  };
}

export function overviewKpis(data) {
  let views7d = 0;
  for (const a of data.accounts) views7d += windowTotals(data.insights, a.account_id, 7, a.timezone).views;
  return {
    activeAccounts: data.accounts.filter(isActiveAccount).length,
    approvedQueue: data.projects.filter((p) => p.status === 'APPROVED').length,
    totalPublished: data.projects.filter((p) => p.status === 'PUBLISHED').length,
    views7d,
  };
}

export function dailySeries(insights, accountId, days, tz) {
  const keys = lastNDateKeys(days, tz);
  const map = new Map(keys.map((k) => [k, { date: k, views: 0, engagement: 0 }]));
  for (const r of insights) {
    if (r.account_id !== accountId) continue;
    const row = map.get(toDateKey(r.date, tz));
    if (!row) continue;
    row.views += num(r.views);
    row.engagement += engagementOf(r);
  }
  return [...map.values()];
}

export function topThreads(projects, insights, accountId, limit = 10) {
  const byProject = new Map(projects.filter((p) => p.account_id === accountId).map((p) => [p.project_id, p]));
  const agg = new Map();
  for (const r of insights) {
    if (r.account_id !== accountId) continue;
    const key = r.project_id || `media:${r.media_id}`;
    const cur = agg.get(key) || { key, views: 0, engagement: 0, likes: 0, replies: 0, reposts: 0 };
    cur.views += num(r.views);
    cur.engagement += engagementOf(r);
    cur.likes += num(r.likes);
    cur.replies += num(r.replies);
    cur.reposts += num(r.reposts);
    agg.set(key, cur);
  }
  return [...agg.values()]
    .map((a) => {
      const p = byProject.get(a.key);
      return {
        ...a,
        project: p || null,
        title: p?.title || (a.key.startsWith('media:') ? `Media ${a.key.slice(6)}` : a.key),
        url: p?.published_url || '',
        rate: a.views > 0 ? (a.engagement / a.views) * 100 : 0,
      };
    })
    .sort((x, y) => y.views - x.views)
    .slice(0, limit);
}
