import { useCallback, useEffect, useState } from 'react';

export const SETTINGS_KEY = 'tp.settings.v1';

export const DEFAULT_SETTINGS = {
  gasWebAppUrl: '',
  apiSecretKey: '',
  r2UploadUrl: 'https://threads-r2-uploader.satset-ngonten.workers.dev',
  r2UploadApiKey: '',
  extensionId: '',
  demoMode: true,
};

export function loadSettings() {
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
    return { ...DEFAULT_SETTINGS, ...raw };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function useSettings() {
  const [settings, setSettings] = useState(loadSettings);

  const save = useCallback((next) => {
    const merged = { ...DEFAULT_SETTINGS, ...next };
    for (const k of Object.keys(merged)) if (typeof merged[k] === 'string') merged[k] = merged[k].trim();
    merged.r2UploadUrl = merged.r2UploadUrl.replace(/\/+$/, '') || DEFAULT_SETTINGS.r2UploadUrl;
    merged.demoMode = !!merged.demoMode;
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(merged));
    } catch {
      /* storage may be unavailable (private mode) */
    }
    setSettings(merged);
  }, []);

  // Keep multiple tabs in sync.
  useEffect(() => {
    const onStorage = (e) => e.key === SETTINGS_KEY && setSettings(loadSettings());
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  return [settings, save];
}
