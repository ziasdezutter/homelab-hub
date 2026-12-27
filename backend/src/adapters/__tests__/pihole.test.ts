import { describe, expect, it, vi } from 'vitest';
import type { HttpFetch, HttpResponseLike } from '../../lib/httpClient.js';
import { PiholeAdapter } from '../pihole.js';

function jsonResponse(status: number, body: unknown): HttpResponseLike {
  const serialized = JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => serialized,
  };
}

describe('PiholeAdapter', () => {
  it('returns unconfigured without making HTTP calls when URL is missing', async () => {
    const fetchMock = vi.fn<HttpFetch>();
    const adapter = new PiholeAdapter({ url: '', timeoutMs: 2000, fetchImpl: fetchMock });

    const snapshot = await adapter.getSnapshot();

    expect(snapshot.status).toBe('unconfigured');
    expect(snapshot.webUrl).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('fetches Pi-hole v6 summary, blocking state, and cleans up session', async () => {
    const fetchMock = vi.fn<HttpFetch>(async (url, init) => {
      if (url === 'http://pihole.local/api/auth' && init?.method === 'POST') {
        return jsonResponse(200, { session: { valid: true, sid: 'sid-123' } });
      }
      if (url === 'http://pihole.local/api/stats/summary') {
        return jsonResponse(200, {
          queries: { total: 14250, blocked: 3120, percent_blocked: 21.89 },
          clients: { active: 18 },
        });
      }
      if (
        url === 'http://pihole.local/api/dns/blocking' &&
        (!init?.method || init.method === 'GET')
      ) {
        return jsonResponse(200, { blocking: 'enabled' });
      }
      if (url === 'http://pihole.local/api/auth' && init?.method === 'DELETE') {
        return jsonResponse(204, null);
      }
      return jsonResponse(404, {});
    });

    const adapter = new PiholeAdapter({
      url: 'http://pihole.local/',
      publicUrl: 'https://dns.example.lan',
      apiToken: 'super-secret-app-password',
      apiVersion: 'auto',
      timeoutMs: 2000,
      fetchImpl: fetchMock,
    });

    const snapshot = await adapter.getSnapshot();

    expect(snapshot.status).toBe('online');
    expect(snapshot.webUrl).toBe('https://dns.example.lan');
    expect(snapshot.latencyMs).toBeGreaterThanOrEqual(0);
    expect(snapshot.metrics).toHaveLength(4);
    expect(snapshot.metrics[0]?.value).toBe('14.250');
    expect(snapshot.metrics[1]?.value).toBe('21,9%');
    expect(snapshot.metrics[2]?.value).toBe('Actief');
    expect(snapshot.metrics[3]?.value).toBe('18');
    expect(snapshot.actions?.[0]?.id).toBe('pause_5m');

    const deleteCall = fetchMock.mock.calls.find(
      ([url, init]) => url === 'http://pihole.local/api/auth' && init?.method === 'DELETE',
    );
    expect(deleteCall).toBeDefined();
  });

  it('falls back to Pi-hole v5 API when v6 /api/auth returns 404', async () => {
    const fetchMock = vi.fn<HttpFetch>(async (url) => {
      if (url === 'http://pihole.local/api/auth') {
        return jsonResponse(404, {});
      }
      if (url.startsWith('http://pihole.local/admin/api.php?summaryRaw')) {
        return jsonResponse(200, {
          dns_queries_today: 8400,
          ads_blocked_today: 1200,
          ads_percentage_today: 14.28,
          unique_clients: 12,
          status: 'disabled',
        });
      }
      return jsonResponse(404, {});
    });

    const adapter = new PiholeAdapter({
      url: 'http://pihole.local',
      apiToken: 'v5-token-xyz',
      apiVersion: 'auto',
      timeoutMs: 2000,
      fetchImpl: fetchMock,
    });

    const snapshot = await adapter.getSnapshot();

    expect(snapshot.status).toBe('online');
    expect(snapshot.metrics[0]?.value).toBe('8.400');
    expect(snapshot.metrics[1]?.value).toBe('14,3%');
    expect(snapshot.metrics[2]?.value).toBe('Gepauzeerd');
    expect(snapshot.metrics[3]?.value).toBe('12');
    expect(snapshot.actions?.[0]?.id).toBe('resume');
  });

  it('returns degraded without leaking the API token on 401', async () => {
    const secret = 'TOP-SECRET-PIHOLE-TOKEN';
    const fetchMock = vi.fn<HttpFetch>(async () => jsonResponse(401, { error: 'Unauthorized' }));

    const adapter = new PiholeAdapter({
      url: 'http://pihole.local',
      apiToken: secret,
      apiVersion: 'v6',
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
    const adapter = new PiholeAdapter({
      url: 'http://pihole.local',
      timeoutMs: 2000,
      fetchImpl: fetchMock,
    });

    const snapshot = await adapter.getSnapshot();

    expect(snapshot.status).toBe('degraded');
    expect(snapshot.message?.toLowerCase()).toContain('token');
    expect(snapshot.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it('returns offline on timeout', async () => {
    const fetchMock = vi.fn<HttpFetch>(async () => {
      const err = new Error('The operation timed out');
      err.name = 'TimeoutError';
      throw err;
    });

    const adapter = new PiholeAdapter({
      url: 'http://pihole.local',
      apiToken: 'token',
      timeoutMs: 2000,
      fetchImpl: fetchMock,
    });

    const snapshot = await adapter.getSnapshot();

    expect(snapshot.status).toBe('offline');
    expect(snapshot.message).toBe('Time-out bij verbinden');
  });

  it('executes pause_5m and resume actions against Pi-hole v6', async () => {
    const bodies: unknown[] = [];
    const fetchMock = vi.fn<HttpFetch>(async (url, init) => {
      if (url === 'http://pihole.local/api/auth' && init?.method === 'POST') {
        return jsonResponse(200, { session: { valid: true, sid: 'sid-act' } });
      }
      if (url === 'http://pihole.local/api/dns/blocking' && init?.method === 'POST') {
        bodies.push(JSON.parse(String(init.body)));
        return jsonResponse(200, { blocking: 'disabled' });
      }
      if (url === 'http://pihole.local/api/auth' && init?.method === 'DELETE') {
        return jsonResponse(204, null);
      }
      return jsonResponse(404, {});
    });

    const adapter = new PiholeAdapter({
      url: 'http://pihole.local',
      apiToken: 'token',
      apiVersion: 'v6',
      timeoutMs: 2000,
      fetchImpl: fetchMock,
    });

    const pauseResult = await adapter.executeAction('pause_5m');
    const resumeResult = await adapter.executeAction('resume');

    expect(pauseResult.ok).toBe(true);
    expect(resumeResult.ok).toBe(true);
    expect(bodies).toEqual([{ blocking: false, timer: 300 }, { blocking: true }]);
  });

  it('executes pause_5m and resume actions against Pi-hole v5', async () => {
    const urls: string[] = [];
    const fetchMock = vi.fn<HttpFetch>(async (url) => {
      urls.push(url);
      if (url === 'http://pihole.local/api/auth') {
        return jsonResponse(404, {});
      }
      return jsonResponse(200, { status: 'ok' });
    });

    const adapter = new PiholeAdapter({
      url: 'http://pihole.local',
      apiToken: 'v5tok',
      apiVersion: 'auto',
      timeoutMs: 2000,
      fetchImpl: fetchMock,
    });

    const pauseResult = await adapter.executeAction('pause_5m');
    const resumeResult = await adapter.executeAction('resume');

    expect(pauseResult.ok).toBe(true);
    expect(resumeResult.ok).toBe(true);
    expect(urls.some((u) => u.includes('disable=300') && u.includes('auth=v5tok'))).toBe(true);
    expect(urls.some((u) => u.includes('enable') && u.includes('auth=v5tok'))).toBe(true);
  });
});
