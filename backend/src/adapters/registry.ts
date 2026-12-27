import type { AppConfig } from '../config.js';
import type { ServiceAdapter, ServiceId } from './base.js';
import { CraftyAdapter } from './crafty.js';
import { HomeAssistantAdapter } from './homeassistant.js';
import { ImmichAdapter } from './immich.js';
import { NpmAdapter } from './npm.js';
import { PiholeAdapter } from './pihole.js';
import { PortainerAdapter } from './portainer.js';
import { RouterAdapter } from './router.js';
import { TruenasAdapter } from './truenas.js';

export function createServiceRegistry(config: AppConfig): ServiceAdapter[] {
  const timeoutMs = config.pollTimeoutMs;
  const insecure = (serviceFlag?: boolean) => Boolean(config.allowInsecureTls || serviceFlag);

  return [
    new PiholeAdapter({
      url: config.services.pihole.url,
      publicUrl: config.services.pihole.publicUrl,
      apiToken: config.services.pihole.apiToken,
      apiVersion: config.services.pihole.apiVersion,
      insecureTls: insecure(config.services.pihole.insecureTls),
      timeoutMs,
    }),
    new ImmichAdapter({
      url: config.services.immich.url,
      publicUrl: config.services.immich.publicUrl,
      apiKey: config.services.immich.apiKey,
      insecureTls: insecure(config.services.immich.insecureTls),
      timeoutMs,
    }),
    new TruenasAdapter({
      url: config.services.truenas.url,
      publicUrl: config.services.truenas.publicUrl,
      apiKey: config.services.truenas.apiKey,
      insecureTls: insecure(config.services.truenas.insecureTls),
      timeoutMs,
    }),
    new RouterAdapter({
      url: config.services.router.url,
      publicUrl: config.services.router.publicUrl,
      wanCheckUrl: config.services.router.wanCheckUrl,
      insecureTls: insecure(config.services.router.insecureTls),
      timeoutMs,
    }),
    new NpmAdapter({
      url: config.services.npm.url,
      publicUrl: config.services.npm.publicUrl,
      identity: config.services.npm.identity,
      secret: config.services.npm.secret,
      insecureTls: insecure(config.services.npm.insecureTls),
      timeoutMs,
    }),
    new PortainerAdapter({
      url: config.services.portainer.url,
      publicUrl: config.services.portainer.publicUrl,
      apiKey: config.services.portainer.apiKey,
      insecureTls: insecure(config.services.portainer.insecureTls),
      timeoutMs,
    }),
    new CraftyAdapter({
      url: config.services.crafty.url,
      publicUrl: config.services.crafty.publicUrl,
      apiToken: config.services.crafty.apiToken,
      insecureTls: insecure(config.services.crafty.insecureTls),
      timeoutMs,
    }),
    new HomeAssistantAdapter({
      url: config.services.homeassistant.url,
      publicUrl: config.services.homeassistant.publicUrl,
      apiToken: config.services.homeassistant.apiToken,
      insecureTls: insecure(config.services.homeassistant.insecureTls),
      timeoutMs,
    }),
  ];
}

export function findAdapter(adapters: ServiceAdapter[], id: string): ServiceAdapter | undefined {
  return adapters.find((adapter) => adapter.id === (id as ServiceId));
}
