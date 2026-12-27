import { type HttpClient, type HttpFetch, createHttpClient } from '../lib/httpClient.js';
import {
  type BaseServiceConfig,
  type ServiceAdapter,
  type ServiceSnapshot,
  buildUnconfiguredSnapshot,
  formatNumber,
  normalizeBaseUrl,
  resolveWebUrl,
  sanitizeError,
} from './base.js';

export interface PortainerAdapterConfig extends BaseServiceConfig {
  apiKey?: string;
  timeoutMs: number;
  fetchImpl?: HttpFetch;
}

interface PortainerEndpoint {
  Id: number;
  Name: string;
  Status: number;
}

interface PortainerContainer {
  State?: string;
}

interface PortainerStatus {
  Version?: string;
}

export class PortainerAdapter implements ServiceAdapter {
  readonly id = 'portainer' as const;
  private readonly name = 'Portainer';
  private readonly category = 'infra' as const;
  private readonly baseUrl: string | null;
  private readonly webUrl: string | null;
  private readonly apiKey: string | null;
  private readonly http: HttpClient;

  constructor(config: PortainerAdapterConfig) {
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
      return this.checkStatusOnly(this.baseUrl, signal);
    }

    try {
      const headers = { 'X-API-Key': this.apiKey };
      const endpointsRes = await this.http.fetchJson<PortainerEndpoint[]>(
        `${this.baseUrl}/api/endpoints`,
        { headers, signal },
      );

      if (endpointsRes.status === 401 || endpointsRes.status === 403) {
        return {
          id: this.id,
          name: this.name,
          category: this.category,
          status: 'degraded',
          latencyMs: endpointsRes.latencyMs,
          webUrl: this.webUrl,
          metrics: [],
          message: 'Authenticatie geweigerd (controleer PORTAINER_API_KEY)',
          checkedAt: new Date().toISOString(),
        };
      }

      if (!endpointsRes.ok || !Array.isArray(endpointsRes.data)) {
        return {
          id: this.id,
          name: this.name,
          category: this.category,
          status: 'degraded',
          latencyMs: endpointsRes.latencyMs,
          webUrl: this.webUrl,
          metrics: [],
          message: `Kon omgevingen niet ophalen (HTTP ${endpointsRes.status})`,
          checkedAt: new Date().toISOString(),
        };
      }

      const endpoints = endpointsRes.data;
      const onlineEndpoints = endpoints.filter((ep) => ep.Status === 1);

      const containerResults = await Promise.allSettled(
        onlineEndpoints.map((ep) =>
          this.http.fetchJson<PortainerContainer[]>(
            `${this.baseUrl}/api/endpoints/${ep.Id}/docker/containers/json?all=1`,
            { headers, signal },
          ),
        ),
      );

      let running = 0;
      let total = 0;
      for (const result of containerResults) {
        if (result.status === 'fulfilled' && result.value.ok && Array.isArray(result.value.data)) {
          total += result.value.data.length;
          running += result.value.data.filter((c) => c.State === 'running').length;
        }
      }
      const stopped = Math.max(0, total - running);

      return {
        id: this.id,
        name: this.name,
        category: this.category,
        status: 'online',
        latencyMs: endpointsRes.latencyMs,
        webUrl: this.webUrl,
        metrics: [
          {
            label: 'Omgevingen',
            value: `${onlineEndpoints.length}/${endpoints.length}`,
            tone: onlineEndpoints.length === endpoints.length ? 'ok' : 'warn',
          },
          { label: 'Actief', value: formatNumber(running), tone: 'ok' },
          { label: 'Gestopt', value: formatNumber(stopped), tone: 'default' },
          { label: 'Totaal', value: formatNumber(total), tone: 'default' },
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

  private async checkStatusOnly(baseUrl: string, signal?: AbortSignal): Promise<ServiceSnapshot> {
    try {
      const res = await this.http.fetchJson<PortainerStatus>(`${baseUrl}/api/status`, { signal });
      const metrics = res.data?.Version
        ? [{ label: 'Versie', value: res.data.Version, tone: 'ok' as const }]
        : [];
      return {
        id: this.id,
        name: this.name,
        category: this.category,
        status: res.ok ? 'degraded' : 'offline',
        latencyMs: res.latencyMs,
        webUrl: this.webUrl,
        metrics,
        message: res.ok
          ? 'API-key niet ingesteld (PORTAINER_API_KEY)'
          : `Status-check mislukt (HTTP ${res.status})`,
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
