# Stage 1: build frontend + backend natively on host architecture (avoids QEMU hangs)
FROM --platform=$BUILDPLATFORM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/
RUN npm ci

COPY backend ./backend
COPY frontend ./frontend
RUN npm run build

# Stage 2: install pure-JS backend production dependencies natively
FROM --platform=$BUILDPLATFORM node:22-alpine AS prod-deps
WORKDIR /app

COPY package.json package-lock.json ./
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/
RUN npm ci --omit=dev --workspace=backend --include-workspace-root=false \
    && npm cache clean --force \
    && rm -rf /app/frontend

# Stage 3: lean target-platform runtime image (no Node/npm under QEMU)
FROM node:22-alpine AS runtime
WORKDIR /app

ENV NODE_ENV=production \
    PORT=3000 \
    STATIC_DIR=/app/public \
    DATA_DIR=/data

COPY --from=prod-deps /app/package.json ./
COPY --from=prod-deps /app/backend/package.json ./backend/
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=builder /app/backend/dist ./backend/dist
COPY --from=builder /app/frontend/dist ./public

RUN mkdir -p /data && chown -R node:node /data

USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "backend/dist/index.js"]
