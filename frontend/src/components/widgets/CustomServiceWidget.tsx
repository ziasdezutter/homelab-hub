import {
  Activity,
  Box,
  Cloud,
  Database,
  Film,
  Gamepad2,
  Globe,
  HardDrive,
  Home,
  Loader2,
  Pencil,
  Server,
  Shield,
  Terminal,
  Trash2,
} from 'lucide-react';
import { type ComponentType, useState } from 'react';
import type { CustomServiceColor, CustomServiceIcon, ServiceSnapshot } from '../../types/service';
import { ServiceCard } from './ServiceCard';

interface CustomServiceWidgetProps {
  snapshot: ServiceSnapshot;
  onEdit: (snapshot: ServiceSnapshot) => void;
  onDelete: (id: string) => Promise<{ ok: boolean; error?: string }>;
}

const ICON_COMPONENTS: Record<CustomServiceIcon, ComponentType<{ className?: string }>> = {
  globe: Globe,
  server: Server,
  database: Database,
  shield: Shield,
  'hard-drive': HardDrive,
  activity: Activity,
  terminal: Terminal,
  film: Film,
  home: Home,
  gamepad: Gamepad2,
  cloud: Cloud,
  box: Box,
};

const COLOR_ACCENTS: Record<CustomServiceColor, string> = {
  sky: 'border-sky-500/25 bg-sky-500/10 text-sky-400',
  emerald: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-400',
  amber: 'border-amber-500/25 bg-amber-500/10 text-amber-400',
  rose: 'border-rose-500/25 bg-rose-500/10 text-rose-400',
  violet: 'border-violet-500/25 bg-violet-500/10 text-violet-400',
  cyan: 'border-cyan-500/25 bg-cyan-500/10 text-cyan-400',
  orange: 'border-orange-500/25 bg-orange-500/10 text-orange-400',
  slate: 'border-slate-500/25 bg-slate-500/10 text-slate-300',
};

export function CustomServiceWidget({ snapshot, onEdit, onDelete }: CustomServiceWidgetProps) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const iconKey: CustomServiceIcon = snapshot.custom?.icon ?? 'globe';
  const colorKey: CustomServiceColor = snapshot.custom?.color ?? 'sky';
  const Icon = ICON_COMPONENTS[iconKey] ?? Globe;
  const accentClass = COLOR_ACCENTS[colorKey] ?? COLOR_ACCENTS.sky;

  const handleConfirmDelete = async () => {
    setDeleting(true);
    setDeleteError(null);
    const result = await onDelete(snapshot.id);
    if (!result.ok) {
      setDeleteError(result.error ?? 'Verwijderen mislukt');
      setDeleting(false);
      setConfirmingDelete(false);
    }
  };

  const footerActions = confirmingDelete ? (
    <div className="flex items-center gap-1">
      <button
        type="button"
        disabled={deleting}
        onClick={() => void handleConfirmDelete()}
        className="inline-flex items-center gap-1 rounded-md border border-rose-500/40 bg-rose-500/15 px-2 py-1 text-[11px] font-medium text-rose-300 transition hover:bg-rose-500/25 disabled:opacity-60"
      >
        {deleting ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
        <span>Verwijder?</span>
      </button>
      <button
        type="button"
        disabled={deleting}
        onClick={() => setConfirmingDelete(false)}
        className="rounded-md border border-slate-700 bg-slate-900/70 px-2 py-1 text-[11px] text-slate-400 transition hover:text-slate-200 disabled:opacity-60"
      >
        Annuleer
      </button>
    </div>
  ) : (
    <div className="flex items-center gap-1">
      <button
        type="button"
        aria-label={`Bewerk ${snapshot.name}`}
        onClick={() => onEdit(snapshot)}
        className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-800 bg-slate-900/70 text-slate-400 transition hover:border-sky-500/40 hover:text-sky-300"
      >
        <Pencil className="h-3 w-3" />
      </button>
      <button
        type="button"
        aria-label={`Verwijder ${snapshot.name}`}
        onClick={() => {
          setDeleteError(null);
          setConfirmingDelete(true);
        }}
        className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-800 bg-slate-900/70 text-slate-400 transition hover:border-rose-500/40 hover:text-rose-300"
      >
        <Trash2 className="h-3 w-3" />
      </button>
    </div>
  );

  return (
    <ServiceCard
      snapshot={snapshot}
      icon={<Icon className="h-5 w-5" />}
      accentClass={accentClass}
      subtitle="Eigen service"
      feedback={deleteError ? { ok: false, message: deleteError } : null}
      footerActions={footerActions}
    />
  );
}
