import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ServiceSnapshot } from '../../adapters/base.js';
import { createApp } from '../../app.js';
import { type CustomServiceRecord, CustomServicesStore } from '../customServicesStore.js';
import type { HttpFetch } from '../httpClient.js';

interface ServicesJson {
  title: string;
  checkedAt: string;
  services: ServiceSnapshot[];
}

interface CustomListJson {
  services: CustomServiceRecord[];
}

interface CustomMutationJson {
  ok: boolean;
  service?: CustomServiceRecord;
  id?: string;
  error?: string;
}

describe('Custom services CRUD & persistent store', () => {
  const tempDirs: string[] = [];

  async function createTestEnv(fetchImpl?: HttpFetch) {
    const dir = await mkdtemp(join(tmpdir(), 'homelab-hub-custom-'));
    tempDirs.push(dir);
    const filePath = join(dir, 'custom-services.json');
    const store = new CustomServicesStore(filePath);
    const app = createApp({
      title: 'Test Hub',
      cacheTtlMs: 60_000,
      adapters: [],
      staticDir: null,
      customServicesStore: store,
      pollTimeoutMs: 2_000,
      customFetchImpl: fetchImpl,
    });
    return { dir, filePath, store, app };
  }

  afterEach(async () => {
    await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  it('geeft een lege lijst terug als custom-services.json nog niet bestaat', async () => {
    const { app } = await createTestEnv();

    const res = await app.request('/api/custom-services');
    expect(res.status).toBe(200);
    const body = (await res.json()) as CustomListJson;
    expect(body.services).toEqual([]);
  });

  it('maakt een service aan, bewaart die persistent en toont hem in /api/services', async () => {
    const mockFetch = vi.fn<HttpFetch>(async () => ({
      ok: true,
      status: 200,
      json: async () => ({}),
      text: async () => 'ok',
    }));
    const { app, filePath } = await createTestEnv(mockFetch);

    const createRes = await app.request('/api/custom-services', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Uptime Kuma',
        url: 'https://status.example.local/',
        category: 'infra',
        icon: 'activity',
        color: 'emerald',
        statusCheck: true,
        insecureTls: true,
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as CustomMutationJson;
    expect(created.ok).toBe(true);
    expect(created.service?.id).toMatch(/^custom-/);
    expect(created.service?.url).toBe('https://status.example.local');

    // Controleer persistentie via een nieuwe store-instantie
    const reloadedStore = new CustomServicesStore(filePath);
    const persisted = await reloadedStore.list();
    expect(persisted).toHaveLength(1);
    expect(persisted[0]?.name).toBe('Uptime Kuma');

    const listRes = await app.request('/api/custom-services');
    const listBody = (await listRes.json()) as CustomListJson;
    expect(listBody.services).toHaveLength(1);

    const servicesRes = await app.request('/api/services');
    expect(servicesRes.status).toBe(200);
    const servicesBody = (await servicesRes.json()) as ServicesJson;
    expect(servicesBody.services).toHaveLength(1);

    const snap = servicesBody.services[0];
    expect(snap?.status).toBe('online');
    expect(snap?.latencyMs).not.toBeNull();
    expect(snap?.webUrl).toBe('https://status.example.local');
    expect(snap?.metrics.find((m) => m.label === 'HTTP-status')?.value).toBe('200');
    expect(snap?.custom).toEqual({
      url: 'https://status.example.local',
      icon: 'activity',
      color: 'emerald',
      statusCheck: true,
      insecureTls: true,
    });
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('weigert ongeldige invoer met HTTP 400', async () => {
    const { app } = await createTestEnv();

    const invalidPayloads: unknown[] = [
      { name: '   ', url: 'https://example.local', category: 'infra' },
      { name: 'XSS', url: 'javascript:alert(1)', category: 'infra' },
      { name: 'FTP', url: 'ftp://example.local', category: 'infra' },
      { name: 'Bad URL', url: 'not-a-url', category: 'infra' },
      { name: 'Bad Cat', url: 'https://example.local', category: 'unknown' },
      { name: 'Bad Icon', url: 'https://example.local', category: 'infra', icon: 'rocket' },
      { name: 'Bad Color', url: 'https://example.local', category: 'infra', color: 'pink' },
    ];

    for (const payload of invalidPayloads) {
      const res = await app.request('/api/custom-services', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      expect(res.status).toBe(400);
      const body = (await res.json()) as CustomMutationJson;
      expect(body.ok).toBe(false);
    }

    const badJsonRes = await app.request('/api/custom-services', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid-json',
    });
    expect(badJsonRes.status).toBe(400);
  });

  it('slaat HTTP-check over wanneer statusCheck uit staat', async () => {
    const mockFetch = vi.fn<HttpFetch>(async () => ({
      ok: true,
      status: 200,
      json: async () => ({}),
      text: async () => '',
    }));
    const { app } = await createTestEnv(mockFetch);

    const createRes = await app.request('/api/custom-services', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Grafana Link',
        url: 'http://grafana.example.local:3000',
        category: 'infra',
        icon: 'server',
        color: 'sky',
        statusCheck: false,
      }),
    });
    expect(createRes.status).toBe(201);

    const servicesRes = await app.request('/api/services');
    const body = (await servicesRes.json()) as ServicesJson;
    expect(body.services).toHaveLength(1);
    expect(body.services[0]?.status).toBe('online');
    expect(body.services[0]?.latencyMs).toBeNull();
    expect(body.services[0]?.metrics.find((m) => m.label === 'Statuscheck')?.value).toBe('Uit');
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('werkt een bestaande service bij, leegt de cache en geeft 404 voor onbekend id', async () => {
    const mockFetch = vi.fn<HttpFetch>(async () => ({
      ok: true,
      status: 200,
      json: async () => ({}),
      text: async () => '',
    }));
    const { app, filePath } = await createTestEnv(mockFetch);

    const missingRes = await app.request('/api/custom-services/custom-missing', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Missing',
        url: 'https://example.local',
        category: 'infra',
      }),
    });
    expect(missingRes.status).toBe(404);

    const createRes = await app.request('/api/custom-services', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Oude Naam',
        url: 'https://old.example.local',
        category: 'network',
        statusCheck: false,
      }),
    });
    const created = (await createRes.json()) as CustomMutationJson;
    const id = created.service?.id ?? '';

    // Vul de /api/services cache
    await app.request('/api/services');

    const updateRes = await app.request(`/api/custom-services/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Nieuwe Naam',
        url: 'https://new.example.local',
        category: 'media',
        icon: 'film',
        color: 'violet',
        statusCheck: true,
        insecureTls: false,
      }),
    });
    expect(updateRes.status).toBe(200);
    const updated = (await updateRes.json()) as CustomMutationJson;
    expect(updated.service?.name).toBe('Nieuwe Naam');
    expect(updated.service?.url).toBe('https://new.example.local');

    // Cache moet gewist zijn zodat direct de nieuwe naam zichtbaar is
    const servicesRes = await app.request('/api/services');
    const body = (await servicesRes.json()) as ServicesJson;
    expect(body.services[0]?.name).toBe('Nieuwe Naam');
    expect(body.services[0]?.category).toBe('media');

    const persisted = await new CustomServicesStore(filePath).list();
    expect(persisted[0]?.name).toBe('Nieuwe Naam');
  });

  it('verwijdert een bestaande service, leegt de cache en geeft 404 voor onbekend id', async () => {
    const { app, filePath } = await createTestEnv();

    const missingRes = await app.request('/api/custom-services/custom-missing', {
      method: 'DELETE',
    });
    expect(missingRes.status).toBe(404);

    const createRes = await app.request('/api/custom-services', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Te Verwijderen',
        url: 'https://temp.example.local',
        category: 'infra',
        statusCheck: false,
      }),
    });
    const created = (await createRes.json()) as CustomMutationJson;
    const id = created.service?.id ?? '';

    await app.request('/api/services');

    const deleteRes = await app.request(`/api/custom-services/${id}`, {
      method: 'DELETE',
    });
    expect(deleteRes.status).toBe(200);
    const deleted = (await deleteRes.json()) as CustomMutationJson;
    expect(deleted.ok).toBe(true);
    expect(deleted.id).toBe(id);

    const servicesRes = await app.request('/api/services');
    const body = (await servicesRes.json()) as ServicesJson;
    expect(body.services).toEqual([]);

    const persisted = await new CustomServicesStore(filePath).list();
    expect(persisted).toEqual([]);
  });
});
