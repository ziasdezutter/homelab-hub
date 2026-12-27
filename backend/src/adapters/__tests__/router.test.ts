import { describe, expect, it, vi } from 'vitest';
import type { HttpFetch, HttpResponseLike } from '../../lib/httpClient.js';
import { RouterAdapter } from '../router.js';

function emptyResponse(status: number): HttpResponseLike {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => ({}),
    text: async () => '',
  };
}

describe('RouterAdapter', () => {
  it('returns unconfigured without making HTTP calls when URL is missing', async () => {
    const fetchMock = vi.fn<HttpFetch>();
    const adapter = new RouterAdapter({ url: '', timeoutMs: 2000, fetchImpl: fetchMock });

    const snapshot = await adapter.getSnapshot();

    expect(snapshot.status).toBe('unconfigured');
    expect(snapshot.webUrl).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('returns online without WAN check URL and reports HTTP status', async () => {
    const fetchMock = vi.fn<HttpFetch>(async () => emptyResponse(302));
    const adapter = new RouterAdapter({
      url: 'https://192.168.1.1/',
      publicUrl: 'https://router.example.lan',
      timeoutMs: 2000,
      fetchImpl: fetchMock,
    });

    const snapshot = await adapter.getSnapshot();

    expect(snapshot.status).toBe('online');
    expect(snapshot.webUrl).toBe('https://router.example.lan');
    expect(snapshot.latencyMs).toBeGreaterThanOrEqual(0);
    expect(snapshot.metrics).toEqual([
      { label: 'Gateway', value: 'Online', tone: 'ok' },
      { label: 'Host', value: '192.168.1.1' },
      { label: 'Protocol', value: 'HTTPS' },
      { label: 'HTTP-status', value: '302', tone: 'ok' },
    ]);
  });

  it('returns online with WAN latency when WAN check succeeds', async () => {
    const fetchMock = vi.fn<HttpFetch>(async (url) => {
      if (url.startsWith('https://192.168.1.1')) {
        return emptyResponse(200);
      }
      return emptyResponse(204);
    });

    const adapter = new RouterAdapter({
      url: 'https://192.168.1.1:8443',
      wanCheckUrl: 'https://1.1.1.1/cdn-cgi/trace',
      timeoutMs: 2000,
      fetchImpl: fetchMock,
    });

    const snapshot = await adapter.getSnapshot();

    expect(snapshot.status).toBe('online');
    expect(snapshot.metrics[2]).toEqual({ label: 'Protocol', value: 'HTTPS:8443' });
    expect(snapshot.metrics[3]?.label).toBe('WAN');
    expect(snapshot.metrics[3]?.tone).toBe('ok');
    expect(snapshot.metrics[3]?.value).toMatch(/^\d+ ms$/);
  });

  it('returns degraded when gateway is online but WAN check fails', async () => {
    const fetchMock = vi.fn<HttpFetch>(async (url) => {
      if (url.startsWith('https://192.168.1.1')) {
        return emptyResponse(200);
      }
      throw new Error('Network unreachable');
    });

    const adapter = new RouterAdapter({
      url: 'https://192.168.1.1',
      wanCheckUrl: 'https://1.1.1.1/cdn-cgi/trace',
      timeoutMs: 2000,
      fetchImpl: fetchMock,
    });

    const snapshot = await adapter.getSnapshot();

    expect(snapshot.status).toBe('degraded');
    expect(snapshot.message).toContain('WAN');
    expect(snapshot.metrics[3]).toEqual({ label: 'WAN', value: 'Offline', tone: 'danger' });
  });

  it('returns offline when gateway responds with HTTP 502', async () => {
    const fetchMock = vi.fn<HttpFetch>(async () => emptyResponse(502));
    const adapter = new RouterAdapter({
      url: 'http://192.168.1.1',
      timeoutMs: 2000,
      fetchImpl: fetchMock,
    });

    const snapshot = await adapter.getSnapshot();

    expect(snapshot.status).toBe('offline');
    expect(snapshot.metrics[0]).toEqual({ label: 'Gateway', value: 'HTTP 502', tone: 'danger' });
  });

  it('returns offline on gateway timeout', async () => {
    const fetchMock = vi.fn<HttpFetch>(async () => {
      const err = new Error('The operation timed out');
      err.name = 'TimeoutError';
      throw err;
    });

    const adapter = new RouterAdapter({
      url: 'https://192.168.1.1',
      timeoutMs: 2000,
      fetchImpl: fetchMock,
    });

    const snapshot = await adapter.getSnapshot();

    expect(snapshot.status).toBe('offline');
    expect(snapshot.message).toBe('Time-out bij verbinden');
  });
});
