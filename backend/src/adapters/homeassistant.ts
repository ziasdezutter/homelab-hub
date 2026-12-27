import { type HttpClient, type HttpFetch, createHttpClient } from '../lib/httpClient.js';
import {
  type BaseServiceConfig,
  type ServiceAdapter,
  type ServiceMetric,
  type ServiceSnapshot,
  buildUnconfiguredSnapshot,
  formatNumber,
  normalizeBaseUrl,
  resolveWebUrl,
  sanitizeError,
} from './base.js';

export interface HomeAssistantAdapterConfig extends BaseServiceConfig {
  apiToken?: string;
  timeoutMs: number;
  fetchImpl?: HttpFetch;
}

interface HomeAssistantConfigResponse {
  version?: string;
  state?: string;
}

interface HomeAssistantEntityState {
  entity_id?: string;
  state?: string;
}

export class HomeAssistantAdapter implements ServiceAdapter {
  readonly id = 'homeassistant' as const;
  private readonly name = 'Home Assistant';
  private readonly category = 'automation' as const;
  private readonly baseUrl: string | null;
  private readonly webUrl: string | null;
  private readonly apiToken: string | null;
  private readonly http: HttpClient;

  constructor(config: HomeAssistantAdapterConfig) {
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
      const headers = {
        Authorization: `Bearer ${this.apiToken}`,
        Accept: 'application/json',
      };

      const [configRes, statesRes] = await Promise.all([
        this.http.fetchJson<HomeAssistantConfigResponse>(`${this.baseUrl}/api/config`, {
          headers,
          signal,
        }),
        this.http.fetchJson<HomeAssistantEntityState[]>(`${this.baseUrl}/api/states`, {
          headers,
          signal,
        }),
      ]);

      const latencyMs = Math.max(configRes.latencyMs, statesRes.latencyMs);

      if (
        configRes.status === 401 ||
        configRes.status === 403 ||
        statesRes.status === 401 ||
        statesRes.status === 403
      ) {
        return {
          id: this.id,
          name: this.name,
          category: this.category,
          status: 'degraded',
          latencyMs,
          webUrl: this.webUrl,
          metrics: [],
          message: 'Authenticatie geweigerd (controleer HOMEASSISTANT_TOKEN)',
          checkedAt: new Date().toISOString(),
        };
      }

      if (!configRes.ok && !statesRes.ok) {
        const status = Math.max(configRes.status, statesRes.status);
        return {
          id: this.id,
          name: this.name,
          category: this.category,
          status: status >= 500 ? 'offline' : 'degraded',
          latencyMs,
          webUrl: this.webUrl,
          metrics: [],
          message: `Kon Home Assistant API niet uitlezen (HTTP ${status})`,
          checkedAt: new Date().toISOString(),
        };
      }

      const states = statesRes.ok && Array.isArray(statesRes.data) ? statesRes.data : [];
      const automations = states.filter(
        (entity) =>
          typeof entity.entity_id === 'string' && entity.entity_id.startsWith('automation.'),
      );
      const automationsOn = automations.filter((entity) => entity.state === 'on').length;
      const unavailableCount = states.filter((entity) => entity.state === 'unavailable').length;

      const metrics: ServiceMetric[] = [
        {
          label: 'Entiteiten',
          value: statesRes.ok ? formatNumber(states.length) : '—',
        },
        {
          label: 'Automations',
          value: statesRes.ok
            ? automations.length > 0
              ? `${automationsOn}/${automations.length}`
              : '0'
            : '—',
          tone:
            statesRes.ok && automations.length > 0
              ? automationsOn === automations.length
                ? 'ok'
                : 'warn'
              : 'default',
        },
        {
          label: 'Unavailable',
          value: statesRes.ok ? formatNumber(unavailableCount) : '—',
          tone: statesRes.ok ? (unavailableCount === 0 ? 'ok' : 'warn') : 'default',
        },
        {
          label: 'Versie',
          value: configRes.data?.version?.trim() || '—',
        },
      ];

      const haState = configRes.data?.state?.trim();
      const notRunning = Boolean(haState && haState.toUpperCase() !== 'RUNNING');

      return {
        id: this.id,
        name: this.name,
        category: this.category,
        status: notRunning ? 'degraded' : 'online',
        latencyMs,
        webUrl: this.webUrl,
        metrics,
        message: notRunning ? `Home Assistant status: ${haState}` : undefined,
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
        message: reachable
          ? 'API-token niet ingesteld (HOMEASSISTANT_TOKEN)'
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
