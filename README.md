# Homelab Command Center

Een lichtgewicht, zelfgehost dashboard dat al je homelab-diensten samenbrengt in **één Docker-container** — inclusief een veilige server-side API-proxy, live statuschecks en een **`+ Service`**-knop om direct vanuit de UI eigen links en HTTP-monitors toe te voegen.

## Kenmerken

- **8 ingebouwde service-adapters:**
  1. **Pi-hole** (v6 + v5 fallback, inclusief veilige *5 min pauzeren / hervatten* actie)
  2. **Immich** (foto's, video's, opslag en versie)
  3. **TrueNAS** (pools, alerts, uptime en opslag)
  4. **Router / Gateway** (merk-onafhankelijke HTTP-probe + optionele WAN-check)
  5. **Nginx Proxy Manager** (proxy hosts, certificaten, verloopwaarschuwing < 30 dagen, redirects)
  6. **Portainer** (read-only endpoints & containers)
  7. **Crafty Controller** (Minecraft-servers, spelers, CPU en geheugen)
  8. **Home Assistant** (entiteiten, automations, unavailable-teller en versie)
- **Dynamische `+ Service`-knop:** Voeg in de browser eigen services toe, bewerk of verwijder ze (naam, URL, categorie, icoon, kleur en optionele HTTP status-check). Gegevens worden persistent bewaard in `/data/custom-services.json`.
- **Veilig & lichtgewicht:**
  - Alle API-keys en tokens blijven uitsluitend server-side in de backend-proxy (geen CORS-issues, geen secrets in de browser).
  - Draait als non-root (`USER node`, UID `1000`) met een `read_only: true` root-filesystem en persistent `/data`-volume.
  - Multi-arch Docker image (`linux/amd64` en `linux/arm64`) via GitHub Container Registry (`ghcr.io`).

## Screenshots

> Voeg na publicatie je eigen screenshot toe op `docs/screenshots/dashboard.png` (bijv. via `git add docs/screenshots/dashboard.png`).

![Homelab Command Center Dashboard](docs/screenshots/dashboard.png)

## Deployment in Portainer (Stack)

Kopieer onderstaande `docker-compose.yml` rechtstreeks in een nieuwe **Portainer Stack** en vervang `<gebruikersnaam>/<repo>` door jouw GitHub-gebruikersnaam en repositorynaam. Je hoeft lokaal niets te bouwen.

```yaml
services:
  homelab-hub:
    image: ghcr.io/ziasdezutter/homelab-hub:latest
    container_name: homelab-hub
    restart: unless-stopped
    ports:
      - "${PORT:-3000}:3000"
    environment:
      PORT: ${PORT:-3000}
      DASHBOARD_TITLE: ${DASHBOARD_TITLE:-Homelab Command Center}
      POLL_TIMEOUT_MS: ${POLL_TIMEOUT_MS:-4000}
      CACHE_TTL_MS: ${CACHE_TTL_MS:-10000}
      ALLOW_INSECURE_TLS: ${ALLOW_INSECURE_TLS:-false}
      DATA_DIR: ${DATA_DIR:-/data}

      # Pi-hole
      PIHOLE_URL: ${PIHOLE_URL:-}
      PIHOLE_PUBLIC_URL: ${PIHOLE_PUBLIC_URL:-}
      PIHOLE_API_TOKEN: ${PIHOLE_API_TOKEN:-}
      PIHOLE_API_VERSION: ${PIHOLE_API_VERSION:-auto}
      PIHOLE_INSECURE_TLS: ${PIHOLE_INSECURE_TLS:-false}

      # Portainer
      PORTAINER_URL: ${PORTAINER_URL:-}
      PORTAINER_PUBLIC_URL: ${PORTAINER_PUBLIC_URL:-}
      PORTAINER_API_KEY: ${PORTAINER_API_KEY:-}
      PORTAINER_INSECURE_TLS: ${PORTAINER_INSECURE_TLS:-true}

      # Immich
      IMMICH_URL: ${IMMICH_URL:-}
      IMMICH_PUBLIC_URL: ${IMMICH_PUBLIC_URL:-}
      IMMICH_API_KEY: ${IMMICH_API_KEY:-}
      IMMICH_INSECURE_TLS: ${IMMICH_INSECURE_TLS:-false}

      # TrueNAS
      TRUENAS_URL: ${TRUENAS_URL:-}
      TRUENAS_PUBLIC_URL: ${TRUENAS_PUBLIC_URL:-}
      TRUENAS_API_KEY: ${TRUENAS_API_KEY:-}
      TRUENAS_INSECURE_TLS: ${TRUENAS_INSECURE_TLS:-false}

      # Router
      ROUTER_URL: ${ROUTER_URL:-}
      ROUTER_PUBLIC_URL: ${ROUTER_PUBLIC_URL:-}
      ROUTER_WAN_CHECK_URL: ${ROUTER_WAN_CHECK_URL:-}
      ROUTER_INSECURE_TLS: ${ROUTER_INSECURE_TLS:-true}

      # Nginx Proxy Manager
      NPM_URL: ${NPM_URL:-}
      NPM_PUBLIC_URL: ${NPM_PUBLIC_URL:-}
      NPM_IDENTITY: ${NPM_IDENTITY:-}
      NPM_SECRET: ${NPM_SECRET:-}
      NPM_INSECURE_TLS: ${NPM_INSECURE_TLS:-false}

      # Crafty Controller
      CRAFTY_URL: ${CRAFTY_URL:-}
      CRAFTY_PUBLIC_URL: ${CRAFTY_PUBLIC_URL:-}
      CRAFTY_API_TOKEN: ${CRAFTY_API_TOKEN:-}
      CRAFTY_INSECURE_TLS: ${CRAFTY_INSECURE_TLS:-true}

      # Home Assistant
      HOMEASSISTANT_URL: ${HOMEASSISTANT_URL:-}
      HOMEASSISTANT_PUBLIC_URL: ${HOMEASSISTANT_PUBLIC_URL:-}
      HOMEASSISTANT_TOKEN: ${HOMEASSISTANT_TOKEN:-}
      HOMEASSISTANT_INSECURE_TLS: ${HOMEASSISTANT_INSECURE_TLS:-false}
    healthcheck:
      test:
        [
          "CMD",
          "node",
          "-e",
          "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))",
        ]
      interval: 30s
      timeout: 5s
      retries: 3
      start_period: 10s
    read_only: true
    volumes:
      - homelab_hub_data:/data
    tmpfs:
      - /tmp
    security_opt:
      - no-new-privileges:true

volumes:
  homelab_hub_data:
```

> **Tip voor bind-mounts:** Het standaard named volume `homelab_hub_data:/data` krijgt automatisch de juiste rechten. Wil je liever een host-map mounten (bijv. `./data:/data`), zorg dan dat de map op de host schrijfbaar is voor UID/GID `1000` (`chown -R 1000:1000 ./data`).

## Configuratie via `.env.example`

Kopieer [`.env.example`](.env.example) naar `.env` (lokaal) of plak de variabelen in de **Environment variables**-sectie van je Portainer Stack. Committeer **nooit** je eigen `.env`-bestand.

| Variabele | Beschrijving |
| --- | --- |
| `PORT` | Poort waarop het dashboard luistert (standaard `3000`). |
| `DASHBOARD_TITLE` | Titel in de headerbalk. |
| `POLL_TIMEOUT_MS` | Timeout per service-check in ms (standaard `4000`). |
| `CACHE_TTL_MS` | Server-side cacheduur voor `/api/services` in ms (standaard `10000`). |
| `ALLOW_INSECURE_TLS` | Globale override voor self-signed certificaten (`false` aanbevolen; stel dit per dienst in). |
| `DATA_DIR` | Map voor persistente data (`custom-services.json`, standaard `/data` in Docker). |
| `*_URL` | Interne URL die de backend-proxy gebruikt (bijv. Docker-servicenaam of LAN-adres). |
| `*_PUBLIC_URL` | Optionele klikbare link voor de **Open**-knop in de browser (valt terug op `*_URL`). |
| `*_INSECURE_TLS` | Self-signed TLS toestaan per dienst (staat standaard `true` voor Portainer, Crafty en Router). |

### Authenticatie per dienst

- **Pi-hole:** `PIHOLE_API_TOKEN` (v6 app-password of v5 API-token; `PIHOLE_API_VERSION=auto|v5|v6`).
- **Portainer:** `PORTAINER_API_KEY` (bij voorkeur een read-only API-token).
- **Immich:** `IMMICH_API_KEY` (admin API-key vereist voor statistieken).
- **TrueNAS:** `TRUENAS_API_KEY` (API-key voor REST v2.0).
- **Router:** Alleen `ROUTER_URL` vereist; optioneel `ROUTER_WAN_CHECK_URL` (bijv. `https://1.1.1.1/cdn-cgi/trace`).
- **Nginx Proxy Manager:** `NPM_IDENTITY` en `NPM_SECRET` (bij voorkeur een aparte read-only gebruiker).
- **Crafty Controller:** `CRAFTY_API_TOKEN` (via *Gebruikers > API-tokens*).
- **Home Assistant:** `HOMEASSISTANT_TOKEN` (*Long-Lived Access Token*).

Zonder API-key doen de meeste adapters een veilige bereikbaarheidscheck (zonder fouten) en blijft de directe **Open**-link werken.

## Lokaal ontwikkelen & testen

```bash
npm ci
cp .env.example .env

# Backend (poort 3000) & frontend (Vite dev-server)
npm run dev:backend
npm run dev:frontend

# Kwaliteitscontrole & build
npm run lint
npm test
npm run build
```

Lokaal bouwen met Docker Compose:

```bash
docker compose up -d --build
```

## Licentie

Uitgebracht onder de [MIT-licentie](LICENSE).
