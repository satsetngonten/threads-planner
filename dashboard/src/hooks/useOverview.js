import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchOverview, upsertProject } from '../lib/api.js';
import { createMockOverview } from '../lib/mock.js';

const clone = (o) => JSON.parse(JSON.stringify(o));

function mergeProject(data, payload, extra = {}) {
  const projects = [...data.projects];
  const idx = projects.findIndex((p) => p.project_id === payload.project_id);
  const base = idx >= 0 ? projects[idx] : { root_post_id: '', published_url: '', published_at: '', last_error: '' };
  const { notify_telegram, action, ...fields } = payload; // eslint-disable-line no-unused-vars
  const next = { ...base, ...fields, ...extra };
  if (idx >= 0) projects[idx] = next;
  else projects.unshift(next);
  return { ...data, projects };
}

/**
 * Loads the overview payload (live GAS or Demo) and exposes saveProject().
 * mode: 'demo' | 'live' | 'unconfigured'
 */
export function useOverview(settings) {
  const configured = !!(settings.gasWebAppUrl && settings.apiSecretKey);
  const mode = settings.demoMode ? 'demo' : configured ? 'live' : 'unconfigured';

  const [state, setState] = useState({ data: null, loading: false, error: null, updatedAt: null });
  const demoRef = useRef(null);
  const abortRef = useRef(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const refresh = useCallback(async () => {
    abortRef.current?.abort();
    if (mode === 'unconfigured') {
      setState({ data: null, loading: false, error: null, updatedAt: null });
      return;
    }
    setState((s) => ({ ...s, loading: true, error: null }));
    if (mode === 'demo') {
      if (!demoRef.current) demoRef.current = createMockOverview();
      await new Promise((r) => setTimeout(r, 250));
      setState({ data: clone(demoRef.current), loading: false, error: null, updatedAt: new Date() });
      return;
    }
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      const data = await fetchOverview(settingsRef.current, { signal: ctrl.signal });
      if (ctrl.signal.aborted) return;
      setState({ data, loading: false, error: null, updatedAt: new Date() });
    } catch (err) {
      if (err?.name === 'AbortError') return;
      setState((s) => ({ ...s, loading: false, error: err?.message || String(err) }));
    }
  }, [mode, settings.gasWebAppUrl, settings.apiSecretKey]);

  useEffect(() => {
    refresh();
    return () => abortRef.current?.abort();
  }, [refresh]);

  const saveProject = useCallback(
    async (payload) => {
      if (mode === 'demo') {
        await new Promise((r) => setTimeout(r, 350));
        demoRef.current = mergeProject(demoRef.current || createMockOverview(), payload);
        setState((s) => ({ ...s, data: clone(demoRef.current), updatedAt: new Date() }));
        return { ok: true, project_id: payload.project_id, demo: true };
      }
      if (mode !== 'live') throw new Error('Backend belum dikonfigurasi. Buka Settings.');
      const res = await upsertProject(settingsRef.current, payload);
      const savedId = res.project_id || res.project?.project_id || payload.project_id;
      const finalPayload = { ...payload, project_id: savedId };
      setState((s) => (s.data ? { ...s, data: mergeProject(s.data, finalPayload, res.project || {}) } : s));
      // Background re-sync so server-side fields (e.g. last_error) stay authoritative.
      setTimeout(() => refresh(), 1200);
      return { ...res, project_id: savedId };
    },
    [mode, refresh],
  );

  return { ...state, mode, refresh, saveProject };
}
