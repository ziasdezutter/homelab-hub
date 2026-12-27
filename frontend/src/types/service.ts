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

export type ServiceCategory = 'network' | 'infra' | 'media' | 'automation' | 'gaming';

export type CustomServiceIcon =
  | 'globe'
  | 'server'
  | 'database'
  | 'shield'
  | 'hard-drive'
  | 'activity'
  | 'terminal'
  | 'film'
  | 'home'
  | 'gamepad'
  | 'cloud'
  | 'box';

export type CustomServiceColor =
  | 'sky'
  | 'emerald'
  | 'amber'
  | 'rose'
  | 'violet'
  | 'cyan'
  | 'orange'
  | 'slate';

export interface CustomServiceMeta {
  url: string;
  icon: CustomServiceIcon;
  color: CustomServiceColor;
  statusCheck: boolean;
  insecureTls: boolean;
}

export interface CustomServicePayload extends CustomServiceMeta {
  name: string;
  category: ServiceCategory;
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

export interface ServicesResponse {
  title: string;
  checkedAt: string;
  services: ServiceSnapshot[];
}

export interface ActionResponse {
  ok: boolean;
  message: string;
  snapshot: ServiceSnapshot;
}
