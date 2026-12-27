import { describe, expect, it, vi } from 'vitest';
import type { HttpFetch, HttpResponseLike } from '../../lib/httpClient.js';
import { PortainerAdapter } from '../portainer.js';

function jsonResponse(status: number, body: unknown): HttpResponseLike {
  const serialized = JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => serialized,
  };
}

describe('PortainerAdapter', () => {
  it('returns unconfigured without making HTTP calls when URL is missing', async () => {
    const fetchMock = vi.fn<HttpFetch>();
    const adapter = new PortainerAdapter({ url: '', timeoutMs: 2000, fetchImpl: fetchMock });

    const snapshot = await adapter.getSnapshot();

    expect(snapshot.status).toBe('unconfigured');
    expect(snapshot.webUrl).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('aggregates environments and container counts via X-API-Key', async () => {
    const fetchMock = vi.fn<HttpFetch>(async (url, init) => {
      const headers = new Headers(init?.headers);
      expect(headers.get('X-API-Key')).toBe('ptr-secret-key');

      if (url === 'https://portainer.local:9443/api/endpoints') {
        return jsonResponse(200, [
          { Id: 1, Name: 'local', Status: 1 },
          { Id: 2, Name: 'nas', Status: 2 },
        ]);
      }
      if (url === 'https://portainer.local:9443/api/endpoints/1/docker/containers/json?all=1') {
        return jsonResponse(200, [
          { State: 'running' },
          { State: 'running' },
          { State: 'running' },
          { State: 'exited' },
        ]);
      }
      return jsonResponse(404, {});
    });

    const adapter = new PortainerAdapter({
      url: 'https://portainer.local:9443/',
      publicUrl: 'https://docker.example.lan',
      apiKey: 'ptr-secret-key',
      insecureTls: true,
      timeoutMs: 2000,
      fetchImpl: fetchMock,
    });

    const snapshot = await adapter.getSnapshot();

    expect(snapshot.status).toBe('online');
    expect(snapshot.webUrl).toBe('https://docker.example.lan');
    expect(snapshot.actions).toBeUndefined();
    expect(snapshot.metrics).toEqual([
      { label: 'Omgevingen', value: '1/2', tone: 'warn' },
      { label: 'Actief', value: '3', tone: 'ok' },
      { label: 'Gestopt', value: '1', tone: 'default' },
      { label: 'Totaal', value: '4', tone: 'default' },
    ]);
  });

  it('returns degraded without leaking API key on 401/403', async () => {
    const secret = 'ptr_DO_NOT_LEAK';
    const fetchMock = vi.fn<HttpFetch>(async () =>
      jsonResponse(401, { message: 'Invalid API key' }),
    );

    const adapter = new PortainerAdapter({
      url: 'https://portainer.local:9443',
      apiKey: secret,
      timeoutMs: 2000,
      fetchImpl: fetchMock,
    });

    const snapshot = await adapter.getSnapshot();

    expect(snapshot.status).toBe('degraded');
    expect(snapshot.message).not.toContain(secret);
  });

  it('checks /api/status and returns degraded hint when API key is missing', async () => {
    const fetchMock = vi.fn<HttpFetch>(async (url) => {
      if (url === 'https://portainer.local:9443/api/status') {
        return jsonResponse(200, { Version: '2.21.5' });
      }
      return jsonResponse(404, {});
    });

    const adapter = new PortainerAdapter({
      url: 'https://portainer.local:9443',
      timeoutMs: 2000,
      fetchImpl: fetchMock,
    });

    const snapshot = await adapter.getSnapshot();

    expect(snapshot.status).toBe('degraded');
    expect(snapshot.metrics[0]).toEqual({ label: 'Versie', value: '2.21.5', tone: 'ok' });
    expect(snapshot.message?.toLowerCase()).toContain('api-key');
  });

  it('returns offline on unreachable host', async () => {
    const fetchMock = vi.fn<HttpFetch>(async () => {
      const err = new Error('fetch failed');
      err.cause = { code: 'ECONNREFUSED' };
      throw err;
    });

    const adapter = new PortainerAdapter({
      url: 'https://portainer.local:9443',
      apiKey: 'key',
      timeoutMs: 2000,
      fetchImpl: fetchMock,
    });

    const snapshot = await adapter.getSnapshot();

    expect(snapshot.status).toBe('offline');
    expect(snapshot.message).toBe('Verbinding geweigerd');
  });
});
