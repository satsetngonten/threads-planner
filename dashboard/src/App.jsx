import { useCallback, useEffect, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import Header from './components/Header.jsx';
import SettingsModal from './components/SettingsModal.jsx';
import { useToast } from './components/Toast.jsx';
import { accountHref, useHashRoute } from './hooks/useHashRoute.js';
import { useOverview } from './hooks/useOverview.js';
import { useSettings } from './hooks/useSettings.js';
import { useTheme } from './hooks/useTheme.js';
import { clearPendingDraft, getPendingDraft } from './lib/extension.js';
import AccountDetail from './views/AccountDetail.jsx';
import Overview from './views/Overview.jsx';

export default function App() {
  const toast = useToast();
  const { theme, toggleTheme } = useTheme();
  const [settings, saveSettings] = useSettings();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pendingDraft, setPendingDraft] = useState(null);
  const [activeDraft, setActiveDraft] = useState(null);
  const route = useHashRoute();
  const overview = useOverview(settings);

  const openSettings = useCallback(() => setSettingsOpen(true), []);
  const closeSettings = useCallback(() => setSettingsOpen(false), []);

  // Poll extension for any Shopee auto-draft waiting to be reviewed.
  useEffect(() => {
    if (!settings.extensionId) return undefined;
    let cancelled = false;
    const check = async () => {
      try {
        const res = await getPendingDraft(settings.extensionId);
        if (!cancelled) setPendingDraft(res?.draft || null);
      } catch {
        /* extension unreachable or not reloaded yet */
      }
    };
    check();
    window.addEventListener('focus', check);
    return () => {
      cancelled = true;
      window.removeEventListener('focus', check);
    };
  }, [settings.extensionId]);

  const dismissPending = useCallback(async () => {
    const id = pendingDraft?.id;
    setPendingDraft(null);
    if (settings.extensionId && id) {
      try {
        await clearPendingDraft(settings.extensionId, id);
      } catch {
        /* ignore */
      }
    }
  }, [pendingDraft, settings.extensionId]);

  const openPendingInComposer = useCallback(async () => {
    if (!pendingDraft) return;
    const accounts = overview.data?.accounts || [];
    const targetAcc =
      accounts.find((a) => a.account_id === pendingDraft.account_id) ||
      (route.name === 'account' ? accounts.find((a) => a.account_id === route.accountId) : null) ||
      accounts[0];
    if (!targetAcc) {
      toast.warn('Belum ada akun tersedia. Pastikan koneksi backend aktif.');
      return;
    }
    setActiveDraft({ ...pendingDraft, targetAccountId: targetAcc.account_id });
    setPendingDraft(null);
    if (settings.extensionId) {
      try {
        await clearPendingDraft(settings.extensionId, pendingDraft.id);
      } catch {
        /* ignore */
      }
    }
    window.location.hash = accountHref(targetAcc.account_id, 'projek');
  }, [pendingDraft, overview.data, route, settings.extensionId, toast]);

  const account =
    route.name === 'account' ? overview.data?.accounts.find((a) => a.account_id === route.accountId) : null;

  return (
    <div className="min-h-dvh bg-canvas text-fg">
      <Header
        theme={theme}
        onToggleTheme={toggleTheme}
        onRefresh={overview.refresh}
        loading={overview.loading}
        onOpenSettings={openSettings}
        handle={account?.handle}
        mode={overview.mode}
      />
      {pendingDraft?.data && (
        <div className="border-b border-ok/30 bg-ok/10">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-2.5 sm:px-6">
            <Sparkles size={16} className="shrink-0 text-ok" />
            <div className="min-w-0 flex-1 text-sm">
              <b className="text-fg">Draft Shopee siap direview:</b>{' '}
              <span className="truncate text-muted">{pendingDraft.data.title || pendingDraft.product?.title}</span>
            </div>
            <button type="button" className="btn-primary h-8 px-3.5 text-xs" onClick={openPendingInComposer}>
              Buka di Composer
            </button>
            <button type="button" className="icon-btn h-8 w-8" onClick={dismissPending} aria-label="Abaikan draft">
              <X size={15} />
            </button>
          </div>
        </div>
      )}
      <main className="mx-auto max-w-6xl px-4 pb-28 pt-6 sm:px-6 sm:pt-8">
        {route.name === 'account' ? (
          <AccountDetail
            route={route}
            overview={overview}
            settings={settings}
            theme={theme}
            incomingDraft={activeDraft?.targetAccountId === route.accountId ? activeDraft : null}
            onConsumeIncomingDraft={() => setActiveDraft(null)}
          />
        ) : (
          <Overview
            overview={overview}
            onOpenSettings={openSettings}
            onEnableDemo={() => saveSettings({ ...settings, demoMode: true })}
          />
        )}
      </main>
      <SettingsModal open={settingsOpen} settings={settings} onSave={saveSettings} onClose={closeSettings} />
    </div>
  );
}
