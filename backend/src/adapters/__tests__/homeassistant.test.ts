import { describe, expect, it, vi } from 'vitest';
import type { HttpFetch, HttpResponseLike } from '../../lib/httpClient.js';
import { HomeAssistantAdapter } from '../homeassistant.js';

function jsonResponse(status: number, body: unknown): HttpResponseLike {
  const serialized = JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => serialized,
  };
}

describe('HomeAssistantAdapter', () => {
  it('returns unconfigured without making HTTP calls when URL is missing', async () => {
    const fetchMock = vi.fn<HttpFetch>();
    const adapter = new HomeAssistantAdapter({ url: '', timeoutMs: 2000, fetchImpl: fetchMock });

    const snapshot = await adapter.getSnapshot();

    expect(snapshot.status).toBe('unconfigured');
    expect(snapshot.webUrl).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('returns online with entities, automations, unavailable count, and version', async () => {
    const fetchMock = vi.fn<HttpFetch>(async (url, init) => {
      const headers = new Headers(init?.headers);
      expect(headers.get('Authorization')).toBe('Bearer ha-secret-token');

      if (url === 'http://homeassistant.local:8123/api/config') {
        return jsonResponse(200, { version: '2025.2.4', state: 'RUNNING' });
      }
      if (url === 'http://homeassistant.local:8123/api/states') {
        return jsonResponse(200, [
          { entity_id: 'light.living_room', state: 'on' },
          { entity_id: 'sensor.temp', state: '21.5' },
          { entity_id: 'automation.morning', state: 'on' },
          { entity_id: 'automation.night', state: 'on' },
        ]);
      }
      return jsonResponse(404, {});
    });

    const adapter = new HomeAssistantAdapter({
      url: 'http://homeassistant.local:8123/',
      publicUrl: 'https://ha.example.lan',
      apiToken: 'ha-secret-token',
      timeoutMs: 2000,
      fetchImpl: fetchMock,
    });

    const snapshot = await adapter.getSnapshot();

    expect(snapshot.status).toBe('online');
    expect(snapshot.webUrl).toBe('https://ha.example.lan');
    expect(snapshot.latencyMs).toBeGreaterThanOrEqual(0);
    expect(snapshot.metrics).toEqual([
      { label: 'Entiteiten', value: '4' },
      { label: 'Automations', value: '2/2', tone: 'ok' },
      { label: 'Unavailable', value: '0', tone: 'ok' },
      { label: 'Versie', value: '2025.2.4' },
    ]);
  });

  it('returns degraded when HA state is not RUNNING and warns on unavailable entities', async () => {
    const fetchMock = vi.fn<HttpFetch>(async (url) => {
      if (url.endsWith('/api/config')) {
        return jsonResponse(200, { version: '2025.2.4', state: 'STARTING' });
      }
      if (url.endsWith('/api/states')) {
        return jsonResponse(200, [
          { entity_id: 'automation.alarm', state: 'off' },
          { entity_id: 'sensor.broken', state: 'unavailable' },
        ]);
      }
      return jsonResponse(404, {});
    });

    const adapter = new HomeAssistantAdapter({
      url: 'http://homeassistant.local:8123',
      apiToken: 'token',
      timeoutMs: 2000,
      fetchImpl: fetchMock,
    });

    const snapshot = await adapter.getSnapshot();

    expect(snapshot.status).toBe('degraded');
    expect(snapshot.message).toContain('STARTING');
    expect(snapshot.metrics[1]).toEqual({ label: 'Automations', value: '0/1', tone: 'warn' });
    expect(snapshot.metrics[2]).toEqual({ label: 'Unavailable', value: '1', tone: 'warn' });
  });

  it('returns degraded without leaking the API token on 401', async () => {
    const secret = 'TOP-SECRET-HA-TOKEN';
    const fetchMock = vi.fn<HttpFetch>(async () => jsonResponse(401, { message: 'Unauthorized' }));

    const adapter = new HomeAssistantAdapter({
      url: 'http://homeassistant.local:8123',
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
    const adapter = new HomeAssistantAdapter({
      url: 'http://homeassistant.local:8123',
      timeoutMs: 2000,
      fetchImpl: fetchMock,
    });

    const snapshot = await adapter.getSnapshot();

    expect(snapshot.status).toBe('degraded');
    expect(snapshot.metrics[0]).toEqual({ label: 'Bereikbaarheid', value: 'OK', tone: 'warn' });
    expect(snapshot.message).toContain('HOMEASSISTANT_TOKEN');
  });

  it('returns offline on timeout', async () => {
    const fetchMock = vi.fn<HttpFetch>(async () => {
      const err = new Error('The operation timed out');
      err.name = 'TimeoutError';
      throw err;
    });

    const adapter = new HomeAssistantAdapter({
      url: 'http://homeassistant.local:8123',
      apiToken: 'token',
      timeoutMs: 2000,
      fetchImpl: fetchMock,
    });

    const snapshot = await adapter.getSnapshot();

    expect(snapshot.status).toBe('offline');
    expect(snapshot.message).toBe('Time-out bij verbinden');
  });
});
