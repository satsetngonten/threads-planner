// Live backend clients: Google Apps Script Web App + Cloudflare R2 Upload Worker.
// No secrets live in source — everything comes from the runtime Settings modal.

export class ApiError extends Error {}

const S = (v) => (v == null ? '' : String(v));
const N = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const arr = (v) => (Array.isArray(v) ? v : []);

function buildUrl(base, params) {
  let url;
  try {
    url = new URL(base.trim());
  } catch {
    throw new ApiError('URL tidak valid. Periksa kembali di Settings.');
  }
  Object.entries(params).forEach(([k, v]) => v != null && url.searchParams.set(k, v));
  return url.toString();
}

async function readJson(res) {
  const text = await res.text();
  if (!res.ok) throw new ApiError(`HTTP ${res.status}: ${text.slice(0, 180) || res.statusText}`);
  try {
    return JSON.parse(text);
  } catch {
    throw new ApiError(
      'Respons bukan JSON. Pastikan Web App di-deploy dengan akses "Anyone" dan URL berakhiran /exec.',
    );
  }
}

function wrapNetworkError(err) {
  if (err instanceof ApiError || err?.name === 'AbortError') return err;
  return new ApiError(`Gagal terhubung: ${err?.message || err}. Cek URL, koneksi, atau CORS.`);
}

export function normalizeOverview(raw = {}) {
  return {
    accounts: arr(raw.accounts).map((a) => ({
      ...a,
      account_id: S(a.account_id).trim(),
      handle: S(a.handle).trim().replace(/^@/, ''),
      monetization_type: S(a.monetization_type).trim().toUpperCase(),
      language: S(a.language).trim(),
      timezone: S(a.timezone).trim() || 'Asia/Jakarta',
      niche: S(a.niche).trim(),
      token_expires_at: S(a.token_expires_at).trim(),
      status: S(a.status).trim().toUpperCase(),
    })),
    projects: arr(raw.projects).map((p) => ({
      ...p,
      project_id: S(p.project_id).trim(),
      account_id: S(p.account_id).trim(),
      title: S(p.title),
      topic_tag: S(p.topic_tag),
      thread_nodes_json:
        typeof p.thread_nodes_json === 'string' ? p.thread_nodes_json : JSON.stringify(p.thread_nodes_json ?? []),
      scheduled_at: S(p.scheduled_at),
      status: S(p.status).trim().toUpperCase() || 'IDEA',
      root_post_id: S(p.root_post_id),
      published_url: S(p.published_url),
      published_at: S(p.published_at),
      last_error: S(p.last_error),
    })),
    insights: arr(raw.insights).map((r) => ({
      ...r,
      date: S(r.date),
      account_id: S(r.account_id),
      project_id: S(r.project_id),
      media_id: S(r.media_id),
      views: N(r.views),
      likes: N(r.likes),
      replies: N(r.replies),
      reposts: N(r.reposts),
      quotes: N(r.quotes),
      shares: N(r.shares),
    })),
  };
}

/** GET {gasWebAppUrl}?key={apiSecretKey}&action=overview */
export async function fetchOverview({ gasWebAppUrl, apiSecretKey }, { signal } = {}) {
  if (!gasWebAppUrl || !apiSecretKey) throw new ApiError('GAS Web App URL dan API Secret Key belum diisi di Settings.');
  const url = buildUrl(gasWebAppUrl, { key: apiSecretKey, action: 'overview' });
  let res;
  try {
    res = await fetch(url, { method: 'GET', redirect: 'follow', cache: 'no-store', signal });
  } catch (err) {
    throw wrapNetworkError(err);
  }
  const json = await readJson(res);
  if (!json?.ok) throw new ApiError(json?.error || json?.message || 'Backend mengembalikan ok:false.');
  return normalizeOverview(json);
}

/**
 * POST {gasWebAppUrl}?key={apiSecretKey}
 * Content-Type text/plain avoids the CORS preflight that Apps Script cannot answer.
 */
export async function upsertProject({ gasWebAppUrl, apiSecretKey }, payload) {
  if (!gasWebAppUrl || !apiSecretKey) throw new ApiError('GAS Web App URL dan API Secret Key belum diisi di Settings.');
  const url = buildUrl(gasWebAppUrl, { key: apiSecretKey });
  const body = JSON.stringify({
    action: 'upsert_project',
    project_id: payload.project_id,
    account_id: payload.account_id,
    title: payload.title,
    topic_tag: payload.topic_tag,
    thread_nodes_json: payload.thread_nodes_json,
    scheduled_at: payload.scheduled_at,
    status: payload.status,
    notify_telegram: !!payload.notify_telegram,
  });
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body,
    });
  } catch (err) {
    throw wrapNetworkError(err);
  }
  const json = await readJson(res);
  if (!json?.ok) throw new ApiError(json?.error || json?.message || 'Upsert gagal (ok:false).');
  return json;
}

// ------------------------------------------------------------ R2 Upload Worker
export const R2_ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const R2_MAX_BYTES = 8 * 1024 * 1024;

export function validateImageFile(file) {
  if (!file) return 'File kosong.';
  if (!R2_ALLOWED_TYPES.includes(file.type)) return `${file.name || 'File'}: format harus JPG, PNG, atau WEBP.`;
  if (file.size > R2_MAX_BYTES) return `${file.name || 'File'}: ukuran ${(file.size / 1048576).toFixed(1)} MB > 8 MB.`;
  return null;
}

/** POST {r2UploadUrl}?account={account_id} — raw body, X-API-Key header. */
export async function uploadToR2({ r2UploadUrl, r2UploadApiKey }, accountId, file) {
  if (!r2UploadUrl || !r2UploadApiKey) throw new ApiError('R2 Upload URL / API Key belum diisi di Settings.');
  const invalid = validateImageFile(file);
  if (invalid) throw new ApiError(invalid);
  const url = buildUrl(r2UploadUrl, { account: accountId });
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'X-API-Key': r2UploadApiKey, 'Content-Type': file.type },
      body: file,
    });
  } catch (err) {
    throw wrapNetworkError(err);
  }
  const json = await readJson(res);
  if (!json?.ok || !json?.url) throw new ApiError(json?.error || 'Upload R2 gagal.');
  return json; // { ok, key, url }
}
