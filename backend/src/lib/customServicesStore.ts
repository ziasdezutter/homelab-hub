import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import {
  CUSTOM_SERVICE_COLORS,
  CUSTOM_SERVICE_ICONS,
  type CustomServiceColor,
  type CustomServiceIcon,
  type CustomServiceId,
  SERVICE_CATEGORIES,
  type ServiceCategory,
} from '../adapters/base.js';

export interface CustomServiceInput {
  name: string;
  url: string;
  category: ServiceCategory;
  icon: CustomServiceIcon;
  color: CustomServiceColor;
  statusCheck: boolean;
  insecureTls: boolean;
}

export interface CustomServiceRecord extends CustomServiceInput {
  id: CustomServiceId;
  createdAt: string;
  updatedAt: string;
}

export type ValidationResult<T> = { ok: true; value: T } | { ok: false; error: string };

const MAX_NAME_LENGTH = 60;
const MAX_URL_LENGTH = 2048;
const DEFAULT_MAX_ITEMS = 100;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function validateCustomServiceInput(raw: unknown): ValidationResult<CustomServiceInput> {
  if (!isRecord(raw)) {
    return { ok: false, error: 'Ongeldige invoer: JSON-object verwacht' };
  }

  const nameRaw = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!nameRaw || nameRaw.length > MAX_NAME_LENGTH) {
    return { ok: false, error: `Naam is verplicht (max ${MAX_NAME_LENGTH} tekens)` };
  }

  const urlRaw = typeof raw.url === 'string' ? raw.url.trim() : '';
  if (!urlRaw || urlRaw.length > MAX_URL_LENGTH) {
    return { ok: false, error: 'Geldige http:// of https:// URL is verplicht' };
  }

  let normalizedUrl = '';
  try {
    const parsed = new URL(urlRaw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, error: 'Alleen http:// en https:// URL’s zijn toegestaan' };
    }
    if (!parsed.hostname) {
      return { ok: false, error: 'URL moet een geldige hostnaam bevatten' };
    }
    normalizedUrl = parsed.toString().replace(/\/+$/, '');
  } catch {
    return { ok: false, error: 'Ongeldige URL' };
  }

  const categoryRaw = typeof raw.category === 'string' ? raw.category.trim() : '';
  if (!(SERVICE_CATEGORIES as readonly string[]).includes(categoryRaw)) {
    return { ok: false, error: 'Ongeldige categorie' };
  }
  const category = categoryRaw as ServiceCategory;

  let icon: CustomServiceIcon = 'globe';
  if (raw.icon !== undefined && raw.icon !== '') {
    if (
      typeof raw.icon !== 'string' ||
      !(CUSTOM_SERVICE_ICONS as readonly string[]).includes(raw.icon)
    ) {
      return { ok: false, error: 'Ongeldig icoon' };
    }
    icon = raw.icon as CustomServiceIcon;
  }

  let color: CustomServiceColor = 'sky';
  if (raw.color !== undefined && raw.color !== '') {
    if (
      typeof raw.color !== 'string' ||
      !(CUSTOM_SERVICE_COLORS as readonly string[]).includes(raw.color)
    ) {
      return { ok: false, error: 'Ongeldige kleur' };
    }
    color = raw.color as CustomServiceColor;
  }

  let statusCheck = true;
  if (raw.statusCheck !== undefined) {
    if (typeof raw.statusCheck !== 'boolean') {
      return { ok: false, error: 'statusCheck moet een boolean zijn' };
    }
    statusCheck = raw.statusCheck;
  }

  let insecureTls = false;
  if (raw.insecureTls !== undefined) {
    if (typeof raw.insecureTls !== 'boolean') {
      return { ok: false, error: 'insecureTls moet een boolean zijn' };
    }
    insecureTls = raw.insecureTls;
  }

  return {
    ok: true,
    value: {
      name: nameRaw,
      url: normalizedUrl,
      category,
      icon,
      color,
      statusCheck,
      insecureTls,
    },
  };
}

function isValidStoredRecord(value: unknown): value is CustomServiceRecord {
  if (!isRecord(value)) {
    return false;
  }
  if (typeof value.id !== 'string' || !value.id.startsWith('custom-')) {
    return false;
  }
  return validateCustomServiceInput(value).ok;
}

export class CustomServicesStore {
  private readonly filePath: string;
  private readonly maxItems: number;
  private writeQueue: Promise<unknown> = Promise.resolve();

  constructor(filePath: string, options: { maxItems?: number } = {}) {
    this.filePath = filePath;
    this.maxItems = options.maxItems ?? DEFAULT_MAX_ITEMS;
  }

  private async readRecordsUnsafe(): Promise<CustomServiceRecord[]> {
    try {
      const content = await readFile(this.filePath, 'utf8');
      const parsed: unknown = JSON.parse(content);
      if (!Array.isArray(parsed)) {
        console.warn(`custom-services.json heeft geen array-formaat: ${this.filePath}`);
        return [];
      }
      return parsed.filter(isValidStoredRecord);
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'ENOENT') {
        return [];
      }
      console.warn(`Kon custom-services.json niet lezen (${this.filePath}); lege lijst gebruikt.`);
      return [];
    }
  }

  private async writeRecordsUnsafe(records: CustomServiceRecord[]): Promise<void> {
    await mkdir(dirname(this.filePath), { recursive: true });
    const tmpPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    try {
      await writeFile(tmpPath, `${JSON.stringify(records, null, 2)}\n`, 'utf8');
      await rename(tmpPath, this.filePath);
    } catch (err) {
      await rm(tmpPath, { force: true }).catch(() => undefined);
      throw err;
    }
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = this.writeQueue.then(task, task);
    this.writeQueue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  async list(): Promise<CustomServiceRecord[]> {
    await this.writeQueue;
    return this.readRecordsUnsafe();
  }

  create(input: CustomServiceInput): Promise<CustomServiceRecord> {
    return this.enqueue(async () => {
      const records = await this.readRecordsUnsafe();
      if (records.length >= this.maxItems) {
        throw new Error(`Maximaal ${this.maxItems} eigen services toegestaan`);
      }
      const now = new Date().toISOString();
      const record: CustomServiceRecord = {
        id: `custom-${randomUUID().slice(0, 8)}`,
        ...input,
        createdAt: now,
        updatedAt: now,
      };
      records.push(record);
      await this.writeRecordsUnsafe(records);
      return record;
    });
  }

  update(id: string, input: CustomServiceInput): Promise<CustomServiceRecord | null> {
    return this.enqueue(async () => {
      const records = await this.readRecordsUnsafe();
      const index = records.findIndex((item) => item.id === id);
      if (index === -1) {
        return null;
      }
      const existing = records[index];
      if (!existing) {
        return null;
      }
      const updated: CustomServiceRecord = {
        id: existing.id,
        ...input,
        createdAt: existing.createdAt,
        updatedAt: new Date().toISOString(),
      };
      records[index] = updated;
      await this.writeRecordsUnsafe(records);
      return updated;
    });
  }

  remove(id: string): Promise<boolean> {
    return this.enqueue(async () => {
      const records = await this.readRecordsUnsafe();
      const next = records.filter((item) => item.id !== id);
      if (next.length === records.length) {
        return false;
      }
      await this.writeRecordsUnsafe(next);
      return true;
    });
  }
}
