import { describe, expect, it, vi } from 'vitest';
import type { HttpFetch, HttpResponseLike } from '../../lib/httpClient.js';
import { ImmichAdapter } from '../immich.js';

function jsonResponse(status: number, body: unknown): HttpResponseLike {
  const serialized = JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => serialized,
  };
}

describe('ImmichAdapter', () => {
  it('returns unconfigured without making HTTP calls when URL is missing', async () => {
    const fetchMock = vi.fn<HttpFetch>();
    const adapter = new ImmichAdapter({ url: '', timeoutMs: 2000, fetchImpl: fetchMock });

    const snapshot = await adapter.getSnapshot();

    expect(snapshot.status).toBe('unconfigured');
    expect(snapshot.webUrl).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('returns online with photos, videos, storage usage, and version', async () => {
    const fetchMock = vi.fn<HttpFetch>(async (url, init) => {
      const headers = new Headers(init?.headers);
      expect(headers.get('x-api-key')).toBe('secret-immich-key');

      if (url === 'http://immich.local/api/server/ping') {
        return jsonResponse(200, { res: 'pong' });
      }
      if (url === 'http://immich.local/api/server/version') {
        return jsonResponse(200, { major: 1, minor: 120, patch: 2 });
      }
      if (url === 'http://immich.local/api/server/statistics') {
        return jsonResponse(200, {
          photos: 15240,
          videos: 312,
          usage: 50 * 1024 * 1024 * 1024,
        });
      }
      return jsonResponse(404, {});
    });

    const adapter = new ImmichAdapter({
      url: 'http://immich.local/',
      publicUrl: 'https://photos.example.lan',
      apiKey: 'secret-immich-key',
      timeoutMs: 2000,
      fetchImpl: fetchMock,
    });

    const snapshot = await adapter.getSnapshot();

    expect(snapshot.status).toBe('online');
    expect(snapshot.webUrl).toBe('https://photos.example.lan');
    expect(snapshot.latencyMs).toBeGreaterThanOrEqual(0);
    expect(snapshot.metrics).toEqual([
      { label: "Foto's", value: '15.240' },
      { label: "Video's", value: '312' },
      { label: 'Opslag', value: '50,0 GB' },
      { label: 'Versie', value: 'v1.120.2' },
    ]);
  });

  it('returns degraded without leaking the API key on 401/403', async () => {
    const secret = 'TOP-SECRET-IMMICH-KEY';
    const fetchMock = vi.fn<HttpFetch>(async (url) => {
      if (url.endsWith('/ping')) {
        return jsonResponse(200, { res: 'pong' });
      }
      if (url.endsWith('/version')) {
        return jsonResponse(200, { major: 1, minor: 120, patch: 2 });
      }
      return jsonResponse(403, { message: 'Forbidden' });
    });

    const adapter = new ImmichAdapter({
      url: 'http://immich.local',
      apiKey: secret,
      timeoutMs: 2000,
      fetchImpl: fetchMock,
    });

    const snapshot = await adapter.getSnapshot();

    expect(snapshot.status).toBe('degraded');
    expect(snapshot.message).toBeDefined();
    expect(snapshot.message).not.toContain(secret);
    expect(snapshot.metrics).toEqual([{ label: 'Versie', value: 'v1.120.2' }]);
  });

  it('returns degraded with ping check when API key is missing', async () => {
    const fetchMock = vi.fn<HttpFetch>(async (url) => {
      expect(url).toBe('http://immich.local/api/server/ping');
      return jsonResponse(200, { res: 'pong' });
    });

    const adapter = new ImmichAdapter({
      url: 'http://immich.local',
      timeoutMs: 2000,
      fetchImpl: fetchMock,
    });

    const snapshot = await adapter.getSnapshot();

    expect(snapshot.status).toBe('degraded');
    expect(snapshot.metrics[0]).toEqual({ label: 'Ping', value: 'Pong', tone: 'warn' });
    expect(snapshot.message).toContain('IMMICH_API_KEY');
  });

  it('returns offline on timeout', async () => {
    const fetchMock = vi.fn<HttpFetch>(async () => {
      const err = new Error('The operation timed out');
      err.name = 'TimeoutError';
      throw err;
    });

    const adapter = new ImmichAdapter({
      url: 'http://immich.local',
      apiKey: 'key',
      timeoutMs: 2000,
      fetchImpl: fetchMock,
    });

    const snapshot = await adapter.getSnapshot();

    expect(snapshot.status).toBe('offline');
    expect(snapshot.message).toBe('Time-out bij verbinden');
  });
});
