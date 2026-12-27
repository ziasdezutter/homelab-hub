import { describe, expect, it, vi } from 'vitest';
import type { HttpFetch, HttpResponseLike } from '../../lib/httpClient.js';
import { TruenasAdapter } from '../truenas.js';

function jsonResponse(status: number, body: unknown): HttpResponseLike {
  const serialized = JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => serialized,
  };
}

describe('TruenasAdapter', () => {
  it('returns unconfigured without making HTTP calls when URL is missing', async () => {
    const fetchMock = vi.fn<HttpFetch>();
    const adapter = new TruenasAdapter({ url: '', timeoutMs: 2000, fetchImpl: fetchMock });

    const snapshot = await adapter.getSnapshot();

    expect(snapshot.status).toBe('unconfigured');
    expect(snapshot.webUrl).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('returns online with pools, active alerts, uptime, and storage percentage', async () => {
    const fetchMock = vi.fn<HttpFetch>(async (url, init) => {
      const headers = new Headers(init?.headers);
      expect(headers.get('Authorization')).toBe('Bearer secret-truenas-key');

      if (url === 'https://truenas.local/api/v2.0/system/info') {
        return jsonResponse(200, {
          version: 'TrueNAS-SCALE-24.10.1',
          uptime_seconds: 10 * 86400 + 5 * 3600 + 120,
        });
      }
      if (url === 'https://truenas.local/api/v2.0/pool') {
        return jsonResponse(200, [
          { name: 'tank', status: 'ONLINE', healthy: true, size: 1000, allocated: 450, free: 550 },
          { name: 'nvme', status: 'ONLINE', healthy: true, size: 1000, allocated: 50, free: 950 },
        ]);
      }
      if (url === 'https://truenas.local/api/v2.0/alert/list') {
        return jsonResponse(200, [
          { level: 'INFO', dismissed: false },
          { level: 'CRITICAL', dismissed: true },
        ]);
      }
      return jsonResponse(404, {});
    });

    const adapter = new TruenasAdapter({
      url: 'https://truenas.local/',
      publicUrl: 'https://nas.example.lan',
      apiKey: 'secret-truenas-key',
      timeoutMs: 2000,
      fetchImpl: fetchMock,
    });

    const snapshot = await adapter.getSnapshot();

    expect(snapshot.status).toBe('online');
    expect(snapshot.webUrl).toBe('https://nas.example.lan');
    expect(snapshot.latencyMs).toBeGreaterThanOrEqual(0);
    expect(snapshot.metrics).toEqual([
      { label: 'Pools', value: '2/2 gezond', tone: 'ok' },
      { label: 'Alerts', value: '1', tone: 'warn' },
      { label: 'Uptime', value: '10d 5u' },
      { label: 'Opslag', value: '25,0%', tone: 'ok' },
    ]);
  });

  it('returns degraded when a pool is unhealthy or a critical alert is active', async () => {
    const fetchMock = vi.fn<HttpFetch>(async (url) => {
      if (url.endsWith('/system/info')) {
        return jsonResponse(200, { version: 'TrueNAS-SCALE-24.10.1', uptime_seconds: 7200 });
      }
      if (url.endsWith('/pool')) {
        return jsonResponse(200, [
          { name: 'tank', status: 'DEGRADED', healthy: false },
          { name: 'backup', status: 'ONLINE', healthy: true },
        ]);
      }
      if (url.endsWith('/alert/list')) {
        return jsonResponse(200, [{ level: 'CRITICAL', dismissed: false }]);
      }
      return jsonResponse(404, {});
    });

    const adapter = new TruenasAdapter({
      url: 'https://truenas.local',
      apiKey: 'key',
      timeoutMs: 2000,
      fetchImpl: fetchMock,
    });

    const snapshot = await adapter.getSnapshot();

    expect(snapshot.status).toBe('degraded');
    expect(snapshot.message).toBeDefined();
    expect(snapshot.metrics[0]).toEqual({ label: 'Pools', value: '1/2 gezond', tone: 'warn' });
    expect(snapshot.metrics[1]).toEqual({ label: 'Alerts', value: '1', tone: 'danger' });
    expect(snapshot.metrics[3]).toEqual({ label: 'Versie', value: 'SCALE-24.10.1' });
  });

  it('returns degraded without leaking the API key on 401', async () => {
    const secret = 'TOP-SECRET-TRUENAS-KEY';
    const fetchMock = vi.fn<HttpFetch>(async () => jsonResponse(401, { error: 'Unauthorized' }));

    const adapter = new TruenasAdapter({
      url: 'https://truenas.local',
      apiKey: secret,
      timeoutMs: 2000,
      fetchImpl: fetchMock,
    });

    const snapshot = await adapter.getSnapshot();

    expect(snapshot.status).toBe('degraded');
    expect(snapshot.message).toBeDefined();
    expect(snapshot.message).not.toContain(secret);
  });

  it('returns degraded with reachability hint when API key is missing', async () => {
    const fetchMock = vi.fn<HttpFetch>(async () => jsonResponse(302, {}));
    const adapter = new TruenasAdapter({
      url: 'https://truenas.local',
      timeoutMs: 2000,
      fetchImpl: fetchMock,
    });

    const snapshot = await adapter.getSnapshot();

    expect(snapshot.status).toBe('degraded');
    expect(snapshot.metrics[0]).toEqual({ label: 'Bereikbaarheid', value: 'OK', tone: 'warn' });
    expect(snapshot.message).toContain('TRUENAS_API_KEY');
  });

  it('returns offline on timeout', async () => {
    const fetchMock = vi.fn<HttpFetch>(async () => {
      const err = new Error('The operation timed out');
      err.name = 'TimeoutError';
      throw err;
    });

    const adapter = new TruenasAdapter({
      url: 'https://truenas.local',
      apiKey: 'key',
      timeoutMs: 2000,
      fetchImpl: fetchMock,
    });

    const snapshot = await adapter.getSnapshot();

    expect(snapshot.status).toBe('offline');
    expect(snapshot.message).toBe('Time-out bij verbinden');
  });
});
