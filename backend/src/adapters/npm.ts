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

export interface NpmAdapterConfig extends BaseServiceConfig {
  identity?: string;
  secret?: string;
  timeoutMs: number;
  fetchImpl?: HttpFetch;
}

interface NpmTokenResponse {
  token?: string;
}

interface NpmHost {
  enabled?: boolean | number;
}

interface NpmCertificate {
  expires_on?: string;
  nice_name?: string;
}

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

function isEnabled(host: NpmHost): boolean {
  return host.enabled === true || host.enabled === 1;
}

function parseNpmDate(value: string | undefined): number | null {
  if (!value) {
    return null;
  }
  const hasZone = /[zZ]|[+-]\d{2}:?\d{2}$/.test(value);
  const normalized = value.replace(' ', 'T');
  const ts = Date.parse(hasZone ? normalized : `${normalized}Z`);
  return Number.isFinite(ts) ? ts : null;
}

export class NpmAdapter implements ServiceAdapter {
  readonly id = 'npm' as const;
  private readonly name = 'Nginx Proxy Manager';
  private readonly category = 'network' as const;
  private readonly baseUrl: string | null;
  private readonly webUrl: string | null;
  private readonly identity: string | null;
  private readonly secret: string | null;
  private readonly http: HttpClient;

  constructor(config: NpmAdapterConfig) {
    this.baseUrl = normalizeBaseUrl(config.url);
    this.webUrl = resolveWebUrl(config.url, config.publicUrl);
    this.identity = config.identity?.trim() || null;
    this.secret = config.secret?.trim() || null;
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

    if (!this.identity || !this.secret) {
      return this.checkReachabilityOnly(this.baseUrl, signal);
    }

    try {
      const tokenRes = await this.http.fetchJson<NpmTokenResponse>(`${this.baseUrl}/api/tokens`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ identity: this.identity, secret: this.secret }),
        signal,
      });

      if (tokenRes.status >= 500) {
        return this.simpleSnapshot(
          'offline',
          tokenRes.latencyMs,
          `Kon NPM API niet uitlezen (HTTP ${tokenRes.status})`,
        );
      }

      const token = tokenRes.data?.token;
      if (!tokenRes.ok || !token) {
        return this.simpleSnapshot(
          'degraded',
          tokenRes.latencyMs,
          'Authenticatie geweigerd (controleer NPM_IDENTITY / NPM_SECRET)',
        );
      }

      const headers = { Authorization: `Bearer ${token}`, Accept: 'application/json' };
      const [hostsRes, certsRes, redirectsRes] = await Promise.all([
        this.http.fetchJson<NpmHost[]>(`${this.baseUrl}/api/nginx/proxy-hosts`, {
          headers,
          signal,
        }),
        this.http.fetchJson<NpmCertificate[]>(`${this.baseUrl}/api/nginx/certificates`, {
          headers,
          signal,
        }),
        this.http.fetchJson<NpmHost[]>(`${this.baseUrl}/api/nginx/redirection-hosts`, {
          headers,
          signal,
        }),
      ]);

      if (!hostsRes.ok || !Array.isArray(hostsRes.data)) {
        return this.simpleSnapshot(
          hostsRes.status >= 500 ? 'offline' : 'degraded',
          hostsRes.latencyMs,
          `Kon proxy hosts niet ophalen (HTTP ${hostsRes.status})`,
        );
      }

      const total = hostsRes.data.length;
      const enabled = hostsRes.data.filter(isEnabled).length;
      const hostsMetric: ServiceMetric = {
        label: 'Proxy hosts',
        value: `${enabled}/${total}`,
        tone: total === 0 ? 'default' : enabled === total ? 'ok' : 'warn',
      };

      let certsMetric: ServiceMetric = { label: 'Certificaten', value: '—' };
      let expiryMetric: ServiceMetric = { label: 'Verloopt < 30d', value: '—', tone: 'default' };
      let expired = 0;

      if (certsRes.ok && Array.isArray(certsRes.data)) {
        const now = Date.now();
        let expiringSoon = 0;
        for (const cert of certsRes.data) {
          const ts = parseNpmDate(cert.expires_on);
          if (ts === null) {
            continue;
          }
          if (ts < now) {
            expired += 1;
          } else if (ts < now + THIRTY_DAYS_MS) {
            expiringSoon += 1;
          }
        }
        certsMetric = { label: 'Certificaten', value: formatNumber(certsRes.data.length) };
        expiryMetric = {
          label: 'Verloopt < 30d',
          value: formatNumber(expired + expiringSoon),
          tone: expired > 0 ? 'danger' : expiringSoon > 0 ? 'warn' : 'ok',
        };
      }

      const redirectsMetric: ServiceMetric = {
        label: 'Redirects',
        value:
          redirectsRes.ok && Array.isArray(redirectsRes.data)
            ? formatNumber(redirectsRes.data.length)
            : '—',
      };

      return {
        id: this.id,
        name: this.name,
        category: this.category,
        status: expired > 0 ? 'degraded' : 'online',
        latencyMs: hostsRes.latencyMs,
        webUrl: this.webUrl,
        metrics: [hostsMetric, certsMetric, expiryMetric, redirectsMetric],
        message: expired > 0 ? 'Verlopen certificaat gevonden' : undefined,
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
      const response = await this.http.fetchRaw(`${baseUrl}/api`, { signal });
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
          ? 'Inloggegevens niet ingesteld (NPM_IDENTITY / NPM_SECRET)'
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
