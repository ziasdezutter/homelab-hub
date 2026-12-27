import { describe, expect, it, vi } from 'vitest';
import type { HttpFetch, HttpResponseLike } from '../../lib/httpClient.js';
import { NpmAdapter } from '../npm.js';

function jsonResponse(status: number, body: unknown): HttpResponseLike {
  const serialized = JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => serialized,
  };
}

function expiresIn(days: number): string {
  return new Date(Date.now() + days * 86400000).toISOString().replace('T', ' ').slice(0, 19);
}

function buildFetch(certs: unknown[]): ReturnType<typeof vi.fn<HttpFetch>> {
  return vi.fn<HttpFetch>(async (url, init) => {
    if (url === 'http://npm.local:81/api/tokens' && init?.method === 'POST') {
      const body = JSON.parse(String(init.body));
      expect(body).toEqual({ identity: 'admin@example.com', secret: 'npm-secret' });
      return jsonResponse(200, { token: 'jwt-abc' });
    }
    const headers = new Headers(init?.headers);
    expect(headers.get('Authorization')).toBe('Bearer jwt-abc');
    if (url.endsWith('/api/nginx/proxy-hosts')) {
      return jsonResponse(200, [{ enabled: true }, { enabled: 1 }, { enabled: 0 }]);
    }
    if (url.endsWith('/api/nginx/certificates')) {
      return jsonResponse(200, certs);
    }
    if (url.endsWith('/api/nginx/redirection-hosts')) {
      return jsonResponse(200, [{ enabled: true }]);
    }
    return jsonResponse(404, {});
  });
}

const baseConfig = {
  url: 'http://npm.local:81/',
  identity: 'admin@example.com',
  secret: 'npm-secret',
  timeoutMs: 2000,
};

describe('NpmAdapter', () => {
  it('returns unconfigured without making HTTP calls when URL is missing', async () => {
    const fetchMock = vi.fn<HttpFetch>();
    const adapter = new NpmAdapter({ url: '', timeoutMs: 2000, fetchImpl: fetchMock });

    const snapshot = await adapter.getSnapshot();

    expect(snapshot.status).toBe('unconfigured');
    expect(snapshot.webUrl).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('returns online with proxy hosts, certificates, expiring count and redirects', async () => {
    const fetchMock = buildFetch([
      { nice_name: 'soon', expires_on: expiresIn(10) },
      { nice_name: 'later', expires_on: expiresIn(200) },
    ]);
    const adapter = new NpmAdapter({
      ...baseConfig,
      publicUrl: 'https://proxy.example.lan',
      fetchImpl: fetchMock,
    });

    const snapshot = await adapter.getSnapshot();

    expect(snapshot.status).toBe('online');
    expect(snapshot.webUrl).toBe('https://proxy.example.lan');
    expect(snapshot.metrics).toEqual([
      { label: 'Proxy hosts', value: '2/3', tone: 'warn' },
      { label: 'Certificaten', value: '2' },
      { label: 'Verloopt < 30d', value: '1', tone: 'warn' },
      { label: 'Redirects', value: '1' },
    ]);
  });

  it('returns degraded when a certificate has already expired', async () => {
    const fetchMock = buildFetch([{ nice_name: 'old', expires_on: expiresIn(-2) }]);
    const adapter = new NpmAdapter({ ...baseConfig, fetchImpl: fetchMock });

    const snapshot = await adapter.getSnapshot();

    expect(snapshot.status).toBe('degraded');
    expect(snapshot.metrics[2]).toEqual({ label: 'Verloopt < 30d', value: '1', tone: 'danger' });
  });

  it('returns degraded without leaking the secret on 401', async () => {
    const secret = 'TOP-SECRET-NPM-PASSWORD';
    const fetchMock = vi.fn<HttpFetch>(async () => jsonResponse(401, { error: 'Invalid' }));
    const adapter = new NpmAdapter({ ...baseConfig, secret, fetchImpl: fetchMock });

    const snapshot = await adapter.getSnapshot();

    expect(snapshot.status).toBe('degraded');
    expect(snapshot.message).toBeDefined();
    expect(snapshot.message).not.toContain(secret);
  });

  it('returns degraded with reachability hint when credentials are missing', async () => {
    const fetchMock = vi.fn<HttpFetch>(async () => jsonResponse(200, {}));
    const adapter = new NpmAdapter({
      url: 'http://npm.local:81',
      timeoutMs: 2000,
      fetchImpl: fetchMock,
    });

    const snapshot = await adapter.getSnapshot();

    expect(snapshot.status).toBe('degraded');
    expect(snapshot.metrics[0]).toEqual({ label: 'Bereikbaarheid', value: 'OK', tone: 'warn' });
    expect(snapshot.message).toContain('NPM_IDENTITY');
  });

  it('returns offline on timeout', async () => {
    const fetchMock = vi.fn<HttpFetch>(async () => {
      const err = new Error('The operation timed out');
      err.name = 'TimeoutError';
      throw err;
    });
    const adapter = new NpmAdapter({ ...baseConfig, fetchImpl: fetchMock });

    const snapshot = await adapter.getSnapshot();

    expect(snapshot.status).toBe('offline');
    expect(snapshot.message).toBe('Time-out bij verbinden');
  });
});
