import { type HttpClient, type HttpFetch, createHttpClient } from '../lib/httpClient.js';
import {
  type BaseServiceConfig,
  type ServiceAdapter,
  type ServiceMetric,
  type ServiceSnapshot,
  buildUnconfiguredSnapshot,
  formatBytes,
  formatNumber,
  normalizeBaseUrl,
  resolveWebUrl,
  sanitizeError,
} from './base.js';

export interface ImmichAdapterConfig extends BaseServiceConfig {
  apiKey?: string;
  timeoutMs: number;
  fetchImpl?: HttpFetch;
}

interface ImmichPingResponse {
  res?: string;
}

interface ImmichVersionResponse {
  major?: number;
  minor?: number;
  patch?: number;
}

interface ImmichStatisticsResponse {
  photos?: number;
  videos?: number;
  usage?: number;
}

function formatImmichVersion(version: ImmichVersionResponse | null): string {
  if (
    !version ||
    !Number.isFinite(version.major) ||
    !Number.isFinite(version.minor) ||
    !Number.isFinite(version.patch)
  ) {
    return '—';
  }
  return `v${version.major}.${version.minor}.${version.patch}`;
}

export class ImmichAdapter implements ServiceAdapter {
  readonly id = 'immich' as const;
  private readonly name = 'Immich';
  private readonly category = 'media' as const;
  private readonly baseUrl: string | null;
  private readonly webUrl: string | null;
  private readonly apiKey: string | null;
  private readonly http: HttpClient;

  constructor(config: ImmichAdapterConfig) {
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
        'x-api-key': this.apiKey,
        Accept: 'application/json',
      };

      const [pingRes, versionRes, statsRes] = await Promise.all([
        this.http.fetchJson<ImmichPingResponse>(`${this.baseUrl}/api/server/ping`, {
          headers,
          signal,
        }),
        this.http.fetchJson<ImmichVersionResponse>(`${this.baseUrl}/api/server/version`, {
          headers,
          signal,
        }),
        this.http.fetchJson<ImmichStatisticsResponse>(`${this.baseUrl}/api/server/statistics`, {
          headers,
          signal,
        }),
      ]);

      if (statsRes.status === 401 || statsRes.status === 403) {
        const metrics: ServiceMetric[] =
          versionRes.ok && versionRes.data
            ? [{ label: 'Versie', value: formatImmichVersion(versionRes.data) }]
            : [];
        return {
          id: this.id,
          name: this.name,
          category: this.category,
          status: 'degraded',
          latencyMs: pingRes.latencyMs,
          webUrl: this.webUrl,
          metrics,
          message: 'Authenticatie geweigerd (controleer IMMICH_API_KEY / admin-rechten)',
          checkedAt: new Date().toISOString(),
        };
      }

      if (!statsRes.ok || !statsRes.data) {
        return {
          id: this.id,
          name: this.name,
          category: this.category,
          status: statsRes.status >= 500 ? 'offline' : 'degraded',
          latencyMs: statsRes.latencyMs,
          webUrl: this.webUrl,
          metrics: [],
          message: `Kon Immich statistieken niet ophalen (HTTP ${statsRes.status})`,
          checkedAt: new Date().toISOString(),
        };
      }

      return {
        id: this.id,
        name: this.name,
        category: this.category,
        status: 'online',
        latencyMs: pingRes.latencyMs,
        webUrl: this.webUrl,
        metrics: [
          { label: "Foto's", value: formatNumber(statsRes.data.photos ?? 0) },
          { label: "Video's", value: formatNumber(statsRes.data.videos ?? 0) },
          { label: 'Opslag', value: formatBytes(statsRes.data.usage ?? 0) },
          { label: 'Versie', value: formatImmichVersion(versionRes.data) },
        ],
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
      const response = await this.http.fetchRaw(`${baseUrl}/api/server/ping`, { signal });
      const latencyMs = Math.max(0, Math.round(performance.now() - startedAt));
      const reachable = response.status < 500;
      if (!reachable) {
        return {
          id: this.id,
          name: this.name,
          category: this.category,
          status: 'offline',
          latencyMs,
          webUrl: this.webUrl,
          metrics: [
            {
              label: 'Ping',
              value: `HTTP ${response.status}`,
              tone: 'danger',
            },
          ],
          message: `HTTP ${response.status}`,
          checkedAt: new Date().toISOString(),
        };
      }

      const body = await response.text().catch(() => '');
      const isPong = body.toLowerCase().includes('pong');
      return {
        id: this.id,
        name: this.name,
        category: this.category,
        status: 'degraded',
        latencyMs,
        webUrl: this.webUrl,
        metrics: [
          {
            label: 'Ping',
            value: isPong ? 'Pong' : 'OK',
            tone: 'warn',
          },
        ],
        message: 'API-key niet ingesteld (IMMICH_API_KEY)',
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
