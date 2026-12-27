import { Pause, Play, Plus, RefreshCw, Server } from 'lucide-react';
import type { ServiceSnapshot } from '../types/service';

interface HeaderBarProps {
  title: string;
  services: ServiceSnapshot[];
  checkedAt: string | null;
  refreshing: boolean;
  autoRefresh: boolean;
  onToggleAutoRefresh: () => void;
  onRefresh: () => void;
  onAddService: () => void;
}

function formatClock(iso: string | null): string {
  if (!iso) {
    return '—';
  }
  const date = new Date(iso);
  return date.toLocaleTimeString('nl-NL', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function HeaderBar({
  title,
  services,
  checkedAt,
  refreshing,
  autoRefresh,
  onToggleAutoRefresh,
  onRefresh,
  onAddService,
}: HeaderBarProps) {
  const counts = {
    online: services.filter((s) => s.status === 'online').length,
    degraded: services.filter((s) => s.status === 'degraded').length,
    offline: services.filter((s) => s.status === 'offline').length,
    unconfigured: services.filter((s) => s.status === 'unconfigured').length,
  };

  return (
    <header className="mb-6 flex flex-col gap-4 border-b border-slate-800/80 pb-5 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex items-center gap-3.5">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-sky-500/30 bg-sky-500/10 text-sky-400 shadow-[0_0_24px_-6px_rgba(56,189,248,0.45)]">
          <Server className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <h1 className="truncate text-xl font-semibold tracking-tight text-slate-50 sm:text-2xl">
            {title}
          </h1>
          <p className="text-xs text-slate-400 sm:text-sm">
            Centraal overzicht • Laatste check:{' '}
            <span className="tabular-nums text-slate-300">{formatClock(checkedAt)}</span>
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-800/90 bg-slate-900/70 px-2.5 py-1.5 text-xs">
          <span className="inline-flex items-center gap-1.5 px-1.5 text-emerald-400">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            <strong className="tabular-nums">{counts.online}</strong>
            <span className="hidden sm:inline text-slate-400">online</span>
          </span>
          <span className="h-3.5 w-px bg-slate-800" />
          <span className="inline-flex items-center gap-1.5 px-1.5 text-amber-400">
            <span className="h-2 w-2 rounded-full bg-amber-400" />
            <strong className="tabular-nums">{counts.degraded}</strong>
            <span className="hidden sm:inline text-slate-400">aandacht</span>
          </span>
          <span className="h-3.5 w-px bg-slate-800" />
          <span className="inline-flex items-center gap-1.5 px-1.5 text-rose-400">
            <span className="h-2 w-2 rounded-full bg-rose-400" />
            <strong className="tabular-nums">{counts.offline}</strong>
            <span className="hidden sm:inline text-slate-400">offline</span>
          </span>
          <span className="h-3.5 w-px bg-slate-800" />
          <span className="inline-flex items-center gap-1.5 px-1.5 text-slate-400">
            <span className="h-2 w-2 rounded-full bg-slate-500" />
            <strong className="tabular-nums">{counts.unconfigured}</strong>
            <span className="hidden sm:inline text-slate-500">in te stellen</span>
          </span>
        </div>

        <button
          type="button"
          onClick={onToggleAutoRefresh}
          aria-pressed={autoRefresh}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
            autoRefresh
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
              : 'border-slate-700 bg-slate-900/70 text-slate-400 hover:border-slate-600 hover:text-slate-200'
          }`}
        >
          {autoRefresh ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          <span>{autoRefresh ? 'Auto 15s' : 'Gepauzeerd'}</span>
        </button>

        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/80 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-sky-500/40 hover:bg-slate-800 disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin text-sky-400' : ''}`} />
          <span>Ververs</span>
        </button>

        <button
          type="button"
          onClick={onAddService}
          aria-label="Service toevoegen"
          className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-medium text-sky-200 transition hover:border-sky-400/60 hover:bg-sky-500/25 hover:text-white"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Service</span>
        </button>
      </div>
    </header>
  );
}
