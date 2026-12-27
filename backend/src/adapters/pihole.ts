import { type HttpClient, type HttpFetch, createHttpClient } from '../lib/httpClient.js';
import {
  type ActionResult,
  type BaseServiceConfig,
  type ServiceAction,
  type ServiceAdapter,
  type ServiceSnapshot,
  buildUnconfiguredSnapshot,
  formatNumber,
  formatPercent,
  normalizeBaseUrl,
  resolveWebUrl,
  sanitizeError,
} from './base.js';

export type PiholeApiVersion = 'auto' | 'v6' | 'v5';

export interface PiholeAdapterConfig extends BaseServiceConfig {
  apiToken?: string;
  apiVersion?: PiholeApiVersion;
  timeoutMs: number;
  fetchImpl?: HttpFetch;
}

interface PiholeV6AuthResponse {
  session?: {
    valid?: boolean;
    sid?: string;
  };
}

interface PiholeV6SummaryResponse {
  queries?: {
    total?: number;
    blocked?: number;
    percent_blocked?: number;
  };
  clients?: {
    active?: number;
  };
}

interface PiholeV6BlockingResponse {
  blocking?: string;
}

interface PiholeV5SummaryResponse {
  dns_queries_today?: number | string;
  ads_blocked_today?: number | string;
  ads_percentage_today?: number | string;
  unique_clients?: number | string;
  status?: string;
}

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

function blockingActions(isEnabled: boolean): ServiceAction[] {
  return isEnabled
    ? [{ id: 'pause_5m', label: 'Pauzeer 5m', variant: 'warning' }]
    : [{ id: 'resume', label: 'Hervat DNS', variant: 'default' }];
}

export class PiholeAdapter implements ServiceAdapter {
  readonly id = 'pihole' as const;
  private readonly name = 'Pi-hole';
  private readonly category = 'network' as const;
  private readonly baseUrl: string | null;
  private readonly webUrl: string | null;
  private readonly apiToken: string | null;
  private readonly apiVersion: PiholeApiVersion;
  private readonly http: HttpClient;

  constructor(config: PiholeAdapterConfig) {
    this.baseUrl = normalizeBaseUrl(config.url);
    this.webUrl = resolveWebUrl(config.url, config.publicUrl);
    this.apiToken = config.apiToken?.trim() || null;
    this.apiVersion = config.apiVersion ?? 'auto';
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
      if (this.apiVersion === 'v5') {
        return await this.fetchV5Snapshot(this.baseUrl, this.apiToken, signal);
      }

      const v6Result = await this.tryFetchV6Snapshot(this.baseUrl, this.apiToken, signal);
      if (v6Result.fallbackToV5 && this.apiVersion === 'auto') {
        return await this.fetchV5Snapshot(this.baseUrl, this.apiToken, signal);
      }
      return v6Result.snapshot;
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

  async executeAction(actionId: string): Promise<ActionResult> {
    if (!this.baseUrl || !this.apiToken) {
      return { ok: false, message: 'Pi-hole URL of API-token ontbreekt' };
    }

    if (actionId !== 'pause_5m' && actionId !== 'resume') {
      return { ok: false, message: 'Onbekende Pi-hole actie' };
    }

    const enable = actionId === 'resume';

    try {
      if (this.apiVersion !== 'v5') {
        const auth = await this.createV6Session(this.baseUrl, this.apiToken);
        if (auth.status === 404 && this.apiVersion === 'auto') {
          return await this.executeV5Action(this.baseUrl, this.apiToken, enable);
        }
        if (!auth.ok || !auth.sid) {
          return { ok: false, message: 'Authenticatie mislukt (controleer Pi-hole token)' };
        }

        try {
          const payload = enable ? { blocking: true } : { blocking: false, timer: 300 };
          const res = await this.http.fetchRaw(`${this.baseUrl}/api/dns/blocking`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              sid: auth.sid,
            },
            body: JSON.stringify(payload),
          });

          if (!res.ok) {
            return { ok: false, message: `Pi-hole actie geweigerd (HTTP ${res.status})` };
          }
          return {
            ok: true,
            message: enable ? 'DNS-blokkering hervat' : 'DNS-blokkering 5 minuten gepauzeerd',
          };
        } finally {
          await this.closeV6Session(this.baseUrl, auth.sid);
        }
      }

      return await this.executeV5Action(this.baseUrl, this.apiToken, enable);
    } catch (err) {
      return { ok: false, message: sanitizeError(err) };
    }
  }

  private async checkReachabilityOnly(
    baseUrl: string,
    signal?: AbortSignal,
  ): Promise<ServiceSnapshot> {
    const startedAt = performance.now();
    try {
      const response = await this.http.fetchRaw(baseUrl, { signal });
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
        message: 'API-token niet ingesteld (PIHOLE_API_TOKEN)',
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

  private async createV6Session(
    baseUrl: string,
    password: string,
    signal?: AbortSignal,
  ): Promise<{ ok: boolean; status: number; sid: string | null; latencyMs: number }> {
    const authRes = await this.http.fetchJson<PiholeV6AuthResponse>(`${baseUrl}/api/auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
      signal,
    });

    const sid = authRes.data?.session?.valid ? (authRes.data.session.sid ?? null) : null;
    return {
      ok: authRes.ok && sid !== null,
      status: authRes.status,
      sid,
      latencyMs: authRes.latencyMs,
    };
  }

  private async closeV6Session(baseUrl: string, sid: string): Promise<void> {
    try {
      await this.http.fetchRaw(`${baseUrl}/api/auth`, {
        method: 'DELETE',
        headers: { sid },
      });
    } catch {
      // Best-effort session cleanup
    }
  }

  private async tryFetchV6Snapshot(
    baseUrl: string,
    password: string,
    signal?: AbortSignal,
  ): Promise<{ fallbackToV5: boolean; snapshot: ServiceSnapshot }> {
    const auth = await this.createV6Session(baseUrl, password, signal);

    if (auth.status === 404) {
      return {
        fallbackToV5: true,
        snapshot: this.degradedSnapshot(auth.latencyMs, 'Pi-hole v6 API niet gevonden'),
      };
    }

    if (auth.status === 401 || auth.status === 403 || !auth.ok || !auth.sid) {
      const message =
        auth.status === 401 || auth.status === 403
          ? 'Authenticatie geweigerd (controleer PIHOLE_API_TOKEN)'
          : `Onverwacht antwoord van Pi-hole (HTTP ${auth.status})`;
      return {
        fallbackToV5: false,
        snapshot: this.degradedSnapshot(auth.latencyMs, message),
      };
    }

    try {
      const headers = { sid: auth.sid };
      const [summaryRes, blockingRes] = await Promise.all([
        this.http.fetchJson<PiholeV6SummaryResponse>(`${baseUrl}/api/stats/summary`, {
          headers,
          signal,
        }),
        this.http.fetchJson<PiholeV6BlockingResponse>(`${baseUrl}/api/dns/blocking`, {
          headers,
          signal,
        }),
      ]);

      if (!summaryRes.ok || !summaryRes.data) {
        return {
          fallbackToV5: false,
          snapshot: this.degradedSnapshot(
            summaryRes.latencyMs,
            `Kon statistieken niet ophalen (HTTP ${summaryRes.status})`,
          ),
        };
      }

      const queriesTotal = summaryRes.data.queries?.total ?? 0;
      const blockedPct = summaryRes.data.queries?.percent_blocked ?? 0;
      const activeClients = summaryRes.data.clients?.active ?? 0;
      const blockingEnabled = blockingRes.data?.blocking !== 'disabled';

      return {
        fallbackToV5: false,
        snapshot: {
          id: this.id,
          name: this.name,
          category: this.category,
          status: 'online',
          latencyMs: summaryRes.latencyMs,
          webUrl: this.webUrl,
          metrics: [
            { label: 'Queries', value: formatNumber(queriesTotal) },
            { label: 'Geblokkeerd', value: formatPercent(blockedPct), tone: 'ok' },
            {
              label: 'Blokkering',
              value: blockingEnabled ? 'Actief' : 'Gepauzeerd',
              tone: blockingEnabled ? 'ok' : 'warn',
            },
            { label: 'Clients', value: formatNumber(activeClients) },
          ],
          actions: blockingActions(blockingEnabled),
          checkedAt: new Date().toISOString(),
        },
      };
    } finally {
      await this.closeV6Session(baseUrl, auth.sid);
    }
  }

  private async fetchV5Snapshot(
    baseUrl: string,
    token: string,
    signal?: AbortSignal,
  ): Promise<ServiceSnapshot> {
    const queryUrl = `${baseUrl}/admin/api.php?summaryRaw&auth=${encodeURIComponent(token)}`;
    const res = await this.http.fetchJson<PiholeV5SummaryResponse>(queryUrl, { signal });

    if (res.status === 401 || res.status === 403) {
      return this.degradedSnapshot(res.latencyMs, 'Authenticatie geweigerd (controleer token)');
    }

    if (!res.ok || !res.data || Array.isArray(res.data)) {
      return this.degradedSnapshot(
        res.latencyMs,
        `Ongeldig Pi-hole v5 antwoord (HTTP ${res.status})`,
      );
    }

    const queriesTotal = toNumber(res.data.dns_queries_today);
    const blockedPct = toNumber(res.data.ads_percentage_today);
    const clients = toNumber(res.data.unique_clients);
    const blockingEnabled = res.data.status !== 'disabled';

    return {
      id: this.id,
      name: this.name,
      category: this.category,
      status: 'online',
      latencyMs: res.latencyMs,
      webUrl: this.webUrl,
      metrics: [
        { label: 'Queries', value: formatNumber(queriesTotal) },
        { label: 'Geblokkeerd', value: formatPercent(blockedPct), tone: 'ok' },
        {
          label: 'Blokkering',
          value: blockingEnabled ? 'Actief' : 'Gepauzeerd',
          tone: blockingEnabled ? 'ok' : 'warn',
        },
        { label: 'Clients', value: formatNumber(clients) },
      ],
      actions: blockingActions(blockingEnabled),
      checkedAt: new Date().toISOString(),
    };
  }

  private async executeV5Action(
    baseUrl: string,
    token: string,
    enable: boolean,
  ): Promise<ActionResult> {
    const cmd = enable ? 'enable' : 'disable=300';
    const res = await this.http.fetchRaw(
      `${baseUrl}/admin/api.php?${cmd}&auth=${encodeURIComponent(token)}`,
    );
    if (!res.ok) {
      return { ok: false, message: `Pi-hole v5 actie geweigerd (HTTP ${res.status})` };
    }
    return {
      ok: true,
      message: enable ? 'DNS-blokkering hervat' : 'DNS-blokkering 5 minuten gepauzeerd',
    };
  }

  private degradedSnapshot(latencyMs: number | null, message: string): ServiceSnapshot {
    return {
      id: this.id,
      name: this.name,
      category: this.category,
      status: 'degraded',
      latencyMs,
      webUrl: this.webUrl,
      metrics: [],
      message,
      checkedAt: new Date().toISOString(),
    };
  }
}
