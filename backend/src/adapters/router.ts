import { type HttpClient, type HttpFetch, createHttpClient } from '../lib/httpClient.js';
import {
  type BaseServiceConfig,
  type ServiceAdapter,
  type ServiceMetric,
  type ServiceSnapshot,
  buildUnconfiguredSnapshot,
  normalizeBaseUrl,
  resolveWebUrl,
  sanitizeError,
} from './base.js';

export interface RouterAdapterConfig extends BaseServiceConfig {
  wanCheckUrl?: string;
  timeoutMs: number;
  fetchImpl?: HttpFetch;
}

interface ProbeOutcome {
  ok: boolean;
  status: number | null;
  latencyMs: number | null;
  error?: unknown;
}

async function runProbe(
  client: HttpClient,
  url: string,
  signal?: AbortSignal,
): Promise<ProbeOutcome> {
  const startedAt = performance.now();
  try {
    const response = await client.fetchRaw(url, { redirect: 'manual', signal });
    const latencyMs = Math.max(0, Math.round(performance.now() - startedAt));
    return { ok: response.status < 500, status: response.status, latencyMs };
  } catch (err) {
    return { ok: false, status: null, latencyMs: null, error: err };
  }
}

export class RouterAdapter implements ServiceAdapter {
  readonly id = 'router' as const;
  private readonly name = 'Router';
  private readonly category = 'network' as const;
  private readonly baseUrl: string | null;
  private readonly webUrl: string | null;
  private readonly wanCheckUrl: string | null;
  private readonly http: HttpClient;
  private readonly wanHttp: HttpClient;

  constructor(config: RouterAdapterConfig) {
    this.baseUrl = normalizeBaseUrl(config.url);
    this.webUrl = resolveWebUrl(config.url, config.publicUrl);
    this.wanCheckUrl = normalizeBaseUrl(config.wanCheckUrl);
    this.http = createHttpClient({
      timeoutMs: config.timeoutMs,
      allowInsecureTls: config.insecureTls,
      fetchImpl: config.fetchImpl,
    });
    this.wanHttp = createHttpClient({
      timeoutMs: config.timeoutMs,
      allowInsecureTls: false,
      fetchImpl: config.fetchImpl,
    });
  }

  async getSnapshot(signal?: AbortSignal): Promise<ServiceSnapshot> {
    if (!this.baseUrl) {
      return buildUnconfiguredSnapshot(this.id, this.name, this.category);
    }

    const parsed = new URL(this.baseUrl);
    const host = parsed.hostname;
    const protocol = parsed.protocol === 'https:' ? 'HTTPS' : 'HTTP';
    const protocolLabel = parsed.port ? `${protocol}:${parsed.port}` : protocol;

    const [gatewayProbe, wanProbe] = await Promise.all([
      runProbe(this.http, this.baseUrl, signal),
      this.wanCheckUrl ? runProbe(this.wanHttp, this.wanCheckUrl, signal) : Promise.resolve(null),
    ]);

    if (gatewayProbe.status === null) {
      return {
        id: this.id,
        name: this.name,
        category: this.category,
        status: 'offline',
        latencyMs: null,
        webUrl: this.webUrl,
        metrics: [],
        message: sanitizeError(gatewayProbe.error),
        checkedAt: new Date().toISOString(),
      };
    }

    if (gatewayProbe.status >= 500) {
      return {
        id: this.id,
        name: this.name,
        category: this.category,
        status: 'offline',
        latencyMs: gatewayProbe.latencyMs,
        webUrl: this.webUrl,
        metrics: [
          { label: 'Gateway', value: `HTTP ${gatewayProbe.status}`, tone: 'danger' },
          { label: 'Host', value: host },
          { label: 'Protocol', value: protocolLabel },
        ],
        message: `Gateway fout (HTTP ${gatewayProbe.status})`,
        checkedAt: new Date().toISOString(),
      };
    }

    let fourthMetric: ServiceMetric;
    let status: ServiceSnapshot['status'] = 'online';
    let message: string | undefined;

    if (this.wanCheckUrl && wanProbe) {
      if (wanProbe.ok && wanProbe.latencyMs !== null) {
        fourthMetric = { label: 'WAN', value: `${wanProbe.latencyMs} ms`, tone: 'ok' };
      } else {
        fourthMetric = { label: 'WAN', value: 'Offline', tone: 'danger' };
        status = 'degraded';
        message = 'Gateway bereikbaar, geen WAN-verbinding';
      }
    } else {
      fourthMetric = { label: 'HTTP-status', value: String(gatewayProbe.status), tone: 'ok' };
    }

    return {
      id: this.id,
      name: this.name,
      category: this.category,
      status,
      latencyMs: gatewayProbe.latencyMs,
      webUrl: this.webUrl,
      metrics: [
        { label: 'Gateway', value: 'Online', tone: 'ok' },
        { label: 'Host', value: host },
        { label: 'Protocol', value: protocolLabel },
        fourthMetric,
      ],
      message,
      checkedAt: new Date().toISOString(),
    };
  }
}
