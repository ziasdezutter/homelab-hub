import { ExternalLink, Loader2 } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ServiceCategory, ServiceMetric, ServiceSnapshot } from '../../types/service';

interface ServiceCardProps {
  snapshot: ServiceSnapshot;
  icon: ReactNode;
  accentClass?: string;
  subtitle?: string;
  pendingAction?: string | null;
  feedback?: { ok: boolean; message: string } | null;
  onAction?: (actionId: string) => void;
  footerActions?: ReactNode;
}

const CATEGORY_LABELS: Record<ServiceCategory, string> = {
  network: 'Netwerk',
  infra: 'Infra',
  media: 'Media',
  automation: 'Automatisering',
  gaming: 'Gaming',
};

const STATUS_META = {
  online: {
    label: 'Online',
    dot: 'bg-emerald-400',
    badge: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
    ring: 'hover:border-emerald-500/35',
  },
  degraded: {
    label: 'Aandacht',
    dot: 'bg-amber-400',
    badge: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
    ring: 'hover:border-amber-500/35',
  },
  offline: {
    label: 'Offline',
    dot: 'bg-rose-400',
    badge: 'border-rose-500/30 bg-rose-500/10 text-rose-300',
    ring: 'hover:border-rose-500/35',
  },
  unconfigured: {
    label: 'Niet ingesteld',
    dot: 'bg-slate-500',
    badge: 'border-slate-700 bg-slate-800/70 text-slate-400',
    ring: 'hover:border-slate-700',
  },
} as const;

function metricToneClass(tone: ServiceMetric['tone']): string {
  switch (tone) {
    case 'ok':
      return 'text-emerald-300';
    case 'warn':
      return 'text-amber-300';
    case 'danger':
      return 'text-rose-300';
    default:
      return 'text-slate-100';
  }
}

export function ServiceCard({
  snapshot,
  icon,
  accentClass = 'bg-sky-500/10 text-sky-400 border-sky-500/20',
  subtitle,
  pendingAction,
  feedback,
  onAction,
  footerActions,
}: ServiceCardProps) {
  const statusMeta = STATUS_META[snapshot.status];

  return (
    <article
      className={`group flex h-full flex-col justify-between rounded-2xl border border-slate-800/90 bg-slate-900/65 p-4 backdrop-blur-sm transition duration-200 hover:bg-slate-900/90 ${statusMeta.ring}`}
    >
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${accentClass}`}
            >
              {icon}
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold text-slate-100">{snapshot.name}</h2>
              <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-400">
                <span>{CATEGORY_LABELS[snapshot.category]}</span>
                {subtitle ? (
                  <>
                    <span className="text-slate-600">•</span>
                    <span className="truncate text-slate-500">{subtitle}</span>
                  </>
                ) : null}
              </div>
            </div>
          </div>

          <span
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium ${statusMeta.badge}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dot}`} />
            {statusMeta.label}
          </span>
        </div>

        {snapshot.metrics.length > 0 ? (
          <dl className="mt-4 grid grid-cols-2 gap-2">
            {snapshot.metrics.slice(0, 4).map((metric) => (
              <div
                key={metric.label}
                className="rounded-xl border border-slate-800/80 bg-slate-950/60 px-3 py-2"
              >
                <dt className="truncate text-[11px] text-slate-400">{metric.label}</dt>
                <dd
                  className={`mt-0.5 truncate text-sm font-semibold tabular-nums ${metricToneClass(metric.tone)}`}
                >
                  {metric.value}
                  {metric.unit ? (
                    <span className="ml-0.5 text-xs font-normal text-slate-400">{metric.unit}</span>
                  ) : null}
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <div className="mt-4 rounded-xl border border-dashed border-slate-800 bg-slate-950/40 px-3 py-4 text-xs text-slate-400">
            {snapshot.message ?? 'Geen live statistieken beschikbaar.'}
          </div>
        )}

        {snapshot.metrics.length > 0 && snapshot.message ? (
          <p className="mt-2.5 truncate text-xs text-slate-400" title={snapshot.message}>
            {snapshot.message}
          </p>
        ) : null}

        {feedback ? (
          <p
            className={`mt-2 rounded-lg border px-2.5 py-1.5 text-[11px] ${
              feedback.ok
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
            }`}
          >
            {feedback.message}
          </p>
        ) : null}
      </div>

      <footer className="mt-4 flex items-center justify-between gap-2 border-t border-slate-800/80 pt-3">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          {snapshot.latencyMs !== null ? (
            <span className="rounded-md bg-slate-950/80 px-2 py-1 text-[11px] font-medium tabular-nums text-slate-300 ring-1 ring-slate-800">
              {snapshot.latencyMs} ms
            </span>
          ) : (
            <span className="rounded-md bg-slate-950/50 px-2 py-1 text-[11px] text-slate-500 ring-1 ring-slate-800/70">
              — ms
            </span>
          )}

          {snapshot.actions?.map((action) => {
            const actionKey = `${snapshot.id}:${action.id}`;
            const isBusy = pendingAction === actionKey;
            const variantClass =
              action.variant === 'warning'
                ? 'border-amber-500/30 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
                : 'border-sky-500/30 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20';
            return (
              <button
                key={action.id}
                type="button"
                disabled={isBusy || Boolean(pendingAction)}
                onClick={() => onAction?.(action.id)}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition disabled:opacity-50 ${variantClass}`}
              >
                {isBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                <span>{action.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {footerActions}
          {snapshot.webUrl ? (
            <a
              href={snapshot.webUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Open ${snapshot.name}`}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-700/90 bg-slate-800/70 px-2.5 py-1 text-[11px] font-medium text-slate-200 transition hover:border-sky-500/50 hover:bg-slate-800 hover:text-white"
            >
              <span>Open</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          ) : (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-800 bg-slate-900/40 px-2.5 py-1 text-[11px] text-slate-600">
              Geen link
            </span>
          )}
        </div>
      </footer>
    </article>
  );
}
