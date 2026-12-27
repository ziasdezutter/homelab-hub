import { useCallback, useEffect, useState } from 'react';
import type {
  ActionResponse,
  CustomServicePayload,
  ServiceSnapshot,
  ServicesResponse,
} from '../types/service';

const AUTO_REFRESH_INTERVAL_MS = 15_000;

export interface ActionFeedback {
  serviceId: string;
  ok: boolean;
  message: string;
}

export function useServices() {
  const [title, setTitle] = useState('Homelab Command Center');
  const [services, setServices] = useState<ServiceSnapshot[]>([]);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<ActionFeedback | null>(null);

  const loadServices = useCallback(async (forceRefresh = false) => {
    setRefreshing(true);
    try {
      const url = forceRefresh ? '/api/services?refresh=true' : '/api/services';
      const response = await fetch(url, { cache: 'no-store' });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const payload = (await response.json()) as ServicesResponse;
      setTitle(payload.title);
      setServices(payload.services);
      setCheckedAt(payload.checkedAt);
      setError(null);
    } catch {
      setError('Kan geen verbinding maken met de Homelab Hub API.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadServices(false);
  }, [loadServices]);

  useEffect(() => {
    if (!autoRefresh) {
      return;
    }
    const timer = window.setInterval(() => {
      void loadServices(false);
    }, AUTO_REFRESH_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [autoRefresh, loadServices]);

  const runAction = useCallback(async (serviceId: string, actionId: string) => {
    const key = `${serviceId}:${actionId}`;
    setPendingAction(key);
    setFeedback(null);
    try {
      const response = await fetch(`/api/services/${encodeURIComponent(serviceId)}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actionId }),
      });
      const payload = (await response.json()) as ActionResponse;
      if (payload.snapshot) {
        setServices((prev) =>
          prev.map((svc) => (svc.id === payload.snapshot.id ? payload.snapshot : svc)),
        );
      }
      setFeedback({ serviceId, ok: payload.ok, message: payload.message });
    } catch {
      setFeedback({
        serviceId,
        ok: false,
        message: 'Actie kon niet worden uitgevoerd',
      });
    } finally {
      setPendingAction(null);
    }
  }, []);

  const createCustomService = useCallback(
    async (payload: CustomServicePayload): Promise<{ ok: boolean; error?: string }> => {
      try {
        const response = await fetch('/api/custom-services', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = (await response.json()) as { ok?: boolean; error?: string };
        if (!response.ok || !data.ok) {
          return { ok: false, error: data.error ?? 'Service kon niet worden toegevoegd' };
        }
        await loadServices(true);
        return { ok: true };
      } catch {
        return { ok: false, error: 'Kan geen verbinding maken met de server' };
      }
    },
    [loadServices],
  );

  const updateCustomService = useCallback(
    async (id: string, payload: CustomServicePayload): Promise<{ ok: boolean; error?: string }> => {
      try {
        const response = await fetch(`/api/custom-services/${encodeURIComponent(id)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = (await response.json()) as { ok?: boolean; error?: string };
        if (!response.ok || !data.ok) {
          return { ok: false, error: data.error ?? 'Service kon niet worden bijgewerkt' };
        }
        await loadServices(true);
        return { ok: true };
      } catch {
        return { ok: false, error: 'Kan geen verbinding maken met de server' };
      }
    },
    [loadServices],
  );

  const deleteCustomService = useCallback(
    async (id: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        const response = await fetch(`/api/custom-services/${encodeURIComponent(id)}`, {
          method: 'DELETE',
        });
        const data = (await response.json()) as { ok?: boolean; error?: string };
        if (!response.ok || !data.ok) {
          return { ok: false, error: data.error ?? 'Service kon niet worden verwijderd' };
        }
        await loadServices(true);
        return { ok: true };
      } catch {
        return { ok: false, error: 'Kan geen verbinding maken met de server' };
      }
    },
    [loadServices],
  );

  return {
    title,
    services,
    checkedAt,
    loading,
    refreshing,
    error,
    autoRefresh,
    pendingAction,
    feedback,
    setAutoRefresh,
    refresh: () => void loadServices(true),
    runAction,
    createCustomService,
    updateCustomService,
    deleteCustomService,
    clearFeedback: () => setFeedback(null),
  };
}
