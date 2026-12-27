import { resolve } from 'node:path';
import { serve } from '@hono/node-server';
import { createServiceRegistry } from './adapters/registry.js';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { CustomServicesStore } from './lib/customServicesStore.js';

const config = loadConfig();
const adapters = createServiceRegistry(config);
const customServicesStore = new CustomServicesStore(
  resolve(config.dataDir, 'custom-services.json'),
);
const app = createApp({
  title: config.dashboardTitle,
  cacheTtlMs: config.cacheTtlMs,
  adapters,
  customServicesStore,
  pollTimeoutMs: config.pollTimeoutMs,
  allowInsecureTls: config.allowInsecureTls,
  staticDir: config.staticDir,
});

const server = serve(
  {
    fetch: app.fetch,
    hostname: '0.0.0.0',
    port: config.port,
  },
  (info) => {
    console.log(`Homelab Hub draait op http://0.0.0.0:${info.port}`);
  },
);

function shutdown(signal: string): void {
  console.log(`${signal} ontvangen, server sluit af...`);
  server.close(() => {
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
