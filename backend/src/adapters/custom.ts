import type { CustomServiceRecord } from '../lib/customServicesStore.js';
import { type HttpClient, type HttpFetch, createHttpClient } from '../lib/httpClient.js';
import { type ServiceAdapter, type ServiceSnapshot, sanitizeError } from './base.js';

export interface CustomServiceAdapterOptions {
  record: CustomServiceRecord;
  timeoutMs: number;
  globalInsecureTls?: boolean;
  fetchImpl?: HttpFetch;
}

export class CustomServiceAdapter implements ServiceAdapter {
  readonly id;
  private readonly record: CustomServiceRecord;
  private readonly client: HttpClient;

  constructor(options: CustomServiceAdapterOptions) {
    this.record = options.record;
    this.id = options.record.id;
    this.client = createHttpClient({
      timeoutMs: options.timeoutMs,
      allowInsecureTls: Boolean(options.globalInsecureTls || options.record.insecureTls),
      fetchImpl: options.fetchImpl,
    });
  }

  async getSnapshot(signal?: AbortSignal): Promise<ServiceSnapshot> {
    const checkedAt = new Date().toISOString();
    const parsedUrl = new URL(this.record.url);
    const host = parsedUrl.host;
    const protocol = parsedUrl.protocol === 'https:' ? 'HTTPS' : 'HTTP';
    const customMeta = {
      url: this.record.url,
      icon: this.record.icon,
      color: this.record.color,
      statusCheck: this.record.statusCheck,
      insecureTls: this.record.insecureTls,
    };

    if (!this.record.statusCheck) {
      return {
        id: this.record.id,
        name: this.record.name,
        category: this.record.category,
        status: 'online',
        latencyMs: null,
        webUrl: this.record.url,
        metrics: [
          { label: 'Host', value: host },
          { label: 'Statuscheck', value: 'Uit' },
        ],
        message: 'Directe link (statuscheck uit)',
        custom: customMeta,
        checkedAt,
      };
    }

    const startedAt = performance.now();
    try {
      const response = await this.client.fetchRaw(this.record.url, {
        method: 'GET',
        redirect: 'manual',
        signal,
      });
      const latencyMs = Math.max(0, Math.round(performance.now() - startedAt));
      const status = response.status;
      const isOnline = (status >= 200 && status < 400) || status === 401 || status === 403;

      return {
        id: this.record.id,
        name: this.record.name,
        category: this.record.category,
        status: isOnline ? 'online' : 'degraded',
        latencyMs,
        webUrl: this.record.url,
        metrics: [
          { label: 'Host', value: host },
          { label: 'HTTP-status', value: String(status), tone: isOnline ? 'ok' : 'warn' },
          { label: 'Protocol', value: protocol },
        ],
        message: isOnline ? undefined : `HTTP-status ${status}`,
        custom: customMeta,
        checkedAt,
      };
    } catch (err) {
      return {
        id: this.record.id,
        name: this.record.name,
        category: this.record.category,
        status: 'offline',
        latencyMs: null,
        webUrl: this.record.url,
        metrics: [
          { label: 'Host', value: host },
          { label: 'Protocol', value: protocol },
        ],
        message: sanitizeError(err),
        custom: customMeta,
        checkedAt,
      };
    }
  }
}
