import { existsSync, readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import type { ServiceAdapter, ServiceSnapshot } from './adapters/base.js';
import { CustomServiceAdapter } from './adapters/custom.js';
import { findAdapter } from './adapters/registry.js';
import { TtlCache } from './lib/cache.js';
import { type CustomServicesStore, validateCustomServiceInput } from './lib/customServicesStore.js';
import type { HttpFetch } from './lib/httpClient.js';

export interface ServicesPayload {
  title: string;
  checkedAt: string;
  services: ServiceSnapshot[];
}

export interface CreateAppOptions {
  title: string;
  cacheTtlMs: number;
  adapters: ServiceAdapter[];
  staticDir?: string | null;
  customServicesStore?: CustomServicesStore;
  pollTimeoutMs?: number;
  allowInsecureTls?: boolean;
  customFetchImpl?: HttpFetch;
}

function resolveStaticDir(explicit?: string | null): string | null {
  const candidates = [
    explicit ? resolve(explicit) : null,
    resolve(process.cwd(), 'public'),
    resolve(process.cwd(), '../frontend/dist'),
    resolve(process.cwd(), 'frontend/dist'),
  ].filter((candidate): candidate is string => candidate !== null);

  for (const dir of candidates) {
    if (existsSync(resolve(dir, 'index.html'))) {
      return dir;
    }
  }
  return null;
}

export function createApp(options: CreateAppOptions): Hono {
  const app = new Hono();
  const cache = new TtlCache<ServicesPayload>(options.cacheTtlMs);
  const startedAt = Date.now();

  app.get('/api/health', (c) => {
    return c.json({
      status: 'ok',
      uptimeSec: Math.round((Date.now() - startedAt) / 1000),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/services', async (c) => {
    const forceRefresh = c.req.query('refresh') === 'true';
    if (!forceRefresh) {
      const cached = cache.get();
      if (cached) {
        return c.json(cached);
      }
    }

    const customRecords = options.customServicesStore
      ? await options.customServicesStore.list()
      : [];
    const customAdapters: ServiceAdapter[] = customRecords.map(
      (record) =>
        new CustomServiceAdapter({
          record,
          timeoutMs: options.pollTimeoutMs ?? 4000,
          globalInsecureTls: options.allowInsecureTls,
          fetchImpl: options.customFetchImpl,
        }),
    );
    const allAdapters = [...options.adapters, ...customAdapters];

    const settled = await Promise.allSettled(
      allAdapters.map((adapter) => adapter.getSnapshot(c.req.raw.signal)),
    );

    const checkedAt = new Date().toISOString();
    const services: ServiceSnapshot[] = settled.map((result, idx) => {
      if (result.status === 'fulfilled') {
        return result.value;
      }
      const adapter = allAdapters[idx];
      return {
        id: adapter?.id ?? 'router',
        name: adapter?.id ?? 'Onbekend',
        category: 'infra',
        status: 'offline',
        latencyMs: null,
        webUrl: null,
        metrics: [],
        message: 'Onverwachte adapterfout',
        checkedAt,
      };
    });

    const payload: ServicesPayload = {
      title: options.title,
      checkedAt,
      services,
    };
    cache.set(payload);
    return c.json(payload);
  });

  app.post('/api/services/:id/action', async (c) => {
    const serviceId = c.req.param('id');
    const adapter = findAdapter(options.adapters, serviceId);
    if (!adapter) {
      return c.json({ ok: false, message: 'Onbekende service' }, 404);
    }
    if (!adapter.executeAction) {
      return c.json({ ok: false, message: 'Deze service heeft geen snelle acties' }, 400);
    }

    let actionId = '';
    try {
      const body = (await c.req.json()) as { actionId?: unknown };
      if (typeof body.actionId === 'string') {
        actionId = body.actionId.trim();
      }
    } catch {
      return c.json({ ok: false, message: 'Ongeldige JSON-aanvraag' }, 400);
    }

    if (!actionId) {
      return c.json({ ok: false, message: 'actionId ontbreekt' }, 400);
    }

    const result = await adapter.executeAction(actionId);
    cache.clear();
    const snapshot = await adapter.getSnapshot(c.req.raw.signal);

    return c.json(
      {
        ok: result.ok,
        message: result.message,
        snapshot,
      },
      result.ok ? 200 : 400,
    );
  });

  app.get('/api/custom-services', async (c) => {
    if (!options.customServicesStore) {
      return c.json({ services: [] });
    }
    const services = await options.customServicesStore.list();
    return c.json({ services });
  });

  app.post('/api/custom-services', async (c) => {
    const store = options.customServicesStore;
    if (!store) {
      return c.json({ ok: false, error: 'Opslag voor eigen services is niet geconfigureerd' }, 503);
    }

    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json({ ok: false, error: 'Ongeldige JSON-aanvraag' }, 400);
    }

    const validation = validateCustomServiceInput(rawBody);
    if (!validation.ok) {
      return c.json({ ok: false, error: validation.error }, 400);
    }

    try {
      const service = await store.create(validation.value);
      cache.clear();
      return c.json({ ok: true, service }, 201);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Eigen service kon niet worden opgeslagen';
      return c.json({ ok: false, error: message }, 400);
    }
  });

  app.put('/api/custom-services/:id', async (c) => {
    const store = options.customServicesStore;
    if (!store) {
      return c.json({ ok: false, error: 'Opslag voor eigen services is niet geconfigureerd' }, 503);
    }

    const id = c.req.param('id');
    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json({ ok: false, error: 'Ongeldige JSON-aanvraag' }, 400);
    }

    const validation = validateCustomServiceInput(rawBody);
    if (!validation.ok) {
      return c.json({ ok: false, error: validation.error }, 400);
    }

    const service = await store.update(id, validation.value);
    if (!service) {
      return c.json({ ok: false, error: 'Eigen service niet gevonden' }, 404);
    }

    cache.clear();
    return c.json({ ok: true, service });
  });

  app.delete('/api/custom-services/:id', async (c) => {
    const store = options.customServicesStore;
    if (!store) {
      return c.json({ ok: false, error: 'Opslag voor eigen services is niet geconfigureerd' }, 503);
    }

    const id = c.req.param('id');
    const removed = await store.remove(id);
    if (!removed) {
      return c.json({ ok: false, error: 'Eigen service niet gevonden' }, 404);
    }

    cache.clear();
    return c.json({ ok: true, id });
  });

  app.all('/api/*', (c) => c.json({ error: 'Not found' }, 404));

  const staticDir = resolveStaticDir(options.staticDir);
  if (staticDir) {
    const relativeRoot = relative(process.cwd(), staticDir).replace(/\\/g, '/') || '.';
    const indexHtml = readFileSync(resolve(staticDir, 'index.html'), 'utf8');

    app.use('/*', serveStatic({ root: relativeRoot }));
    app.get('*', (c) => c.html(indexHtml));
  }

  return app;
}
