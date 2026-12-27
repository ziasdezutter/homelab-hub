import { describe, expect, it, vi } from 'vitest';
import type { HttpFetch, HttpResponseLike } from '../../lib/httpClient.js';
import { CraftyAdapter } from '../crafty.js';

function jsonResponse(status: number, body: unknown): HttpResponseLike {
  const serialized = JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => serialized,
  };
}

describe('CraftyAdapter', () => {
  it('returns unconfigured without making HTTP calls when URL is missing', async () => {
    const fetchMock = vi.fn<HttpFetch>();
    const adapter = new CraftyAdapter({ url: '', timeoutMs: 2000, fetchImpl: fetchMock });

    const snapshot = await adapter.getSnapshot();

    expect(snapshot.status).toBe('unconfigured');
    expect(snapshot.webUrl).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('returns online with servers, players, CPU and memory of running servers', async () => {
    const fetchMock = vi.fn<HttpFetch>(async (url, init) => {
      const headers = new Headers(init?.headers);
      expect(headers.get('Authorization')).toBe('Bearer crafty-secret');

      if (url === 'https://crafty.local:8443/api/v2/servers') {
        return jsonResponse(200, {
          status: 'ok',
          data: [
            { server_id: 'uuid-1', server_name: 'Survival' },
            { server_id: 'uuid-2', server_name: 'Creative' },
          ],
        });
      }
      if (url === 'https://crafty.local:8443/api/v2/servers/uuid-1/stats') {
        return jsonResponse(200, {
          data: { running: true, online: 3, max: 20, cpu: 12.5, mem_percent: 40 },
        });
      }
      if (url === 'https://crafty.local:8443/api/v2/servers/uuid-2/stats') {
        return jsonResponse(200, { data: { running: false, online: 0, max: 20 } });
      }
      return jsonResponse(404, {});
    });

    const adapter = new CraftyAdapter({
      url: 'https://crafty.local:8443/',
      publicUrl: 'https://mc.example.lan',
      apiToken: 'crafty-secret',
      timeoutMs: 2000,
      fetchImpl: fetchMock,
    });

    const snapshot = await adapter.getSnapshot();

    expect(snapshot.status).toBe('online');
    expect(snapshot.webUrl).toBe('https://mc.example.lan');
    expect(snapshot.metrics).toEqual([
      { label: 'Servers', value: '1/2', tone: 'warn' },
      { label: 'Spelers', value: '3/20' },
      { label: 'CPU', value: '12,5%', tone: 'default' },
      { label: 'Geheugen', value: '40,0%', tone: 'default' },
    ]);
  });

  it('returns degraded without leaking the API token on 401', async () => {
    const secret = 'TOP-SECRET-CRAFTY-TOKEN';
    const fetchMock = vi.fn<HttpFetch>(async () => jsonResponse(401, { error: 'NOT_AUTHORIZED' }));
    const adapter = new CraftyAdapter({
      url: 'https://crafty.local:8443',
      apiToken: secret,
      timeoutMs: 2000,
      fetchImpl: fetchMock,
    });

    const snapshot = await adapter.getSnapshot();

    expect(snapshot.status).toBe('degraded');
    expect(snapshot.message).toBeDefined();
    expect(snapshot.message).not.toContain(secret);
  });

  it('returns degraded with reachability hint when API token is missing', async () => {
    const fetchMock = vi.fn<HttpFetch>(async () => jsonResponse(200, {}));
    const adapter = new CraftyAdapter({
      url: 'https://crafty.local:8443',
      timeoutMs: 2000,
      fetchImpl: fetchMock,
    });

    const snapshot = await adapter.getSnapshot();

    expect(snapshot.status).toBe('degraded');
    expect(snapshot.message).toContain('CRAFTY_API_TOKEN');
  });

  it('returns offline on timeout', async () => {
    const fetchMock = vi.fn<HttpFetch>(async () => {
      const err = new Error('The operation timed out');
      err.name = 'TimeoutError';
      throw err;
    });
    const adapter = new CraftyAdapter({
      url: 'https://crafty.local:8443',
      apiToken: 'token',
      timeoutMs: 2000,
      fetchImpl: fetchMock,
    });

    const snapshot = await adapter.getSnapshot();

    expect(snapshot.status).toBe('offline');
    expect(snapshot.message).toBe('Time-out bij verbinden');
  });
});
