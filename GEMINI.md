\# Projectregels — Homelab Hub



\## Architectuur \& Deployment

\- Bouw één lichtgewicht fullstack web-app die draait als \*\*1 Docker-container\*\* via een \*\*Portainer Stack\*\* (`docker-compose.yml` + multi-stage `Dockerfile`).

\- Gebruik \*\*TypeScript\*\* met een strikte scheiding tussen `backend/` (API-proxy die alle API-keys/tokens veilig server-side houdt en CORS voorkomt) en `frontend/` (snelle, responsive web-UI).

\- Elke homelab-service (Pi-hole, Immich, TrueNAS, Router, Nginx Proxy Manager, Portainer, Crafty Controller, Home Assistant) volgt één uniforme `ServiceAdapter`-interface in `backend/src/adapters/`.

\- Alle URL's, IP-adressen en API-keys worden uitsluitend ingelezen via environment variables (`.env` / Portainer Stack env) met een `.env.example` als template. Hardcode nooit credentials.



\## Token- \& Code-efficiëntie

\- Werk strikt modulair: pas alleen bestanden aan die binnen de huidige stap vallen.

\- Lees geen `node\_modules`, `dist`, lockfiles of ongerelateerde adapters.

\- Houd uitleg en statusupdates kort en feitelijk (geen lange samenvattingen tenzij gevraagd).

\- Voeg voor elke nieuwe adapter een compacte unit-test met mocked API-responses toe in plaats van zware end-to-end setups.

