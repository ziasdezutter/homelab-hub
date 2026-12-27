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
  Server,
  Shield,
  Terminal,
  X,
} from 'lucide-react';
import { type ComponentType, type FormEvent, useEffect, useState } from 'react';
import type {
  CustomServiceColor,
  CustomServiceIcon,
  CustomServicePayload,
  ServiceCategory,
  ServiceSnapshot,
} from '../types/service';

interface CustomServiceModalProps {
  open: boolean;
  editing: ServiceSnapshot | null;
  onClose: () => void;
  onSave: (
    payload: CustomServicePayload,
    editingId: string | null,
  ) => Promise<{ ok: boolean; error?: string }>;
}

const CATEGORIES: { value: ServiceCategory; label: string }[] = [
  { value: 'infra', label: 'Infra' },
  { value: 'network', label: 'Netwerk' },
  { value: 'media', label: 'Media' },
  { value: 'automation', label: 'Automatisering' },
  { value: 'gaming', label: 'Gaming' },
];

const ICON_OPTIONS: {
  value: CustomServiceIcon;
  label: string;
  Icon: ComponentType<{ className?: string }>;
}[] = [
  { value: 'globe', label: 'Web', Icon: Globe },
  { value: 'server', label: 'Server', Icon: Server },
  { value: 'database', label: 'Database', Icon: Database },
  { value: 'shield', label: 'Beveiliging', Icon: Shield },
  { value: 'hard-drive', label: 'Opslag', Icon: HardDrive },
  { value: 'activity', label: 'Monitor', Icon: Activity },
  { value: 'terminal', label: 'Terminal', Icon: Terminal },
  { value: 'film', label: 'Media', Icon: Film },
  { value: 'home', label: 'Huis', Icon: Home },
  { value: 'gamepad', label: 'Gaming', Icon: Gamepad2 },
  { value: 'cloud', label: 'Cloud', Icon: Cloud },
  { value: 'box', label: 'Container', Icon: Box },
];

const COLOR_OPTIONS: { value: CustomServiceColor; label: string; swatch: string }[] = [
  { value: 'sky', label: 'Hemelsblauw', swatch: 'bg-sky-400' },
  { value: 'emerald', label: 'Smaragd', swatch: 'bg-emerald-400' },
  { value: 'amber', label: 'Amber', swatch: 'bg-amber-400' },
  { value: 'rose', label: 'Roze', swatch: 'bg-rose-400' },
  { value: 'violet', label: 'Violet', swatch: 'bg-violet-400' },
  { value: 'cyan', label: 'Cyaan', swatch: 'bg-cyan-400' },
  { value: 'orange', label: 'Oranje', swatch: 'bg-orange-400' },
  { value: 'slate', label: 'Grijs', swatch: 'bg-slate-400' },
];

export function CustomServiceModal({ open, editing, onClose, onSave }: CustomServiceModalProps) {
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [category, setCategory] = useState<ServiceCategory>('infra');
  const [icon, setIcon] = useState<CustomServiceIcon>('globe');
  const [color, setColor] = useState<CustomServiceColor>('sky');
  const [statusCheck, setStatusCheck] = useState(true);
  const [insecureTls, setInsecureTls] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    if (editing?.custom) {
      setName(editing.name);
      setUrl(editing.custom.url);
      setCategory(editing.category);
      setIcon(editing.custom.icon);
      setColor(editing.custom.color);
      setStatusCheck(editing.custom.statusCheck);
      setInsecureTls(editing.custom.insecureTls);
    } else {
      setName('');
      setUrl('');
      setCategory('infra');
      setIcon('globe');
      setColor('sky');
      setStatusCheck(true);
      setInsecureTls(false);
    }
    setError(null);
    setSaving(false);
  }, [open, editing]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, saving, onClose]);

  if (!open) {
    return null;
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);

    const trimmedName = name.trim();
    const trimmedUrl = url.trim();
    if (!trimmedName) {
      setError('Vul een naam in.');
      return;
    }

    try {
      const parsed = new URL(trimmedUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        setError('Gebruik een geldige http:// of https:// URL.');
        return;
      }
    } catch {
      setError('Gebruik een geldige http:// of https:// URL.');
      return;
    }

    setSaving(true);
    const result = await onSave(
      {
        name: trimmedName,
        url: trimmedUrl,
        category,
        icon,
        color,
        statusCheck,
        insecureTls: statusCheck ? insecureTls : false,
      },
      editing ? editing.id : null,
    );
    setSaving(false);

    if (!result.ok) {
      setError(result.error ?? 'Opslaan mislukt.');
      return;
    }
    onClose();
  };

  return (
    <dialog
      open
      aria-labelledby="custom-service-modal-title"
      className="fixed inset-0 z-50 m-0 flex h-full w-full max-h-none max-w-none items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      onClick={(event) => {
        if (event.target === event.currentTarget && !saving) {
          onClose();
        }
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !saving) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 id="custom-service-modal-title" className="text-base font-semibold text-slate-100">
            {editing ? 'Service bewerken' : 'Eigen service toevoegen'}
          </h2>
          <button
            type="button"
            aria-label="Sluiten"
            disabled={saving}
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="cs-name" className="mb-1 block text-xs font-medium text-slate-300">
                Naam
              </label>
              <input
                id="cs-name"
                type="text"
                maxLength={60}
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="bv. Uptime Kuma"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="cs-category"
                className="mb-1 block text-xs font-medium text-slate-300"
              >
                Categorie
              </label>
              <select
                id="cs-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as ServiceCategory)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
              >
                {CATEGORIES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="cs-url" className="mb-1 block text-xs font-medium text-slate-300">
              URL
            </label>
            <input
              id="cs-url"
              type="url"
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://service.example.local"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-medium text-slate-300">Icoon</span>
            <div className="grid grid-cols-6 gap-1.5">
              {ICON_OPTIONS.map(({ value, label, Icon }) => {
                const selected = icon === value;
                return (
                  <button
                    key={value}
                    type="button"
                    title={label}
                    aria-label={label}
                    aria-pressed={selected}
                    onClick={() => setIcon(value)}
                    className={`flex h-9 items-center justify-center rounded-lg border transition ${
                      selected
                        ? 'border-sky-500/60 bg-sky-500/20 text-sky-300'
                        : 'border-slate-800 bg-slate-950/70 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-medium text-slate-300">Kleur</span>
            <div className="flex flex-wrap items-center gap-2">
              {COLOR_OPTIONS.map((item) => {
                const selected = color === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    title={item.label}
                    aria-label={item.label}
                    aria-pressed={selected}
                    onClick={() => setColor(item.value)}
                    className={`flex h-7 w-7 items-center justify-center rounded-full border transition ${
                      selected
                        ? 'scale-110 border-white ring-2 ring-sky-500/50'
                        : 'border-slate-700 hover:border-slate-500'
                    }`}
                  >
                    <span className={`h-4 w-4 rounded-full ${item.swatch}`} />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/50 p-3">
            <label className="flex cursor-pointer items-center gap-2.5 text-xs text-slate-200">
              <input
                type="checkbox"
                checked={statusCheck}
                onChange={(e) => setStatusCheck(e.target.checked)}
                className="h-4 w-4 rounded border-slate-600 bg-slate-900 accent-sky-500"
              />
              <span>HTTP status-check uitvoeren</span>
            </label>

            {statusCheck ? (
              <label className="flex cursor-pointer items-center gap-2.5 text-xs text-slate-400">
                <input
                  type="checkbox"
                  checked={insecureTls}
                  onChange={(e) => setInsecureTls(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-600 bg-slate-900 accent-sky-500"
                />
                <span>Self-signed TLS-certificaat toestaan</span>
              </label>
            ) : null}
          </div>

          {error ? (
            <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </p>
          ) : null}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="rounded-lg border border-slate-700 bg-slate-800/60 px-3.5 py-2 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white disabled:opacity-60"
            >
              Annuleren
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/20 px-3.5 py-2 text-xs font-medium text-sky-100 transition hover:bg-sky-500/30 disabled:opacity-60"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              <span>{editing ? 'Opslaan' : 'Toevoegen'}</span>
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}
