import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { BaseServiceConfig } from './adapters/base.js';
import type { PiholeApiVersion } from './adapters/pihole.js';

export interface AppConfig {
  port: number;
  dashboardTitle: string;
  pollTimeoutMs: number;
  cacheTtlMs: number;
  allowInsecureTls: boolean;
  dataDir: string;
  staticDir: string | null;
  services: {
    pihole: BaseServiceConfig & { apiToken?: string; apiVersion: PiholeApiVersion };
    portainer: BaseServiceConfig & { apiKey?: string };
    immich: BaseServiceConfig & { apiKey?: string };
    truenas: BaseServiceConfig & { apiKey?: string };
    router: BaseServiceConfig & { wanCheckUrl?: string };
    npm: BaseServiceConfig & { identity?: string; secret?: string };
    crafty: BaseServiceConfig & { apiToken?: string };
    homeassistant: BaseServiceConfig & { apiToken?: string };
  };
}

function loadDotEnvIfPresent(): void {
  const candidates = [resolve(process.cwd(), '.env'), resolve(process.cwd(), '..', '.env')];
  for (const filePath of candidates) {
    if (!existsSync(filePath)) {
      continue;
    }
    const content = readFileSync(filePath, 'utf8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) {
        continue;
      }
      const eqIdx = line.indexOf('=');
      if (eqIdx <= 0) {
        continue;
      }
      const key = line.slice(0, eqIdx).trim();
      let value = line.slice(eqIdx + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (process.env[key] === undefined) {
        process.env[key] = value;
      }
    }
    break;
  }
}

function parseBool(value: string | undefined, fallback = false): boolean {
  if (value === undefined || value.trim() === '') {
    return fallback;
  }
  const normalized = value.trim().toLowerCase();
  return normalized === 'true' || normalized === '1' || normalized === 'yes';
}

function parsePositiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function parsePiholeVersion(value: string | undefined): PiholeApiVersion {
  const normalized = value?.trim().toLowerCase();
  if (normalized === 'v5' || normalized === 'v6') {
    return normalized;
  }
  return 'auto';
}

function baseService(prefix: string, defaultInsecure = false): BaseServiceConfig {
  return {
    url: process.env[`${prefix}_URL`],
    publicUrl: process.env[`${prefix}_PUBLIC_URL`],
    insecureTls: parseBool(process.env[`${prefix}_INSECURE_TLS`], defaultInsecure),
  };
}

export function loadConfig(): AppConfig {
  loadDotEnvIfPresent();

  return {
    port: parsePositiveInt(process.env.PORT, 3000),
    dashboardTitle: process.env.DASHBOARD_TITLE?.trim() || 'Homelab Command Center',
    pollTimeoutMs: parsePositiveInt(process.env.POLL_TIMEOUT_MS, 4000),
    cacheTtlMs: parsePositiveInt(process.env.CACHE_TTL_MS, 10000),
    allowInsecureTls: parseBool(process.env.ALLOW_INSECURE_TLS, false),
    dataDir: process.env.DATA_DIR?.trim()
      ? resolve(process.env.DATA_DIR.trim())
      : resolve(process.cwd(), 'data'),
    staticDir: process.env.STATIC_DIR?.trim() || null,
    services: {
      pihole: {
        ...baseService('PIHOLE'),
        apiToken: process.env.PIHOLE_API_TOKEN,
        apiVersion: parsePiholeVersion(process.env.PIHOLE_API_VERSION),
      },
      portainer: {
        ...baseService('PORTAINER', true),
        apiKey: process.env.PORTAINER_API_KEY,
      },
      immich: {
        ...baseService('IMMICH'),
        apiKey: process.env.IMMICH_API_KEY,
      },
      truenas: {
        ...baseService('TRUENAS'),
        apiKey: process.env.TRUENAS_API_KEY,
      },
      router: {
        ...baseService('ROUTER', true),
        wanCheckUrl: process.env.ROUTER_WAN_CHECK_URL,
      },
      npm: {
        ...baseService('NPM'),
        identity: process.env.NPM_IDENTITY,
        secret: process.env.NPM_SECRET,
      },
      crafty: {
        ...baseService('CRAFTY', true),
        apiToken: process.env.CRAFTY_API_TOKEN,
      },
      homeassistant: {
        ...baseService('HOMEASSISTANT'),
        apiToken: process.env.HOMEASSISTANT_TOKEN,
      },
    },
  };
}
