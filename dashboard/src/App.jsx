import { useCallback, useState } from 'react';
import Header from './components/Header.jsx';
import SettingsModal from './components/SettingsModal.jsx';
import { useHashRoute } from './hooks/useHashRoute.js';
import { useOverview } from './hooks/useOverview.js';
import { useSettings } from './hooks/useSettings.js';
import { useTheme } from './hooks/useTheme.js';
import AccountDetail from './views/AccountDetail.jsx';
import Overview from './views/Overview.jsx';

export default function App() {
  const { theme, toggleTheme } = useTheme();
  const [settings, saveSettings] = useSettings();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const route = useHashRoute();
  const overview = useOverview(settings);

  const openSettings = useCallback(() => setSettingsOpen(true), []);
  const closeSettings = useCallback(() => setSettingsOpen(false), []);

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
      <main className="mx-auto max-w-6xl px-4 pb-28 pt-6 sm:px-6 sm:pt-8">
        {route.name === 'account' ? (
          <AccountDetail route={route} overview={overview} settings={settings} theme={theme} />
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
