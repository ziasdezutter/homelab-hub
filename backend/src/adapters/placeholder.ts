import { type HttpClient, type HttpFetch, createHttpClient } from '../lib/httpClient.js';
import {
  type BaseServiceConfig,
  type ServiceAdapter,
  type ServiceCategory,
  type ServiceId,
  type ServiceSnapshot,
  buildUnconfiguredSnapshot,
  normalizeBaseUrl,
  resolveWebUrl,
  sanitizeError,
} from './base.js';

export interface PlaceholderAdapterConfig extends BaseServiceConfig {
  id: ServiceId;
  name: string;
  category: ServiceCategory;
  timeoutMs: number;
  fetchImpl?: HttpFetch;
}

export class PlaceholderAdapter implements ServiceAdapter {
  readonly id: ServiceId;
  private readonly name: string;
  private readonly category: ServiceCategory;
  private readonly baseUrl: string | null;
  private readonly webUrl: string | null;
  private readonly http: HttpClient;

  constructor(config: PlaceholderAdapterConfig) {
    this.id = config.id;
    this.name = config.name;
    this.category = config.category;
    this.baseUrl = normalizeBaseUrl(config.url);
    this.webUrl = resolveWebUrl(config.url, config.publicUrl);
    this.http = createHttpClient({
      timeoutMs: config.timeoutMs,
      allowInsecureTls: config.insecureTls,
      fetchImpl: config.fetchImpl,
    });
  }

  async getSnapshot(signal?: AbortSignal): Promise<ServiceSnapshot> {
    if (!this.baseUrl) {
      return buildUnconfiguredSnapshot(this.id, this.name, this.category, true);
    }

    const startedAt = performance.now();
    try {
      const response = await this.http.fetchRaw(this.baseUrl, {
        method: 'GET',
        redirect: 'manual',
        signal,
      });
      const latencyMs = Math.max(0, Math.round(performance.now() - startedAt));
      const isOnline = response.status < 500;

      return {
        id: this.id,
        name: this.name,
        category: this.category,
        status: isOnline ? 'online' : 'offline',
        latencyMs,
        webUrl: this.webUrl,
        metrics: [
          {
            label: 'HTTP-status',
            value: String(response.status),
            tone: isOnline ? 'ok' : 'danger',
          },
          {
            label: 'Koppeling',
            value: 'Alleen link',
            tone: 'default',
          },
        ],
        message: isOnline ? 'Basis health-check actief' : `Serverfout (HTTP ${response.status})`,
        isPlaceholder: true,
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
        isPlaceholder: true,
        checkedAt: new Date().toISOString(),
      };
    }
  }
}
