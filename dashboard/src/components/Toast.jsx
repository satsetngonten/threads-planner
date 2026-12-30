import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';

const ToastContext = createContext(null);

const ICONS = {
  success: <CheckCircle2 size={16} className="text-ok" />,
  error: <XCircle size={16} className="text-danger" />,
  warn: <AlertTriangle size={16} className="text-warn" />,
  info: <Info size={16} className="text-link" />,
};

export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);

  const push = useCallback((type, message, duration) => {
    const id = Math.random().toString(36).slice(2);
    setItems((list) => [...list.slice(-3), { id, type, message }]);
    setTimeout(() => setItems((list) => list.filter((t) => t.id !== id)), duration);
  }, []);

  const api = useMemo(
    () => ({
      success: (m) => push('success', m, 3200),
      info: (m) => push('info', m, 3600),
      warn: (m) => push('warn', m, 5200),
      error: (m) => push('error', m, 6500),
    }),
    [push],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-24 z-[70] flex flex-col items-center gap-2 px-4"
        role="status"
        aria-live="polite"
      >
        {items.map((t) => (
          <div
            key={t.id}
            className="animate-fade-up pointer-events-auto flex max-w-md items-start gap-2 rounded-2xl border border-line bg-elevated px-4 py-2.5 text-sm text-fg"
          >
            <span className="mt-0.5 shrink-0">{ICONS[t.type]}</span>
            <span className="leading-snug">{t.message}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
