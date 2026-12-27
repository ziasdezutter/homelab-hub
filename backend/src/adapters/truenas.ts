import { type HttpClient, type HttpFetch, createHttpClient } from '../lib/httpClient.js';
import {
  type BaseServiceConfig,
  type ServiceAdapter,
  type ServiceMetric,
  type ServiceSnapshot,
  buildUnconfiguredSnapshot,
  formatNumber,
  formatPercent,
  normalizeBaseUrl,
  resolveWebUrl,
  sanitizeError,
} from './base.js';

export interface TruenasAdapterConfig extends BaseServiceConfig {
  apiKey?: string;
  timeoutMs: number;
  fetchImpl?: HttpFetch;
}

interface TruenasSystemInfo {
  version?: string;
  uptime_seconds?: number;
}

interface TruenasPool {
  name?: string;
  status?: string;
  healthy?: boolean;
  size?: number;
  allocated?: number;
  free?: number;
}

interface TruenasAlert {
  level?: string;
  dismissed?: boolean;
}

const FAULTED_STATUSES = new Set(['FAULTED', 'OFFLINE', 'UNAVAIL']);
const CRITICAL_LEVELS = new Set(['CRITICAL', 'ALERT', 'EMERGENCY', 'ERROR']);

function isPoolHealthy(pool: TruenasPool): boolean {
  return (
    pool.healthy === true || (pool.healthy === undefined && pool.status?.toUpperCase() === 'ONLINE')
  );
}

function isPoolFaulted(pool: TruenasPool): boolean {
  return FAULTED_STATUSES.has((pool.status ?? '').toUpperCase());
}

function formatUptime(seconds: number | undefined): string {
  if (seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return '—';
  }
  const totalSeconds = Math.floor(seconds);
  if (totalSeconds >= 86400) {
    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    return `${days}d ${hours}u`;
  }
  if (totalSeconds >= 3600) {
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    return `${hours}u ${minutes}m`;
  }
  if (totalSeconds >= 60) {
    const minutes = Math.floor(totalSeconds / 60);
    return `${minutes}m`;
  }
  return '<1m';
}

function formatShortVersion(version: string | undefined): string {
  const trimmed = version?.trim();
  if (!trimmed) {
    return '—';
  }
  return trimmed.replace(/^TrueNAS-/i, '');
}

export class TruenasAdapter implements ServiceAdapter {
  readonly id = 'truenas' as const;
  private readonly name = 'TrueNAS';
  private readonly category = 'infra' as const;
  private readonly baseUrl: string | null;
  private readonly webUrl: string | null;
  private readonly apiKey: string | null;
  private readonly http: HttpClient;

  constructor(config: TruenasAdapterConfig) {
    this.baseUrl = normalizeBaseUrl(config.url);
    this.webUrl = resolveWebUrl(config.url, config.publicUrl);
    this.apiKey = config.apiKey?.trim() || null;
    this.http = createHttpClient({
      timeoutMs: config.timeoutMs,
      allowInsecureTls: config.insecureTls,
      fetchImpl: config.fetchImpl,
    });
  }

  async getSnapshot(signal?: AbortSignal): Promise<ServiceSnapshot> {
    if (!this.baseUrl) {
      return buildUnconfiguredSnapshot(this.id, this.name, this.category);
    }

    if (!this.apiKey) {
      return this.checkReachabilityOnly(this.baseUrl, signal);
    }

    try {
      const headers = {
        Authorization: `Bearer ${this.apiKey}`,
        Accept: 'application/json',
      };

      const [infoRes, poolRes, alertRes] = await Promise.all([
        this.http.fetchJson<TruenasSystemInfo>(`${this.baseUrl}/api/v2.0/system/info`, {
          headers,
          signal,
        }),
        this.http.fetchJson<TruenasPool[]>(`${this.baseUrl}/api/v2.0/pool`, {
          headers,
          signal,
        }),
        this.http.fetchJson<TruenasAlert[]>(`${this.baseUrl}/api/v2.0/alert/list`, {
          headers,
          signal,
        }),
      ]);

      const latencyMs = Math.max(infoRes.latencyMs, poolRes.latencyMs);

      if (
        infoRes.status === 401 ||
        infoRes.status === 403 ||
        poolRes.status === 401 ||
        poolRes.status === 403
      ) {
        return {
          id: this.id,
          name: this.name,
          category: this.category,
          status: 'degraded',
          latencyMs,
          webUrl: this.webUrl,
          metrics: [],
          message: 'Authenticatie geweigerd (controleer TRUENAS_API_KEY)',
          checkedAt: new Date().toISOString(),
        };
      }

      if (!infoRes.ok && !poolRes.ok) {
        const status = Math.max(infoRes.status, poolRes.status);
        return {
          id: this.id,
          name: this.name,
          category: this.category,
          status: status >= 500 ? 'offline' : 'degraded',
          latencyMs,
          webUrl: this.webUrl,
          metrics: [],
          message: `Kon TrueNAS API niet uitlezen (HTTP ${status})`,
          checkedAt: new Date().toISOString(),
        };
      }

      const pools = Array.isArray(poolRes.data) ? poolRes.data : [];
      const healthyCount = pools.filter(isPoolHealthy).length;
      const anyFaulted = pools.some(isPoolFaulted);
      const allHealthy = pools.length > 0 && healthyCount === pools.length;
      const hasUnhealthyPool = pools.length > 0 && !allHealthy;

      const poolsMetric: ServiceMetric =
        pools.length > 0
          ? {
              label: 'Pools',
              value: `${healthyCount}/${pools.length} gezond`,
              tone: allHealthy ? 'ok' : anyFaulted ? 'danger' : 'warn',
            }
          : { label: 'Pools', value: '0', tone: 'warn' };

      let alertsMetric: ServiceMetric = { label: 'Alerts', value: '—', tone: 'default' };
      let hasCritical = false;

      if (alertRes.ok && Array.isArray(alertRes.data)) {
        const activeAlerts = alertRes.data.filter((alert) => !alert.dismissed);
        hasCritical = activeAlerts.some((alert) =>
          CRITICAL_LEVELS.has((alert.level ?? '').toUpperCase()),
        );
        alertsMetric = {
          label: 'Alerts',
          value: formatNumber(activeAlerts.length),
          tone: activeAlerts.length === 0 ? 'ok' : hasCritical ? 'danger' : 'warn',
        };
      }

      const uptimeMetric: ServiceMetric = {
        label: 'Uptime',
        value: formatUptime(infoRes.data?.uptime_seconds),
      };

      let totalSize = 0;
      let totalAllocated = 0;
      for (const pool of pools) {
        if (
          typeof pool.size === 'number' &&
          Number.isFinite(pool.size) &&
          pool.size > 0 &&
          typeof pool.allocated === 'number' &&
          Number.isFinite(pool.allocated) &&
          pool.allocated >= 0
        ) {
          totalSize += pool.size;
          totalAllocated += pool.allocated;
        }
      }

      let fourthMetric: ServiceMetric;
      if (totalSize > 0) {
        const usedPct = (totalAllocated / totalSize) * 100;
        fourthMetric = {
          label: 'Opslag',
          value: formatPercent(usedPct),
          tone: usedPct >= 90 ? 'danger' : usedPct >= 80 ? 'warn' : 'ok',
        };
      } else {
        fourthMetric = {
          label: 'Versie',
          value: formatShortVersion(infoRes.data?.version),
        };
      }

      let status: ServiceSnapshot['status'] = 'online';
      let message: string | undefined;
      if (hasUnhealthyPool && hasCritical) {
        status = 'degraded';
        message = 'Ongezonde pool en kritieke TrueNAS-melding actief';
      } else if (hasUnhealthyPool) {
        status = 'degraded';
        message = 'Een of meer pools vereisen aandacht';
      } else if (hasCritical) {
        status = 'degraded';
        message = 'Kritieke TrueNAS-melding actief';
      }

      return {
        id: this.id,
        name: this.name,
        category: this.category,
        status,
        latencyMs,
        webUrl: this.webUrl,
        metrics: [poolsMetric, alertsMetric, uptimeMetric, fourthMetric],
        message,
        checkedAt: new Date().toISOString(),
      };
    } catch (err) {
      return {
        id: this.id,
        name: this.name,
        category: this.category,
        status: 'offline',
        latencyMs: null,
        webUrl: this.webUrl,
        metrics: [],
        message: sanitizeError(err),
        checkedAt: new Date().toISOString(),
      };
    }
  }

  private async checkReachabilityOnly(
    baseUrl: string,
    signal?: AbortSignal,
  ): Promise<ServiceSnapshot> {
    const startedAt = performance.now();
    try {
      const response = await this.http.fetchRaw(baseUrl, { redirect: 'manual', signal });
      const latencyMs = Math.max(0, Math.round(performance.now() - startedAt));
      const reachable = response.status < 500;
      return {
        id: this.id,
        name: this.name,
        category: this.category,
        status: reachable ? 'degraded' : 'offline',
        latencyMs,
        webUrl: this.webUrl,
        metrics: [
          {
            label: 'Bereikbaarheid',
            value: reachable ? 'OK' : `HTTP ${response.status}`,
            tone: reachable ? 'warn' : 'danger',
          },
        ],
        message: reachable ? 'API-key niet ingesteld (TRUENAS_API_KEY)' : `HTTP ${response.status}`,
        checkedAt: new Date().toISOString(),
      };
    } catch (err) {
      return {
        id: this.id,
        name: this.name,
        category: this.category,
        status: 'offline',
        latencyMs: null,
        webUrl: this.webUrl,
        metrics: [],
        message: sanitizeError(err),
        checkedAt: new Date().toISOString(),
      };
    }
  }
}
