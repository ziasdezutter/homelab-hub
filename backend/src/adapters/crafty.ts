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

export interface CraftyAdapterConfig extends BaseServiceConfig {
  apiToken?: string;
  timeoutMs: number;
  fetchImpl?: HttpFetch;
}

interface CraftyServerEntry {
  server_id?: string | number;
  server_name?: string;
}

interface CraftyServersResponse {
  status?: string;
  data?: CraftyServerEntry[];
}

interface CraftyStats {
  running?: boolean;
  online?: number | string;
  max?: number | string;
  cpu?: number | string;
  mem_percent?: number | string;
}

interface CraftyStatsResponse {
  data?: CraftyStats;
}

const MAX_SERVERS = 10;

function toNumber(value: number | string | undefined): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : 0;
  }
  if (typeof value === 'string') {
    const parsed = Number.parseFloat(value.replace(/,/g, ''));
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

export class CraftyAdapter implements ServiceAdapter {
  readonly id = 'crafty' as const;
  private readonly name = 'Crafty Controller';
  private readonly category = 'gaming' as const;
  private readonly baseUrl: string | null;
  private readonly webUrl: string | null;
  private readonly apiToken: string | null;
  private readonly http: HttpClient;

  constructor(config: CraftyAdapterConfig) {
    this.baseUrl = normalizeBaseUrl(config.url);
    this.webUrl = resolveWebUrl(config.url, config.publicUrl);
    this.apiToken = config.apiToken?.trim() || null;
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

    if (!this.apiToken) {
      return this.checkReachabilityOnly(this.baseUrl, signal);
    }

    try {
      const headers = { Authorization: `Bearer ${this.apiToken}`, Accept: 'application/json' };
      const serversRes = await this.http.fetchJson<CraftyServersResponse>(
        `${this.baseUrl}/api/v2/servers`,
        { headers, signal },
      );

      if (serversRes.status === 401 || serversRes.status === 403) {
        return this.simpleSnapshot(
          'degraded',
          serversRes.latencyMs,
          'Authenticatie geweigerd (controleer CRAFTY_API_TOKEN)',
        );
      }

      if (!serversRes.ok) {
        return this.simpleSnapshot(
          serversRes.status >= 500 ? 'offline' : 'degraded',
          serversRes.latencyMs,
          `Kon Crafty API niet uitlezen (HTTP ${serversRes.status})`,
        );
      }

      const servers = (Array.isArray(serversRes.data?.data) ? serversRes.data.data : []).filter(
        (server) => server.server_id !== undefined && server.server_id !== null,
      );
      const limited = servers.slice(0, MAX_SERVERS);

      const statsResults = await Promise.allSettled(
        limited.map((server) =>
          this.http.fetchJson<CraftyStatsResponse>(
            `${this.baseUrl}/api/v2/servers/${encodeURIComponent(String(server.server_id))}/stats`,
            { headers, signal },
          ),
        ),
      );

      const runningStats: CraftyStats[] = [];
      for (const result of statsResults) {
        if (result.status !== 'fulfilled' || !result.value.ok) {
          continue;
        }
        const stats = result.value.data?.data;
        if (stats?.running === true) {
          runningStats.push(stats);
        }
      }

      const total = servers.length;
      const running = runningStats.length;
      const sumOnline = runningStats.reduce((acc, s) => acc + toNumber(s.online), 0);
      const sumMax = runningStats.reduce((acc, s) => acc + toNumber(s.max), 0);
      const sumCpu = runningStats.reduce((acc, s) => acc + toNumber(s.cpu), 0);
      const avgMem =
        running > 0
          ? runningStats.reduce((acc, s) => acc + toNumber(s.mem_percent), 0) / running
          : 0;

      const metrics: ServiceMetric[] = [
        {
          label: 'Servers',
          value: `${running}/${total}`,
          tone: total === 0 ? 'default' : running === total ? 'ok' : 'warn',
        },
        {
          label: 'Spelers',
          value: running > 0 ? `${formatNumber(sumOnline)}/${formatNumber(sumMax)}` : '0',
        },
        {
          label: 'CPU',
          value: formatPercent(sumCpu),
          tone: sumCpu >= 80 ? 'warn' : 'default',
        },
        {
          label: 'Geheugen',
          value: running > 0 ? formatPercent(avgMem) : '—',
          tone: running > 0 && avgMem >= 85 ? 'warn' : 'default',
        },
      ];

      return {
        id: this.id,
        name: this.name,
        category: this.category,
        status: 'online',
        latencyMs: serversRes.latencyMs,
        webUrl: this.webUrl,
        metrics,
        message: total === 0 ? 'Geen Minecraft-servers gevonden' : undefined,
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

  private simpleSnapshot(
    status: ServiceSnapshot['status'],
    latencyMs: number | null,
    message: string,
  ): ServiceSnapshot {
    return {
      id: this.id,
      name: this.name,
      category: this.category,
      status,
      latencyMs,
      webUrl: this.webUrl,
      metrics: [],
      message,
      checkedAt: new Date().toISOString(),
    };
  }

  private async checkReachabilityOnly(
    baseUrl: string,
    signal?: AbortSignal,
  ): Promise<ServiceSnapshot> {
    const startedAt = performance.now();
    try {
      const response = await this.http.fetchRaw(`${baseUrl}/api/v2`, { signal });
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
        message: reachable
          ? 'API-token niet ingesteld (CRAFTY_API_TOKEN)'
          : `HTTP ${response.status}`,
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
