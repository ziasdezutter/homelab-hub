export type BuiltinServiceId =
  | 'pihole'
  | 'immich'
  | 'truenas'
  | 'router'
  | 'npm'
  | 'portainer'
  | 'crafty'
  | 'homeassistant';

export type CustomServiceId = `custom-${string}`;

export type ServiceId = BuiltinServiceId | CustomServiceId;

export const SERVICE_CATEGORIES = ['network', 'infra', 'media', 'automation', 'gaming'] as const;
export type ServiceCategory = (typeof SERVICE_CATEGORIES)[number];

export const CUSTOM_SERVICE_ICONS = [
  'globe',
  'server',
  'database',
  'shield',
  'hard-drive',
  'activity',
  'terminal',
  'film',
  'home',
  'gamepad',
  'cloud',
  'box',
] as const;
export type CustomServiceIcon = (typeof CUSTOM_SERVICE_ICONS)[number];

export const CUSTOM_SERVICE_COLORS = [
  'sky',
  'emerald',
  'amber',
  'rose',
  'violet',
  'cyan',
  'orange',
  'slate',
] as const;
export type CustomServiceColor = (typeof CUSTOM_SERVICE_COLORS)[number];

export interface CustomServiceMeta {
  url: string;
  icon: CustomServiceIcon;
  color: CustomServiceColor;
  statusCheck: boolean;
  insecureTls: boolean;
}

export type ServiceStatus = 'online' | 'degraded' | 'offline' | 'unconfigured';

export interface ServiceMetric {
  label: string;
  value: string;
  unit?: string;
  tone?: 'default' | 'ok' | 'warn' | 'danger';
}

export interface ServiceAction {
  id: string;
  label: string;
  variant?: 'default' | 'warning';
}

export interface ServiceSnapshot {
  id: ServiceId;
  name: string;
  category: ServiceCategory;
  status: ServiceStatus;
  latencyMs: number | null;
  webUrl: string | null;
  metrics: ServiceMetric[];
  actions?: ServiceAction[];
  message?: string;
  isPlaceholder?: boolean;
  custom?: CustomServiceMeta;
  checkedAt: string;
}

export interface ActionResult {
  ok: boolean;
  message: string;
}

export interface ServiceAdapter {
  readonly id: ServiceId;
  getSnapshot(signal?: AbortSignal): Promise<ServiceSnapshot>;
  executeAction?(actionId: string): Promise<ActionResult>;
}

export interface BaseServiceConfig {
  url?: string;
  publicUrl?: string;
  insecureTls?: boolean;
}

export function normalizeBaseUrl(raw?: string): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return null;
  }
}

export function resolveWebUrl(url?: string, publicUrl?: string): string | null {
  return normalizeBaseUrl(publicUrl) ?? normalizeBaseUrl(url);
}

export function sanitizeError(err: unknown): string {
  if (!(err instanceof Error)) {
    return 'Onbekende verbindingsfout';
  }

  const name = err.name;
  const msg = err.message.toLowerCase();
  const causeCode =
    typeof err.cause === 'object' && err.cause !== null && 'code' in err.cause
      ? String((err.cause as { code?: unknown }).code).toUpperCase()
      : '';

  if (name === 'TimeoutError' || name === 'AbortError' || msg.includes('timed out')) {
    return 'Time-out bij verbinden';
  }

  if (
    causeCode.includes('CERT') ||
    causeCode === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' ||
    msg.includes('certificate')
  ) {
    return 'TLS-certificaat geweigerd (zet INSECURE_TLS aan voor self-signed)';
  }

  if (causeCode === 'ECONNREFUSED' || msg.includes('econnrefused')) {
    return 'Verbinding geweigerd';
  }

  if (causeCode === 'ENOTFOUND' || causeCode === 'EAI_AGAIN') {
    return 'Hostnaam niet gevonden';
  }

  if (causeCode === 'EHOSTUNREACH' || causeCode === 'ENETUNREACH') {
    return 'Host niet bereikbaar';
  }

  return 'Service niet bereikbaar';
}

export function buildUnconfiguredSnapshot(
  id: ServiceId,
  name: string,
  category: ServiceCategory,
  isPlaceholder = false,
): ServiceSnapshot {
  return {
    id,
    name,
    category,
    status: 'unconfigured',
    latencyMs: null,
    webUrl: null,
    metrics: [],
    message: 'Stel URL in via .env / Portainer',
    isPlaceholder,
    checkedAt: new Date().toISOString(),
  };
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('nl-NL').format(Math.round(value));
}

export function formatPercent(value: number): string {
  return `${value.toFixed(1).replace('.', ',')}%`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B';
  }
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  if (unitIndex === 0) {
    return `${Math.round(value)} B`;
  }
  const formatted = value >= 100 ? String(Math.round(value)) : value.toFixed(1).replace('.', ',');
  return `${formatted} ${units[unitIndex]}`;
}
