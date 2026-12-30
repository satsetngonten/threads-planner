import { useEffect, useState } from 'react';
import { CheckCircle2, Eye, EyeOff, Plug, PlugZap, X, XCircle } from 'lucide-react';
import { fetchOverview } from '../lib/api.js';
import { pingExtension } from '../lib/extension.js';
import { DEFAULT_SETTINGS } from '../hooks/useSettings.js';
import { Spinner } from './ui.jsx';

function SecretInput({ value, onChange, placeholder, id }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input
        id={id}
        className="input pr-10 font-mono"
        type={show ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
      />
      <button
        type="button"
        className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-muted hover:text-fg"
        onClick={() => setShow((s) => !s)}
        aria-label={show ? 'Sembunyikan' : 'Tampilkan'}
      >
        {show ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </div>
  );
}

function Result({ state }) {
  if (!state) return null;
  if (state.loading) return <span className="inline-flex items-center gap-2 text-sm text-muted"><Spinner size={14} /> Menguji…</span>;
  return (
    <span className={`inline-flex items-start gap-1.5 text-sm ${state.ok ? 'text-ok' : 'text-danger'}`}>
      {state.ok ? <CheckCircle2 size={16} className="mt-0.5 shrink-0" /> : <XCircle size={16} className="mt-0.5 shrink-0" />}
      <span className="tnum">{state.message}</span>
    </span>
  );
}

export default function SettingsModal({ open, settings, onSave, onClose }) {
  const [form, setForm] = useState(settings);
  const [gasTest, setGasTest] = useState(null);
  const [extTest, setExtTest] = useState(null);

  useEffect(() => {
    if (open) {
      setForm(settings);
      setGasTest(null);
      setExtTest(null);
    }
  }, [open, settings]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);

  if (!open) return null;
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  async function testConnection() {
    setGasTest({ loading: true });
    try {
      const data = await fetchOverview(form);
      setGasTest({
        ok: true,
        message: `Terhubung · ${data.accounts.length} akun · ${data.projects.length} projek · ${data.insights.length} baris insight`,
      });
    } catch (err) {
      setGasTest({ ok: false, message: err.message });
    }
  }

  async function testExtension() {
    setExtTest({ loading: true });
    try {
      const res = await pingExtension(form.extensionId);
      setExtTest({ ok: true, message: `${res.name || 'Bridge'} v${res.version || '?'} aktif` });
    } catch (err) {
      setExtTest({ ok: false, message: err.message });
    }
  }

  function submit(e) {
    e.preventDefault();
    onSave(form);
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center sm:p-6" onMouseDown={onClose}>
      <form
        onSubmit={submit}
        onMouseDown={(e) => e.stopPropagation()}
        className="animate-fade-up flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-card border border-line bg-surface sm:rounded-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <div>
            <h2 id="settings-title" className="text-base font-bold">Settings</h2>
            <p className="text-xs text-muted">Disimpan hanya di localStorage browser ini.</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Tutup">
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          <label className="flex cursor-pointer items-center justify-between gap-4 rounded-2xl border border-line bg-canvas px-4 py-3">
            <span>
              <span className="block text-sm font-semibold">Demo Mode</span>
              <span className="block text-xs text-muted">Tampilkan data contoh realistis tanpa kredensial.</span>
            </span>
            <span className="relative inline-flex">
              <input
                type="checkbox"
                className="peer sr-only"
                checked={!!form.demoMode}
                onChange={(e) => set('demoMode')(e.target.checked)}
              />
              <span className="h-6 w-11 rounded-full bg-elevated ring-1 ring-line transition-colors peer-checked:bg-fg" />
              <span className="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-muted transition-transform peer-checked:translate-x-5 peer-checked:bg-canvas" />
            </span>
          </label>

          <section className="space-y-3">
            <h3 className="text-sm font-semibold">Google Apps Script Backend</h3>
            <div>
              <label className="label" htmlFor="gasWebAppUrl">GAS Web App URL</label>
              <input
                id="gasWebAppUrl"
                className="input font-mono"
                value={form.gasWebAppUrl}
                onChange={(e) => set('gasWebAppUrl')(e.target.value)}
                placeholder="https://script.google.com/macros/s/…/exec"
                spellCheck={false}
              />
            </div>
            <div>
              <label className="label" htmlFor="apiSecretKey">API_SECRET_KEY</label>
              <SecretInput id="apiSecretKey" value={form.apiSecretKey} onChange={set('apiSecretKey')} placeholder="••••••••" />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                className="btn-secondary"
                onClick={testConnection}
                disabled={!form.gasWebAppUrl || !form.apiSecretKey || gasTest?.loading}
              >
                <PlugZap size={16} /> Test Connection
              </button>
              <Result state={gasTest} />
            </div>
          </section>

          <section className="space-y-3 border-t border-line pt-5">
            <h3 className="text-sm font-semibold">Cloudflare R2 Upload Worker</h3>
            <div>
              <label className="label" htmlFor="r2UploadUrl">R2 Upload URL</label>
              <input
                id="r2UploadUrl"
                className="input font-mono"
                value={form.r2UploadUrl}
                onChange={(e) => set('r2UploadUrl')(e.target.value)}
                placeholder={DEFAULT_SETTINGS.r2UploadUrl}
                spellCheck={false}
              />
            </div>
            <div>
              <label className="label" htmlFor="r2UploadApiKey">UPLOAD_API_KEY</label>
              <SecretInput id="r2UploadApiKey" value={form.r2UploadApiKey} onChange={set('r2UploadApiKey')} placeholder="••••••••" />
            </div>
          </section>

          <section className="space-y-3 border-t border-line pt-5">
            <h3 className="text-sm font-semibold">Chrome Extension Bridge <span className="font-normal text-muted">(opsional)</span></h3>
            <div>
              <label className="label" htmlFor="extensionId">Extension ID</label>
              <input
                id="extensionId"
                className="input font-mono"
                value={form.extensionId}
                onChange={(e) => set('extensionId')(e.target.value)}
                placeholder="abcdefghijklmnopabcdefghijklmnop"
                spellCheck={false}
              />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" className="btn-secondary" onClick={testExtension} disabled={!form.extensionId || extTest?.loading}>
                <Plug size={16} /> Tes Extension
              </button>
              <Result state={extTest} />
            </div>
          </section>
        </div>

        <div className="flex justify-end gap-2 border-t border-line px-5 py-4">
          <button type="button" className="btn-ghost" onClick={onClose}>Batal</button>
          <button type="submit" className="btn-primary">Simpan</button>
        </div>
      </form>
    </div>
  );
}
