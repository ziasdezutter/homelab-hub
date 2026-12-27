import { Agent, type RequestInit as UndiciRequestInit, fetch as undiciFetch } from 'undici';

export interface HttpResponseLike {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
  text(): Promise<string>;
}

export type HttpFetch = (
  url: string,
  init?: Omit<RequestInit, 'dispatcher'>,
) => Promise<HttpResponseLike>;

export interface HttpClient {
  fetchRaw: HttpFetch;
  fetchJson: <T>(
    url: string,
    init?: Omit<RequestInit, 'dispatcher'>,
  ) => Promise<{
    ok: boolean;
    status: number;
    data: T | null;
    latencyMs: number;
  }>;
}

export interface HttpClientOptions {
  timeoutMs: number;
  allowInsecureTls?: boolean;
  fetchImpl?: HttpFetch;
}

const insecureAgent = new Agent({
  connect: {
    rejectUnauthorized: false,
  },
});

function mergeSignals(timeoutMs: number, callerSignal?: AbortSignal | null): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  if (!callerSignal) {
    return timeoutSignal;
  }
  return AbortSignal.any([callerSignal, timeoutSignal]);
}

export function createHttpClient(options: HttpClientOptions): HttpClient {
  const { timeoutMs, allowInsecureTls = false, fetchImpl } = options;

  const fetchRaw: HttpFetch = async (url, init = {}) => {
    const signal = mergeSignals(timeoutMs, init.signal);

    if (fetchImpl) {
      return fetchImpl(url, { ...init, signal });
    }

    const requestInit: UndiciRequestInit = {
      method: init.method,
      headers: init.headers as UndiciRequestInit['headers'],
      body: init.body as UndiciRequestInit['body'],
      redirect: init.redirect,
      signal,
      ...(allowInsecureTls ? { dispatcher: insecureAgent } : {}),
    };

    return undiciFetch(url, requestInit);
  };

  const fetchJson = async <T>(url: string, init: Omit<RequestInit, 'dispatcher'> = {}) => {
    const startedAt = performance.now();
    const response = await fetchRaw(url, init);
    const latencyMs = Math.max(0, Math.round(performance.now() - startedAt));

    if (!response.ok) {
      return { ok: false, status: response.status, data: null, latencyMs };
    }

    const text = await response.text();
    const data = text ? (JSON.parse(text) as T) : null;
    return { ok: true, status: response.status, data, latencyMs };
  };

  return { fetchRaw, fetchJson };
}
