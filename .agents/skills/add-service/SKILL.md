---
name: add-service
description: Voeg een nieuwe homelab-service adapter, mock-test en dashboard-widget toe aan de Homelab Hub.
---

# Workflow: Nieuwe Homelab Service Toevoegen

1. Inspecteer uitsluitend `@backend/src/adapters/base.ts` en één bestaande adapter als referentie.
2. Maak een nieuwe adapter aan in `backend/src/adapters/<service>.ts` met:
   - Health check (online/offline + latency in ms)
   - Basis-metrics (maximaal 3-4 kernwaarden)
   - Veilige fallback/error-handling als de API onbereikbaar is of nog niet geconfigureerd is.
3. Registreer de adapter in de adapter-registry en voeg de benodigde variabelen toe aan `.env.example` en `docker-compose.yml`.
4. Voeg een compacte UI-kaart toe in `frontend/src/components/widgets/` met statusindicator, kernwaarden en directe web-link.
5. Schrijf een korte unit-test met gemockte responses, draai de linter + alleen die specifieke test, en los fouten direct op.