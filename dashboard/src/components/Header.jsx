import { Moon, RefreshCw, Settings, Sun } from 'lucide-react';
import { ThreadsGlyph } from './ui.jsx';
import { overviewHref } from '../hooks/useHashRoute.js';

export default function Header({ theme, onToggleTheme, onRefresh, loading, onOpenSettings, handle, mode }) {
  return (
    <header className="sticky top-0 z-40 h-header header-glass border-b border-line">
      <div className="mx-auto flex h-full max-w-6xl items-center gap-3 px-4 sm:px-6">
        <a href={overviewHref} className="flex min-w-0 items-center gap-2.5 text-fg" aria-label="Threads Planner — Overview">
          <ThreadsGlyph size={26} />
          <span className="whitespace-nowrap text-[17px] font-bold tracking-tight">Threads Planner</span>
        </a>
        {handle && (
          <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-[15px]">
            <span className="text-muted">/</span>
            <span className="truncate font-semibold text-fg">@{handle}</span>
          </nav>
        )}
        {mode === 'demo' && (
          <span className="hidden h-6 items-center rounded-full border border-line px-2.5 text-[11px] font-semibold uppercase tracking-wide text-muted sm:inline-flex">
            Demo
          </span>
        )}
        <div className="ml-auto flex items-center gap-1">
          <button className="icon-btn" onClick={onRefresh} disabled={loading} title="Refresh data" aria-label="Refresh data">
            <RefreshCw size={18} className={loading ? 'animate-spin' : ''} />
          </button>
          <button
            className="icon-btn"
            onClick={onToggleTheme}
            title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
            aria-label="Toggle theme"
          >
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <button className="icon-btn" onClick={onOpenSettings} title="Settings" aria-label="Settings">
            <Settings size={18} />
          </button>
        </div>
      </div>
    </header>
  );
}
